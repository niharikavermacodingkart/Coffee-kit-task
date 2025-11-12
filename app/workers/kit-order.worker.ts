// workers/kit-order.worker.ts
import { Worker, Job } from "bullmq";
import connection from "../redis.server";
import { webhookService } from "../services/webhooks.orders.paid.ts";

// Create the worker to process jobs
const kitOrderWorker = new Worker(
  "kitProcessingQueue",
  async (job: Job) => {
    console.log(`🔄 Processing job ${job.id}...`);
    
    // Get webhook event ID from job data
    const { webhookEventId } = job.data;

    // Report progress
    await job.updateProgress(10);

    try {
      // Process the webhook event (replace kit with coffee)
      await webhookService.processWebhookEvent(webhookEventId);
      
      await job.updateProgress(100);
      console.log(`✅ Job ${job.id} completed successfully`);
      
      return { success: true, webhookEventId };
    } catch (error) {
      console.error(`❌ Job ${job.id} failed:`, error);
      throw error; // This will trigger retry logic
    }
  },
  {
    connection,
    concurrency: 5, // Process up to 5 jobs concurrently
    limiter: {
      max: 10, // Max 10 jobs per duration
      duration: 1000, // per 1 second
    },
  }
);

// Worker event handlers
kitOrderWorker.on("completed", (job) => {
  console.log(`✅ Job ${job.id} has completed`);
});

kitOrderWorker.on("failed", (job, err) => {
  if (job) {
    console.error(`❌ Job ${job.id} failed after ${job.attemptsMade} attempts:`, err.message);
  }
});

kitOrderWorker.on("error", (err) => {
  console.error("❌ Worker error:", err);
});

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("⏸️  SIGTERM received, closing worker gracefully...");
  await kitOrderWorker.close();
  process.exit(0);
});

export default kitOrderWorker;