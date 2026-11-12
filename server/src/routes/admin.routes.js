/**
 * FILE: server/src/routes/admin.routes.js
 * PURPOSE: Endpoints only an Admin can access.
 */
import { Router } from "express";
import { getAuth } from "../middleware/auth.js";
import User from "../models/User.js";
import Event from "../models/Event.js";
import { getIO } from "../config/socket.js";

const router = Router();

// Middleware to ensure the user is an admin
const requireAdmin = async (req, res, next) => {
  try {
    const { userId: accountId } = getAuth(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const user = await User.findOne({ accountId }).select("role");
    if (!user || user.role !== "admin") {
      return res.status(403).json({ error: "Admin access required" });
    }
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/helpers
 * PROTECTED: Fetches all helpers waiting for KYC approval.
 */
router.get("/helpers", requireAdmin, async (req, res, next) => {
  try {
    const helpers = await User.find({
      role: "helper",
      kycStatus: "pending",
    }).select("-passwordHash");
    res.json({ success: true, helpers });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/approve/:accountId
 * PROTECTED: Approves a helper.
 */
router.post("/approve/:accountId", requireAdmin, async (req, res, next) => {
  try {
    const user = await User.findOneAndUpdate(
      { accountId: req.params.accountId, role: "helper", kycStatus: "pending" },
      { isApproved: true, kycStatus: "approved" },
      { new: true },
    ).select("-passwordHash");
    if (!user) return res.status(404).json({ error: "Pending helper not found." });
    res.json({ success: true, user });
  } catch (err) {
    next(err);
  }
});

router.post("/reject/:accountId", requireAdmin, async (req, res, next) => {
  try {
    const reason =
      typeof req.body.reason === "string" ? req.body.reason.trim().slice(0, 500) : "";
    const user = await User.findOneAndUpdate(
      { accountId: req.params.accountId, role: "helper", kycStatus: "pending" },
      { isApproved: false, kycStatus: "rejected", kycRejectionReason: reason },
      { new: true },
    ).select("-passwordHash");
    if (!user) return res.status(404).json({ error: "Pending helper not found." });
    res.json({ success: true, user });
  } catch (error) {
    next(error);
  }
});

router.get("/events", requireAdmin, async (_req, res, next) => {
  try {
    const events = await Event.find()
      .sort({ updatedAt: -1 })
      .limit(200);
    res.json({ success: true, events });
  } catch (error) {
    next(error);
  }
});

router.patch("/events/:eventId/penalties", requireAdmin, async (req, res, next) => {
  try {
    const {
      cancellationPenaltyPercent,
      startedCancellationPenaltyPercent,
    } = req.body;
    const adminPenaltyAdjustmentAmount = req.body.adminPenaltyAdjustmentAmount ?? 0;
    const adminPenaltyAdjustmentReason = req.body.adminPenaltyAdjustmentReason ?? "";
    const isValidPercent = (value) =>
      Number.isFinite(value) && value >= 0 && value <= 100;
    if (
      typeof adminPenaltyAdjustmentAmount !== "number" ||
      typeof adminPenaltyAdjustmentReason !== "string"
    ) {
      return res.status(400).json({ error: "Enter a valid penalty adjustment and reason." });
    }
    const reason = adminPenaltyAdjustmentReason.trim().slice(0, 500);
    if (
      !isValidPercent(cancellationPenaltyPercent) ||
      !isValidPercent(startedCancellationPenaltyPercent) ||
      !Number.isFinite(adminPenaltyAdjustmentAmount)
    ) {
      return res.status(400).json({ error: "Enter valid penalty settings." });
    }

    const existing = await Event.findById(req.params.eventId);
    if (!existing) return res.status(404).json({ error: "Request not found." });
    if (["completed", "cancelled"].includes(existing.status)) {
      return res.status(409).json({ error: "Penalty terms cannot be changed after an event ends." });
    }
    if (
      Math.abs(adminPenaltyAdjustmentAmount) > existing.amount ||
      (adminPenaltyAdjustmentAmount !== 0 && !reason)
    ) {
      return res.status(400).json({
        error: "Adjustment must be within the booking amount and include a reason.",
      });
    }

    existing.cancellationPenaltyPercent = cancellationPenaltyPercent;
    existing.startedCancellationPenaltyPercent = startedCancellationPenaltyPercent;
    existing.adminPenaltyAdjustmentAmount = adminPenaltyAdjustmentAmount;
    existing.adminPenaltyAdjustmentReason = reason;
    const event = await existing.save();
    const publicEvent = event.toObject();
    delete publicEvent.meetingCode;
    try {
      const io = getIO();
      io.to(event.patientId).emit("event:penalty-updated", { event: publicEvent });
      if (event.helperId) {
        io.to(event.helperId).emit("event:penalty-updated", { event: publicEvent });
      }
      if (event.status === "open") {
        io.to("helpers").emit("event:penalty-updated", { event: publicEvent });
      }
    } catch (socketError) {
      console.error("Could not publish penalty update:", socketError.message);
    }
    res.json({ success: true, event });
  } catch (error) {
    next(error);
  }
});

export default router;
