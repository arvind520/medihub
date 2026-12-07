/**
 * FILE: server/src/routes/payment.routes.js
 * PURPOSE: Handles Razorpay order creation and verification.
 */
import { Router } from "express";
import Razorpay from "razorpay";
import crypto from "crypto";
import { getAuth } from "../middleware/auth.js";
import Event from "../models/Event.js";
import { getIO } from "../config/socket.js";

const router = Router();

// Initialize Razorpay with keys from .env
const razorpay =
  process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
    ? new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
      })
    : null;

/**
 * POST /api/payments/create-order
 * PROTECTED: Creates a Razorpay order for an event.
 */
router.post("/create-order", async (req, res, next) => {
  try {
    const { userId: accountId } = getAuth(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });

    const { eventId } = req.body;

    // 1. Find the event
    const event = await Event.findById(eventId);
    if (!event) return res.status(404).json({ error: "Event not found" });
    if (event.patientId !== accountId)
      return res.status(403).json({ error: "Forbidden" });
    if (event.status !== "pending_payment") {
      return res.status(409).json({ error: "This request is not awaiting payment." });
    }
    if (!razorpay) {
      return res.status(503).json({ error: "Payment is not configured. Please contact support." });
    }

    // 2. Create Razorpay order
    // Razorpay expects amounts in paise (₹199 = 19900 paise)
    const options = {
      amount: event.amount * 100,
      currency: "INR",
      receipt: `receipt_${event._id}`,
    };

    const order = await razorpay.orders.create(options);

    // 3. Save the order ID to the event
    event.razorpayOrderId = order.id;
    await event.save();

    res.json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/payments/verify
 * PROTECTED: Verifies the payment signature after successful checkout.
 */
router.post("/verify", async (req, res, next) => {
  try {
    const { userId: accountId } = getAuth(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      eventId,
    } = req.body;

    if (!razorpay || !process.env.RAZORPAY_KEY_SECRET) {
      return res.status(503).json({ error: "Payment is not configured." });
    }
    const event = await Event.findById(eventId);
    if (!event) return res.status(404).json({ error: "Request not found." });
    if (event.patientId !== accountId) return res.status(403).json({ error: "Forbidden" });
    if (event.razorpayOrderId !== razorpay_order_id) {
      return res.status(400).json({ error: "Payment order does not match this request." });
    }
    if (event.status === "open" && event.razorpayPaymentId === razorpay_payment_id) {
      return res.json({ success: true, event });
    }
    if (event.status !== "pending_payment") {
      return res.status(409).json({ error: "This request is not awaiting payment." });
    }

    // Verify that the signature belongs to the saved order.
    // This proves the payment actually came from Razorpay and wasn't faked by the frontend
    const body = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(body.toString())
      .digest("hex");

    const expected = Buffer.from(expectedSignature, "hex");
    const provided = Buffer.from(
      typeof razorpay_signature === "string" ? razorpay_signature : "",
      "hex",
    );
    const isAuthentic =
      expected.length === provided.length &&
      expected.length > 0 &&
      crypto.timingSafeEqual(expected, provided);

    if (!isAuthentic) {
      return res.status(400).json({ error: "Payment verification failed" });
    }

    // 2. Update the Event to 'open' so helpers can see it
    const updatedEvent = await Event.findOneAndUpdate(
      { _id: eventId, status: "pending_payment", razorpayOrderId: razorpay_order_id },
      {
        status: "open",
        razorpayPaymentId: razorpay_payment_id,
      },
      { new: true },
    );

    if (!updatedEvent) {
      return res.status(409).json({ error: "Request payment status changed; reload the dashboard." });
    }
    try {
      const eventForHelpers = updatedEvent.toObject ? updatedEvent.toObject() : { ...updatedEvent };
      delete eventForHelpers.meetingCode;
      delete eventForHelpers.attachments;
      getIO().to("helpers").emit("event:created", { event: eventForHelpers });
      getIO().to("admins").emit("event:created", { event: eventForHelpers });
    } catch (socketError) {
      console.error("Could not publish paid request to helpers:", socketError.message);
    }
    res.json({ success: true, event: updatedEvent });
  } catch (err) {
    next(err);
  }
});

export default router;
