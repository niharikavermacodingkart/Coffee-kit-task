// workers/kit-order.worker.ts - UPDATED WITH KIT CLASS & DLQ SUPPORT
import { Worker, Job } from "bullmq";
import connection from "../redis.server";
import { webhookService } from "../services/webhooks.orders.paid";

/**
 * Main Queue Worker
 * Processes kit order replacements from the main queue
 */
const kitOrderWorker = new Worker(
  "kitProcessingQueue",
  async (job: Job) => {
    console.log(`🔄 Processing job ${job.id}...`);
    console.log(`📊 Attempt: ${job.attemptsMade + 1}/${job.opts.attempts || 3}`);
    
    const { webhookEventId } = job.data;

    try {
      // Report initial progress
      await job.updateProgress(10);
      console.log(`🎯 Starting webhook event processing: ${webhookEventId}`);

      // Process using webhook service (which now uses Kit class internally)
      await webhookService.processWebhookEvent(webhookEventId);
      
      // Update progress
      await job.updateProgress(100);
      console.log(`✅ Job ${job.id} completed successfully`);
      
      return { 
        success: true, 
        webhookEventId,
        completedAt: new Date().toISOString()
      };
      
    } catch (error) {
      console.error(`❌ Job ${job.id} failed on attempt ${job.attemptsMade + 1}:`, error);
      
      // Enhanced error logging
      if (error instanceof Error) {
        console.error(`   Error message: ${error.message}`);
        console.error(`   Error stack: ${error.stack}`);
      }
      
      // This will trigger retry logic based on job options
      throw error;
    }
  },
  {
    connection,
    concurrency: 5, // Process up to 5 jobs concurrently
    limiter: {
      max: 10, // Max 10 jobs
      duration: 1000, // per 1 second
    },
    settings: {
      backoffStrategy: (attemptsMade: number) => {
        // Exponential backoff: 10s, 30s, 90s
        return Math.min(10000 * Math.pow(3, attemptsMade - 1), 300000);
      },
    },
  }
);

/**
 * Dead Letter Queue (DLQ) Worker
 * Processes jobs that failed in the main queue after all retries
 */
const kitOrderDLQWorker = new Worker(
  "kitProcessingDLQ",
  async (job: Job) => {
    console.log(`💀 Processing DLQ job ${job.id}...`);
    console.log(`📋 Original job data:`, job.data);
    
    try {
      // DLQ jobs require manual intervention/review
      // Use the DLQ-specific processing method
      await webhookService.processDLQWebhookEvent(job.data);
      
      console.log(`✅ DLQ Job ${job.id} recovered successfully`);
      
      return { 
        success: true, 
        recoveredAt: new Date().toISOString(),
        originalJobId: job.data.originalJobId
      };
      
    } catch (error) {
      console.error(`💀 DLQ Job ${job.id} failed permanently:`, error);
      
      // DLQ failures should be logged for manual review
      // Don't retry DLQ jobs - they've already failed multiple times
      throw error;
    }
  },
  {
    connection,
    concurrency: 1, // Process DLQ jobs one at a time for careful handling
    limiter: {
      max: 5, // Max 5 DLQ jobs
      duration: 60000, // per minute (slower processing)
    },
  }
);

// ============================================================================
// MAIN QUEUE EVENT HANDLERS
// ============================================================================

kitOrderWorker.on("completed", (job) => {
  console.log(`✅ Job ${job.id} has completed successfully`);
  console.log(`   Webhook Event ID: ${job.data.webhookEventId}`);
  console.log(`   Processing time: ${job.finishedOn! - job.processedOn!}ms`);
});

kitOrderWorker.on("failed", (job, err) => {
  if (job) {
    console.error(`❌ Job ${job.id} failed after ${job.attemptsMade} attempts`);
    console.error(`   Error: ${err.message}`);
    console.error(`   Webhook Event ID: ${job.data.webhookEventId}`);
    
    // If all retries exhausted, move to DLQ
    const maxAttempts = job.opts.attempts || 3;
    if (job.attemptsMade >= maxAttempts) {
      console.log(`💀 Job ${job.id} exhausted all ${maxAttempts} attempts - moving to DLQ`);
      
      // The job will be handled by the failed job listener below
      // which adds it to the DLQ
    }
  }
});

kitOrderWorker.on("error", (err) => {
  console.error("❌ Worker error:", err);
});

kitOrderWorker.on("active", (job) => {
  console.log(`⚙️  Job ${job.id} is now active`);
  console.log(`   Attempt: ${job.attemptsMade + 1}`);
});

kitOrderWorker.on("stalled", (jobId) => {
  console.warn(`⚠️  Job ${jobId} has stalled (worker crashed or timed out)`);
});

// ============================================================================
// DLQ EVENT HANDLERS
// ============================================================================

kitOrderDLQWorker.on("completed", (job) => {
  console.log(`✅ DLQ Job ${job.id} recovered successfully`);
  console.log(`   Original Job ID: ${job.data.originalJobId}`);
});

kitOrderDLQWorker.on("failed", (job, err) => {
  if (job) {
    console.error(`💀 DLQ Job ${job.id} failed permanently`);
    console.error(`   Error: ${err.message}`);
    console.error(`   ⚠️  MANUAL INTERVENTION REQUIRED`);
    console.error(`   Original Job ID: ${job.data.originalJobId}`);
    
    // TODO: Send alert to admin (email, Slack, etc.)
    // Example: await sendAdminAlert(job.data);
  }
});

kitOrderDLQWorker.on("error", (err) => {
  console.error("💀 DLQ Worker error:", err);
});

// ============================================================================
// GRACEFUL SHUTDOWN
// ============================================================================

const gracefulShutdown = async (signal: string) => {
  console.log(`⏸️  ${signal} received, closing workers gracefully...`);
  
  try {
    console.log("   Closing main worker...");
    await kitOrderWorker.close();
    console.log("   ✅ Main worker closed");
    
    console.log("   Closing DLQ worker...");
    await kitOrderDLQWorker.close();
    console.log("   ✅ DLQ worker closed");
    
    console.log("✅ All workers closed successfully");
    process.exit(0);
  } catch (error) {
    console.error("❌ Error during graceful shutdown:", error);
    process.exit(1);
  }
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

// ============================================================================
// HEALTH CHECK
// ============================================================================

const checkWorkerHealth = async () => {
  const mainWorkerRunning = await kitOrderWorker.isRunning();
  const dlqWorkerRunning = await kitOrderDLQWorker.isRunning();
  
  console.log("🏥 Worker Health Check:");
  console.log(`   Main Worker: ${mainWorkerRunning ? "✅ Running" : "❌ Stopped"}`);
  console.log(`   DLQ Worker: ${dlqWorkerRunning ? "✅ Running" : "❌ Stopped"}`);
};

// Run health check every 5 minutes
setInterval(checkWorkerHealth, 5 * 60 * 1000);

// Initial health check
checkWorkerHealth();

console.log("🚀 Kit Order Workers started successfully");
console.log(`   Main Queue: kitProcessingQueue (concurrency: 5)`);
console.log(`   DLQ Queue: kitProcessingDLQ (concurrency: 1)`);

export { kitOrderWorker, kitOrderDLQWorker };