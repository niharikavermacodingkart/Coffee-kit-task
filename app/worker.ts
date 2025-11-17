// server.ts or app.ts - ADD THESE LINES
import { kitOrderWorker, kitOrderDLQWorker } from './workers/kit-order.worker';

console.log('✅ BullMQ Workers Initialized:');
console.log('   - Main Kit Order Worker');
console.log('   - DLQ Recovery Worker');

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('🔄 Shutting down BullMQ workers gracefully...');
  await kitOrderWorker.close();
  await kitOrderDLQWorker.close();
  process.exit(0);
});