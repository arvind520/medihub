/**
 * FILE: server/src/server.js
 * PURPOSE: Main entry point for the MediHelp backend API.
 * BOOT ORDER:
 *   1. Load env vars
 *   2. Create Express app
 *   3. Apply security + parsing middleware
 *   4. Mount routes
 *   5. Attach error handlers
 *   6. Connect DB
 *   7. Start listening
 */
import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
// import dotenv from "dotenv";

import { connectDB } from "./config/db.js";
import healthRoutes from "./routes/health.routes.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import { getJwtSecret } from "./middleware/auth.js";
import userRoutes from "./routes/user.routes.js";
import authRoutes from "./routes/auth.routes.js";
import eventRoutes from "./routes/event.routes.js";
import { createServer } from "http";
import { initSocket } from "./config/socket.js";
import paymentRoutes from "./routes/payment.routes.js";
import reviewRoutes from "./routes/review.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import { migrateLegacyUserAccounts } from "./services/auth-migration.service.js";
import { migrateLegacyEventLifecycle } from "./services/event-migration.service.js";
import { cleanupTerminalEventMedia } from "./services/event-media.service.js";
import Review from "./models/Review.js";

// ---- 2. Create the Express application -------------------------------------
const app = express();

// ---- 3. Global middleware --------------------------------------------------

// helmet: sets secure HTTP headers (X-Frame-Options, CSP, etc.)
app.use(helmet());

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    // origin: [
    //   "http://localhost:5173",
    //   "http://192.168.1.7:5173", // 👈 Add your local network IP access address
    // ],
    credentials: true, // allow cookies/auth headers
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"], // 👈 ADD THIS
    allowedHeaders: ["Content-Type", "Authorization"], // 👈 AND THIS
  }),
);

// express.json: parses JSON bodies into req.body
// limit: prevents huge payloads (DoS protection)
app.use(express.json({ limit: "1mb" }));

// express.urlencoded: parses form submissions
app.use(express.urlencoded({ extended: true }));

// rate-limit: basic protection against brute force & spam
// Applied globally for now; we'll tighten specific routes later.
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 300, // 300 requests per IP per window
    standardHeaders: true,
    legacyHeaders: false,
  }),
);

// ---- 4. Routes -------------------------------------------------------------

// Simple request logger — helps during development
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// Health check
app.use("/api/health", healthRoutes);

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api/auth", authRateLimit, authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/admin", adminRoutes);

// (Phase 1+) We'll mount /api/events, /api/users, etc. here later.

// ---- 5. Error handling (must be LAST) -------------------------------------
app.use(notFound);
app.use(errorHandler);

// ---- 6 + 7. Connect DB, then start server ---------------------------------
const PORT = process.env.PORT || 5000;

async function start() {
  getJwtSecret();
  await connectDB();
  await migrateLegacyUserAccounts();
  await migrateLegacyEventLifecycle();
  await cleanupTerminalEventMedia();
  await Review.createIndexes();
  const httpServer = createServer(app);
  initSocket(httpServer);
  httpServer.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`   Health check: http://localhost:${PORT}/api/health`);
  });
}

start();
