import prisma from "./configs/prisma.js";
import "dotenv/config";
import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes.js";
import profileRoutes from "./routes/profile.routes.js";
import aiRoutes from "./ai/ai.routes.js";

const app = express();
const allowedOrigins = [
  process.env.CLIENT_URL,
  process.env.FRONTEND_URL,
  "https://ai-powered-personalized-learning-pa-lilac.vercel.app",
  ...(process.env.NODE_ENV !== "production" ? ["http://localhost:5173", "http://localhost:3000"] : []),
].filter(Boolean).map(origin => origin.replace(/\/+$/, ""));
app.disable("x-powered-by");
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)),
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use(express.json({ limit: "1mb" }));

// Health check
app.get("/", (req, res) => {
  res.send("Server is healthy ❤️");
});

app.get("/health/ready", async (req, res) => {
  try { await prisma.$queryRaw`SELECT 1`; return res.json({ status: "ready" }); }
  catch { return res.status(503).json({ status: "unavailable", dependency: "database" }); }
});

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/ai", aiRoutes);

app.use((req, res) => res.status(404).json({ message: "Endpoint not found" }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status === 400 || err.status === 413 ? err.status : 500;
  res.status(status).json({ message: status === 400 ? "Invalid JSON body" : status === 413 ? "Request too large" : "Internal server error" });
});


export default app;
