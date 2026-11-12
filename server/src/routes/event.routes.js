import { Router } from "express";
import crypto from "crypto";
import Razorpay from "razorpay";
import { getAuth } from "../middleware/auth.js";
import Event from "../models/Event.js";
import User from "../models/User.js";
import { getIO } from "../config/socket.js";

const router = Router();
const razorpay =
  process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
    ? new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
      })
    : null;

const getAccount = (req) => getAuth(req).userId;
const getBookingAmount = (hours) => 199 + (hours - 2) * 100;
const safeEventForHelper = (event) => {
  const result = event.toObject ? event.toObject() : { ...event };
  delete result.meetingCode;
  return result;
};
const emit = (room, eventName, payload) => {
  try {
    getIO().to(room).emit(eventName, payload);
  } catch (error) {
    console.error(`Socket emit failed (${eventName}):`, error.message);
  }
};

router.post("/", async (req, res, next) => {
  try {
    const accountId = getAccount(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const user = await User.findOne({ accountId });
    if (!user || user.role !== "patient") {
      return res.status(403).json({ error: "Only patients can create requests." });
    }

    const { hospitalName, date, durationHours, requirements, notes } = req.body;
    const hours = Number(durationHours);
    if (
      typeof hospitalName !== "string" ||
      !hospitalName.trim() ||
      hospitalName.trim().length > 160 ||
      !date ||
      !Number.isFinite(new Date(date).getTime()) ||
      !Number.isInteger(hours) ||
      hours < 2 ||
      hours > 12 ||
      !Array.isArray(requirements) ||
      requirements.length === 0 ||
      requirements.some(
        (item) => !["queue", "doctor", "guide", "medicine", "paperwork"].includes(item),
      )
    ) {
      return res.status(400).json({ error: "Enter valid request details (minimum 2 hours)." });
    }

    const event = await Event.create({
      patientId: accountId,
      hospitalName: hospitalName.trim(),
      date: new Date(date),
      durationHours: hours,
      amount: getBookingAmount(hours),
      requirements,
      notes: typeof notes === "string" ? notes.trim().slice(0, 2000) : "",
      status: "pending_payment",
    });

    emit("admins", "event:created", {
      event: { ...event.toObject(), meetingCode: undefined },
    });
    res.status(201).json({ success: true, event });
  } catch (error) {
    next(error);
  }
});

router.get("/mine", async (req, res, next) => {
  try {
    const accountId = getAccount(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const events = await Event.find({ patientId: accountId }).sort({ createdAt: -1 });
    res.json({ success: true, events });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const accountId = getAccount(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const { hospitalName, date, durationHours, requirements, notes } = req.body;
    const hours = Number(durationHours);
    if (
      typeof hospitalName !== "string" ||
      !hospitalName.trim() ||
      hospitalName.trim().length > 160 ||
      !date ||
      !Number.isFinite(new Date(date).getTime()) ||
      !Number.isInteger(hours) ||
      hours < 2 ||
      hours > 12 ||
      !Array.isArray(requirements) ||
      requirements.length === 0 ||
      requirements.some(
        (item) => !["queue", "doctor", "guide", "medicine", "paperwork"].includes(item),
      )
    ) {
      return res.status(400).json({ error: "Enter valid request details (minimum 2 hours)." });
    }

    const event = await Event.findOneAndUpdate(
      { _id: req.params.id, patientId: accountId, status: "pending_payment" },
      {
        hospitalName: hospitalName.trim(),
        date: new Date(date),
        durationHours: hours,
        amount: getBookingAmount(hours),
        requirements,
        notes: typeof notes === "string" ? notes.trim().slice(0, 2000) : "",
        razorpayOrderId: null,
      },
      { new: true, runValidators: true },
    );
    if (!event) return res.status(404).json({ error: "Pending request not found." });
    res.json({ success: true, event });
  } catch (error) {
    next(error);
  }
});

router.get("/open", async (req, res, next) => {
  try {
    const accountId = getAccount(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const helper = await User.findOne({ accountId });
    if (!helper || helper.role !== "helper") {
      return res.status(403).json({ error: "Only helpers can view available jobs." });
    }
    if (!helper.isApproved) {
      return res.status(403).json({ error: "Your account is pending admin approval." });
    }

    const events = await Event.find({ status: "open" })
      .select("-meetingCode")
      .sort({ date: 1 });
    res.json({ success: true, events });
  } catch (error) {
    next(error);
  }
});

router.get("/helper/active", async (req, res, next) => {
  try {
    const accountId = getAccount(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const events = await Event.find({
      helperId: accountId,
      status: { $in: ["accepted", "ongoing"] },
    }).sort({ date: 1 });
    const eventsWithContacts = await Promise.all(
      events.map(async (event) => {
        const patient = await User.findOne({ accountId: event.patientId }).select("phone");
        const safeEvent = safeEventForHelper(event);
        safeEvent.patientPhone = patient?.phone || null;
        return safeEvent;
      }),
    );
    res.json({ success: true, events: eventsWithContacts });
  } catch (error) {
    next(error);
  }
});

router.get("/helper/history", async (req, res, next) => {
  try {
    const accountId = getAccount(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const events = await Event.find({
      helperId: accountId,
      status: { $in: ["completed", "cancelled"] },
    })
      .select("-meetingCode")
      .sort({ updatedAt: -1 })
      .limit(100);
    res.json({ success: true, events });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/accept", async (req, res, next) => {
  try {
    const accountId = getAccount(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const helper = await User.findOne({ accountId });
    if (!helper || helper.role !== "helper") {
      return res.status(403).json({ error: "Only helpers can accept requests." });
    }
    if (!helper.isApproved) {
      return res.status(403).json({ error: "Your account is pending admin approval." });
    }

    const offeredEvent = await Event.findById(req.params.id).select("durationHours status");
    if (!offeredEvent || offeredEvent.status !== "open") {
      return res.status(409).json({ error: "Request is no longer available." });
    }
    const acceptedAt = new Date();
    const event = await Event.findOneAndUpdate(
      { _id: req.params.id, status: "open" },
      {
        status: "accepted",
        helperId: accountId,
        helperPhone: helper.phone,
        acceptedAt,
        endsAt: null,
      },
      { new: true },
    );
    if (!event) {
      return res.status(409).json({ error: "Request is no longer available." });
    }

    const safeEvent = safeEventForHelper(event);
    emit(event.patientId, "event:accepted", {
      message: "A helper has accepted your request.",
      event,
    });
    emit(accountId, "event:accepted", {
      message: "You accepted this request. The timer starts when the patient's code is verified.",
      event: safeEvent,
    });
    emit("admins", "event:accepted", { event: safeEvent });
    res.json({ success: true, event: safeEvent });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/start", async (req, res, next) => {
  try {
    const accountId = getAccount(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const { code } = req.body;
    if (typeof code !== "string" || !/^\d{4}$/.test(code)) {
      return res.status(400).json({ error: "Enter the 4-digit patient start code." });
    }

    const waitingEvent = await Event.findById(req.params.id).select(
      "helperId status durationHours",
    );
    if (!waitingEvent) return res.status(404).json({ error: "Request not found." });
    if (waitingEvent.helperId !== accountId) {
      return res.status(403).json({ error: "You are not assigned to this request." });
    }

    const startedAt = new Date();
    const event = await Event.findOneAndUpdate(
      {
        _id: req.params.id,
        helperId: accountId,
        status: "accepted",
        meetingCode: code,
      },
      {
        status: "ongoing",
        startedAt,
        endsAt: new Date(
          startedAt.getTime() + waitingEvent.durationHours * 60 * 60 * 1000,
        ),
      },
      { new: true },
    );

    if (!event) {
      const current = await Event.findById(req.params.id).select(
        "helperId status durationHours meetingCode",
      );
      if (!current) return res.status(404).json({ error: "Request not found." });
      if (current.helperId !== accountId) {
        return res.status(403).json({ error: "You are not assigned to this request." });
      }
      if (current.status !== "accepted") {
        return res.status(409).json({ error: "Request is not waiting to be started." });
      }
      return res.status(400).json({ error: "That start code is incorrect." });
    }

    const safeEvent = safeEventForHelper(event);
    emit(event.patientId, "event:started", { event });
    emit(accountId, "event:started", { event: safeEvent });
    emit("admins", "event:started", { event: safeEvent });
    res.json({ success: true, event: safeEvent });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/complete", async (req, res, next) => {
  try {
    const accountId = getAccount(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const event = await Event.findOneAndUpdate(
      { _id: req.params.id, helperId: accountId, status: "ongoing" },
      { status: "completed", completedAt: new Date(), meetingCode: null },
      { new: true },
    );
    if (!event) {
      const existing = await Event.findById(req.params.id).select("helperId status");
      if (!existing) return res.status(404).json({ error: "Request not found." });
      if (existing.helperId !== accountId) {
        return res.status(403).json({ error: "You are not assigned to this request." });
      }
      return res.status(400).json({ error: "Start the request with the patient's code before completing it." });
    }
    const safeEvent = safeEventForHelper(event);
    emit(event.patientId, "event:completed", {
      message: "Your helper has marked the request as completed.",
      event,
    });
    emit(accountId, "event:completed", { event: safeEvent });
    emit("admins", "event:completed", { event: safeEvent });
    res.json({ success: true, event: safeEvent });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/cancel", async (req, res, next) => {
  try {
    const accountId = getAccount(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const { reasons, message = "" } = req.body;
    const selectedReasons = Array.isArray(reasons)
      ? [...new Set(reasons.filter((reason) => typeof reason === "string"))]
      : [];
    if (selectedReasons.length === 0 || selectedReasons.length > 8) {
      return res.status(400).json({ error: "Select at least one cancellation reason." });
    }
    if (typeof message !== "string" || message.length > 1000) {
      return res.status(400).json({ error: "Custom message must be 1000 characters or fewer." });
    }

    const existing = await Event.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Request not found." });
    let cancelledBy;
    let penaltyPercent = 0;
    let chargedTo = null;
    if (existing.patientId === accountId) {
      cancelledBy = "patient";
    } else if (existing.helperId === accountId) {
      cancelledBy = "helper";
    } else {
      return res.status(403).json({ error: "You are not part of this request." });
    }
    if (!["pending_payment", "open", "accepted", "ongoing"].includes(existing.status)) {
      return res.status(409).json({ error: "This request can no longer be cancelled." });
    }
    if (existing.status === "pending_payment" && cancelledBy !== "patient") {
      return res.status(403).json({ error: "Only the patient can cancel an unpaid request." });
    }

    if (existing.status === "accepted" || existing.status === "ongoing") {
      penaltyPercent =
        existing.status === "ongoing"
          ? existing.startedCancellationPenaltyPercent ?? 20
          : existing.cancellationPenaltyPercent ?? 10;
      chargedTo = cancelledBy === "patient" ? existing.patientId : existing.helperId;
    }
    const basePenaltyAmount = (existing.amount * penaltyPercent) / 100;
    const adjustmentAmount = ["accepted", "ongoing"].includes(existing.status)
      ? existing.adminPenaltyAdjustmentAmount || 0
      : 0;
    const penaltyAmount = Number(
      Math.max(
        0,
        Math.min(
          existing.amount,
          basePenaltyAmount + adjustmentAmount,
        ),
      ).toFixed(2),
    );
    const appliedPenaltyPercent = existing.amount
      ? Number(((penaltyAmount / existing.amount) * 100).toFixed(2))
      : 0;
    const event = await Event.findOneAndUpdate(
      {
        _id: existing._id,
        status: existing.status,
        ...(cancelledBy === "patient"
          ? { patientId: accountId }
          : { helperId: accountId }),
      },
      {
        status: "cancelled",
        cancellationBy: cancelledBy,
        cancellationReasons: selectedReasons,
        cancellationMessage: message.trim(),
        appliedPenaltyPercent,
        penaltyAmount,
        penaltyChargedTo: chargedTo,
        meetingCode: null,
      },
      { new: true },
    );
    if (!event) return res.status(409).json({ error: "Request status changed; reload and try again." });

    if (cancelledBy === "helper" && chargedTo && penaltyAmount > 0) {
      await User.updateOne({ accountId: chargedTo }, { $inc: { penaltyBalance: penaltyAmount } });
    }

    let refundMessage = "No refund was needed.";
    if (event.razorpayPaymentId && razorpay) {
      const refundAmount = Math.max(0, event.amount - (cancelledBy === "patient" ? penaltyAmount : 0));
      try {
        if (refundAmount > 0) {
          await razorpay.payments.refund(event.razorpayPaymentId, {
            amount: Math.round(refundAmount * 100),
            notes: { reason: selectedReasons.join(", ").slice(0, 250) },
          });
        }
        event.refundStatus = "processed";
        await event.save();
        refundMessage = `Refund of ₹${refundAmount} initiated.`;
      } catch (refundError) {
        console.error("Razorpay refund failed:", refundError.message);
        event.refundStatus = "failed";
        await event.save();
        refundMessage = "Cancellation saved, but the refund failed and needs admin review.";
      }
    } else if (event.razorpayPaymentId) {
      event.refundStatus = "failed";
      await event.save();
      refundMessage = "Cancellation saved; Razorpay is not configured, so the refund needs admin review.";
    }

    const chargedToRole =
      chargedTo === event.patientId ? "patient" : chargedTo === event.helperId ? "helper" : null;
    const patientMessage =
      penaltyAmount > 0
        ? `Request cancelled by ${cancelledBy}. ₹${penaltyAmount.toFixed(2)} penalty applied to the ${chargedToRole}.`
        : `Request cancelled by ${cancelledBy}. No penalty was applied.`;
    const helperMessage = patientMessage;
    emit(event.patientId, "event:cancelled", { message: patientMessage, event });
    if (event.helperId) {
      emit(event.helperId, "event:cancelled", { message: helperMessage, event: safeEventForHelper(event) });
    }
    emit("admins", "event:cancelled", { event: safeEventForHelper(event) });
    res.json({
      success: true,
      message: `${patientMessage} ${refundMessage}`,
      event,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
