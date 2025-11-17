// queues/kit-order.queue.ts - QUEUE CONFIGURATION WITH DLQ
import { Queue, QueueEvents } from "bullmq";
import connection from "../redis.server";

/**
 * Main Processing Queue
 * Handles kit order replacements with automatic retry
 */
export const kitOrderQueue = new Queue("kitProcessingQueue", {
  connection,
  defaultJobOptions: {
    attempts: 3, // Retry up to 3 times
    backoff: {
      type: "exponential",
      delay: 10000, // Start with 10s delay
    },
    removeOnComplete: {
      age: 24 * 3600, // Keep completed jobs for 24 hours
      count: 1000, // Keep last 1000 completed jobs
    },
    removeOnFail: false, // Don't auto-remove failed jobs (we'll move them to DLQ)
  },
});

/**
 * Dead Letter Queue (DLQ)
 * Stores jobs that failed after all retries for manual review
 */
export const kitOrderDLQ = new Queue("kitProcessingDLQ", {
  connection,
  defaultJobOptions: {
    attempts: 1, // DLQ jobs get only 1 attempt
    removeOnComplete: {
      age: 7 * 24 * 3600, // Keep completed DLQ jobs for 7 days
      count: 500,
    },
    removeOnFail: {
      age: 30 * 24 * 3600, // Keep failed DLQ jobs for 30 days (for investigation)
      count: 1000,
    },
  },
});

/**
 * Queue Events - Monitor main queue and move failed jobs to DLQ
 */
const queueEvents = new QueueEvents("kitProcessingQueue", { connection });

// Listen for failed jobs and move them to DLQ
queueEvents.on("failed", async ({ jobId, failedReason, prev }) => {
  console.log(`📋 Job ${jobId} failed with reason: ${failedReason}`);
  
  try {
    // Get the failed job
    const failedJob = await kitOrderQueue.getJob(jobId);
    
    if (!failedJob) {
      console.error(`❌ Could not retrieve failed job ${jobId}`);
      return;
    }

    // Check if this was the final attempt
    const maxAttempts = failedJob.opts.attempts || 3;
    const attemptsMade = failedJob.attemptsMade;
    
    console.log(`📊 Job ${jobId} attempts: ${attemptsMade}/${maxAttempts}`);
    
    if (attemptsMade >= maxAttempts) {
      console.log(`💀 Moving job ${jobId} to DLQ after ${attemptsMade} failed attempts`);
      
      // Add to DLQ with original job data plus failure metadata
      await kitOrderDLQ.add(
        "dlq-recovery",
        {
          originalJobId: jobId,
          originalData: failedJob.data,
          failedReason: failedReason,
          failedAt: new Date().toISOString(),
          attemptsMade: attemptsMade,
          error: failedJob.failedReason,
          stackTrace: failedJob.stacktrace,
        },
        {
          // Add job ID as prefix for easy tracking
          jobId: `dlq-${jobId}`,
        }
      );
      
      console.log(`✅ Job ${jobId} added to DLQ as dlq-${jobId}`);
      
      // Optionally remove from main queue after moving to DLQ
      // await failedJob.remove();
    } else {
      console.log(`🔄 Job ${jobId} will retry (attempt ${attemptsMade + 1}/${maxAttempts})`);
    }
  } catch (error) {
    console.error(`❌ Error moving job ${jobId} to DLQ:`, error);
  }
});

// Monitor queue health
queueEvents.on("stalled", ({ jobId }) => {
  console.warn(`⚠️  Job ${jobId} has stalled`);
});

queueEvents.on("waiting", ({ jobId }) => {
  console.log(`⏳ Job ${jobId} is waiting to be processed`);
});

queueEvents.on("active", ({ jobId, prev }) => {
  console.log(`⚙️  Job ${jobId} is now active`);
});

queueEvents.on("completed", ({ jobId, returnvalue }) => {
  console.log(`✅ Job ${jobId} completed successfully`);
});

/**
 * Queue Management Utilities
 */
