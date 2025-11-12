// worker.ts - Run this as a separate process
import "./workers/kit-order.worker.ts";

console.log("🚀 BullMQ Worker started");
console.log("📊 Listening for jobs in kitProcessingQueue...");
console.log("Press Ctrl+C to stop");

// Keep the process running
process.on("SIGINT", () => {
  console.log("\n⏹️  Shutting down worker...");
  process.exit(0);
});
