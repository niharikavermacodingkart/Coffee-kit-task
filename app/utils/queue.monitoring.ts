// utils/queue.monitoring.ts - DLQ MONITORING
import { kitOrderQueue, kitOrderDLQ } from '../queues/kit-order.queue';

export const queueMonitor = {
  // Get queue metrics
  async getQueueStats() {
    const mainQueueStats = await kitOrderQueue.getJobCounts();
    const dlqStats = await kitOrderDLQ.getJobCounts();
    
    return {
      mainQueue: mainQueueStats,
      dlq: dlqStats,
      timestamp: new Date().toISOString(),
    };
  },

  // Get failed jobs from DLQ
  async getDLQJobs() {
    const jobs = await kitOrderDLQ.getJobs(['failed', 'waiting', 'active']);
    return jobs.map(job => ({
      id: job.id,
      data: job.data,
      failedReason: job.failedReason,
      attemptsMade: job.attemptsMade,
      timestamp: job.timestamp,
    }));
  },

  // Retry specific DLQ job
  async retryDLQJob(jobId: string) {
    const job = await kitOrderDLQ.getJob(jobId);
    if (!job) {
      throw new Error(`DLQ Job ${jobId} not found`);
    }

    // Move back to main queue for retry
    await kitOrderQueue.add('process-order', job.data.originalData, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 10000 },
    });

    // Remove from DLQ
    await job.remove();

    return { success: true, jobId };
  },

  // Clean old completed jobs
  async cleanOldJobs(days: number = 7) {
    const cutoffTime = Date.now() - (days * 24 * 60 * 60 * 1000);
    
    // Clean main queue
    const mainJobs = await kitOrderQueue.getJobs(['completed']);
    const oldMainJobs = mainJobs.filter(job => job.timestamp < cutoffTime);
    
    for (const job of oldMainJobs) {
      await job.remove();
    }

    // Clean DLQ
    const dlqJobs = await kitOrderDLQ.getJobs(['completed']);
    const oldDLQJobs = dlqJobs.filter(job => job.timestamp < cutoffTime);
    
    for (const job of oldDLQJobs) {
      await job.remove();
    }

    return {
      mainQueueCleaned: oldMainJobs.length,
      dlqCleaned: oldDLQJobs.length,
    };
  },
};