export const queueUtils = {
  /**
   * Get queue statistics
   */
  async getQueueStats() {
    const [mainCounts, dlqCounts] = await Promise.all([
      kitOrderQueue.getJobCounts(),
      kitOrderDLQ.getJobCounts(),
    ]);

    return {
      mainQueue: {
        name: "kitProcessingQueue",
        ...mainCounts,
      },
      dlq: {
        name: "kitProcessingDLQ",
        ...dlqCounts,
      },
      timestamp: new Date().toISOString(),
    };
  },

  /**
   * Get failed jobs from main queue
   */
  async getFailedJobs(limit: number = 50) {
    const jobs = await kitOrderQueue.getFailed(0, limit - 1);
    return jobs.map((job) => ({
      id: job.id,
      data: job.data,
      failedReason: job.failedReason,
      attemptsMade: job.attemptsMade,
      timestamp: job.timestamp,
      processedOn: job.processedOn,
      finishedOn: job.finishedOn,
    }));
  },

  /**
   * Get all DLQ jobs
   */
  async getDLQJobs(limit: number = 100) {
    const jobs = await kitOrderDLQ.getJobs(
      ["waiting", "active", "failed", "completed"],
      0,
      limit - 1
    );
    
    return jobs.map((job) => ({
      id: job.id,
      data: job.data,
      state: job.getState(),
      failedReason: job.failedReason,
      attemptsMade: job.attemptsMade,
      timestamp: job.timestamp,
      processedOn: job.processedOn,
      finishedOn: job.finishedOn,
    }));
  },

  /**
   * Retry a specific DLQ job by moving it back to main queue
   */
  async retryDLQJob(dlqJobId: string) {
    const job = await kitOrderDLQ.getJob(dlqJobId);
    
    if (!job) {
      throw new Error(`DLQ Job ${dlqJobId} not found`);
    }

    console.log(`🔄 Retrying DLQ job ${dlqJobId}...`);

    // Add back to main queue with original data
    const newJob = await kitOrderQueue.add(
      "process-order-retry",
      job.data.originalData,
      {
        attempts: 3,
        backoff: { type: "exponential", delay: 10000 },
        // Add metadata to track this is a retry from DLQ
        jobId: `retry-${job.data.originalJobId}-${Date.now()}`,
      }
    );

    // Remove from DLQ
    await job.remove();

    console.log(`✅ DLQ job ${dlqJobId} moved back to main queue as ${newJob.id}`);

    return {
      success: true,
      dlqJobId,
      newJobId: newJob.id,
    };
  },

  /**
   * Bulk retry all DLQ jobs
   */
  async retryAllDLQJobs() {
    const dlqJobs = await kitOrderDLQ.getJobs(["failed", "waiting"]);
    
    console.log(`🔄 Retrying ${dlqJobs.length} DLQ jobs...`);

    const results = [];
    
    for (const job of dlqJobs) {
      try {
        const result = await this.retryDLQJob(job.id!);
        
        // results.push({ success: true, ...result });
        results.push({  ...result });
      } catch (error) {
        console.error(`❌ Failed to retry DLQ job ${job.id}:`, error);
        results.push({ 
          success: false, 
          dlqJobId: job.id, 
          error: error instanceof Error ? error.message : String(error) 
        });
      }
    }

    return {
      total: dlqJobs.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  /**
   * Clean old completed jobs from both queues
   */
  async cleanOldJobs(daysOld: number = 7) {
    const cutoffTime = Date.now() - daysOld * 24 * 60 * 60 * 1000;

    console.log(`🧹 Cleaning jobs older than ${daysOld} days...`);

    // Clean main queue
    const mainCleaned = await kitOrderQueue.clean(cutoffTime, 1000, "completed");
    console.log(`   Cleaned ${mainCleaned.length} jobs from main queue`);

    // Clean DLQ
    const dlqCleaned = await kitOrderDLQ.clean(cutoffTime, 1000, "completed");
    console.log(`   Cleaned ${dlqCleaned.length} jobs from DLQ`);

    return {
      mainQueueCleaned: mainCleaned.length,
      dlqCleaned: dlqCleaned.length,
      cutoffDate: new Date(cutoffTime).toISOString(),
    };
  },

  /**
   * Pause/Resume queues
   */
  async pauseQueue(queueName: "main" | "dlq") {
    const queue = queueName === "main" ? kitOrderQueue : kitOrderDLQ;
    await queue.pause();
    console.log(`⏸️  ${queueName} queue paused`);
  },

  async resumeQueue(queueName: "main" | "dlq") {
    const queue = queueName === "main" ? kitOrderQueue : kitOrderDLQ;
    await queue.resume();
    console.log(`▶️  ${queueName} queue resumed`);
  },

  /**
   * Obliterate queue (removes ALL jobs - use with caution)
   */
  async obliterateQueue(queueName: "main" | "dlq") {
    const queue = queueName === "main" ? kitOrderQueue : kitOrderDLQ;
    await queue.obliterate({ force: true });
    console.log(`💥 ${queueName} queue obliterated (all jobs removed)`);
  },
};

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("⏸️  SIGTERM received, closing queues...");
  await kitOrderQueue.close();
  await kitOrderDLQ.close();
  await queueEvents.close();
  console.log("✅ Queues closed");
});

console.log("✅ Kit Order Queues initialized");
console.log(`   Main Queue: ${kitOrderQueue.name}`);
console.log(`   DLQ: ${kitOrderDLQ.name}`);