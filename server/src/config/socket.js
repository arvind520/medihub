/**
 * FILE: server/src/config/socket.js
 * PURPOSE: Configures Socket.io for real-time communication.
 * HOW IT WORKS:
 *   1. Client connects and sends their MediHelp session token.
 *   2. We verify the token.
 *   3. We put the user in a "room" named after their account ID.
 *   4. When an event happens (like a helper accepting), we emit
 *      to that specific room.
 */
import { Server } from "socket.io";
import { verifySessionToken } from "../middleware/auth.js";
import User from "../models/User.js";

let io;

export function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || "http://localhost:5173",
      credentials: true,
    },
  });

  // Middleware to authenticate the socket connection
  io.use(async (socket, next) => {
    try {
      // The client will send the token in the auth object
      const token = socket.handshake.auth?.token;
      if (!token)
        return next(new Error("Authentication error: No token provided"));

      const accountId = verifySessionToken(token);
      if (!accountId) return next(new Error("Authentication error: Invalid token"));
      socket.userId = accountId;
      next();
    } catch (err) {
      console.error("Socket authentication failed:", err.message);
      next(new Error("Authentication error: Invalid token"));
    }
  });

  io.on("connection", async (socket) => {
    console.log(`🔌 Socket connected: ${socket.id} (User: ${socket.userId})`);

    // Join a room named after the user's ID.
    // This allows us to send messages specifically to this user.
    socket.join(socket.userId);
    try {
      const user = await User.findOne({ accountId: socket.userId }).select("role isApproved");
      if (user?.role === "helper" && user.isApproved) socket.join("helpers");
      if (user?.role === "admin") socket.join("admins");
    } catch (error) {
      console.error("Could not load socket account:", error.message);
      socket.disconnect(true);
      return;
    }

    socket.on("disconnect", () => {
      console.log(`🔌 Socket disconnected: ${socket.id}`);
    });
  });

  return io;
}

// Helper function to get the `io` instance from other files
export function getIO() {
  if (!io) throw new Error("Socket.io not initialized!");
  return io;
}
