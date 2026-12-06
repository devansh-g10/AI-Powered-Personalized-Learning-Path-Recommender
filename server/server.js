import "dotenv/config";
import app from "./app.js";
import prisma from "./configs/prisma.js";
import { closeRedis } from "./configs/redis.js";
import { closePersistenceQueue } from "./configs/bullmq.js";
import { startPersistenceWorker, stopPersistenceWorker } from "./workers/persistence.worker.js";
const PORT = process.env.PORT || 4000;
// Start server
const server = app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);

  // Start the BullMQ persistence worker (embedded mode)
  if (process.env.PERSISTENCE_MODE === "queue") startPersistenceWorker();
});

// ─── Graceful shutdown ────────────────────────────────────────────────────────
async function shutdown(signal) {
  console.log(`\nReceived ${signal} — shutting down gracefully...`);

  // Stop accepting new connections
  server.close(async () => {
    try {
      await stopPersistenceWorker();
      await closePersistenceQueue();
      await closeRedis();
      await prisma.$disconnect();
      console.log("✅ Graceful shutdown complete.");
      process.exit(0);
    } catch (err) {
      console.error("Shutdown error:", err.message);
      process.exit(1);
    }
  });

  // Force exit after 15 seconds if graceful shutdown hangs
  setTimeout(() => {
    console.error("Forced exit after timeout.");
    process.exit(1);
  }, 15000);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));