// queues/kit-order.queue.ts
import { Queue } from "bullmq";
import connection from "../redis.server";

console.log('-------------------- Kit Order Queue Started ------------------------');

// Create the queue with retry configuration
export const kitOrderQueue = new Queue("kitProcessingQueue", {
  connection,
  defaultJobOptions: {
    attempts: 3, // Retry up to 3 times
    backoff: {
      type: "exponential",
      delay: 5000, // Start with 5 seconds, then exponential backoff
    },
    removeOnComplete: {
      age: 7 * 24 * 3600, // Keep completed jobs for 7 days
      count: 1000, // Keep last 1000 completed jobs
    },
    removeOnFail: {
      age: 30 * 24 * 3600, // Keep failed jobs for 30 days
    },
  },
});

console.log('✅ Kit order queue created successfully');

// Log queue events for monitoring
kitOrderQueue.on("error", (err) => {
  console.log('-------------------- Queue Error Event ------------------------');
  console.error("❌ Queue error:", err);
  console.log('--------------------- Queue Error Event Ended -------------------------');
});

console.log("✅ Kit order queue initialized");
console.log('--------------------- Kit Order Queue Ended -------------------------');