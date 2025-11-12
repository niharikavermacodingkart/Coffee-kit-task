// redis.server.ts
import IORedis from "ioredis";

console.log('-------------------- Redis Server Config Started ------------------------');

// Create a single Redis connection for BullMQ
// This connection will be shared across queues and workers
const connection = new IORedis({
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379"),
  maxRetriesPerRequest: null, // Required for BullMQ
  enableReadyCheck: false,
  retryStrategy(times) {
    console.log(`🔄 Redis retry attempt ${times}`);
    const delay = Math.min(times * 50, 2000);
    console.log(`⏰ Retry delay: ${delay}ms`);
    return delay;
  },
});

console.log('✅ Redis connection instance created');
console.log(`🔧 Configuration:`);
console.log(`   🏠 Host: ${process.env.REDIS_HOST || "localhost"}`);
console.log(`   🚪 Port: ${parseInt(process.env.REDIS_PORT || "6379")}`);
console.log(`   🔄 Max Retries Per Request: null`);
console.log(`   🔍 Enable Ready Check: false`);

connection.on("error", (err) => {
  console.log('-------------------- Redis Error Event ------------------------');
  console.error("❌ Redis connection error:", err);
  console.log('--------------------- Redis Error Event Ended -------------------------');
});

connection.on("connect", () => {
  console.log('-------------------- Redis Connect Event ------------------------');
  console.log("✅ Redis connected successfully");
  console.log('--------------------- Redis Connect Event Ended -------------------------');
});

connection.on("ready", () => {
  console.log('-------------------- Redis Ready Event ------------------------');
  console.log("✅ Redis connection ready");
  console.log('--------------------- Redis Ready Event Ended -------------------------');
});

connection.on("close", () => {
  console.log('-------------------- Redis Close Event ------------------------');
  console.log("🔌 Redis connection closed");
  console.log('--------------------- Redis Close Event Ended -------------------------');
});

connection.on("reconnecting", () => {
  console.log('-------------------- Redis Reconnecting Event ------------------------');
  console.log("🔄 Redis reconnecting...");
  console.log('--------------------- Redis Reconnecting Event Ended -------------------------');
});

console.log('✅ Redis event listeners registered');
console.log('✅ Redis configuration complete');
console.log('--------------------- Redis Server Config Ended -------------------------');

export default connection;