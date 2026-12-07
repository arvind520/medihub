/**
 * FILE: server/src/models/Event.js
 * PURPOSE: Defines the schema for an Event (a patient's request for help).
 * RELATIONSHIPS:
 *   - Links to a Patient (via their MediHelp account ID)
 *   - Will link to a Helper later when accepted (via helperId)
 */
import mongoose from "mongoose";
import crypto from "crypto";

const createMeetingCode = () =>
  crypto.randomInt(0, 10000).toString().padStart(4, "0");

const eventSchema = new mongoose.Schema(
  {
    // Who created this? (We store the Patient's account ID for lookup)
    patientId: {
      type: String,
      required: true,
      index: true,
    },

    // Event Details
    hospitalName: { type: String, required: true },
    date: { type: Date, required: true },
    durationHours: { type: Number, required: true, min: 2, max: 12, default: 2 },

    // What kind of help is needed? (Checkboxes on the frontend)
    requirements: {
      type: [String],
      enum: ["queue", "doctor", "guide", "medicine", "paperwork"],
      required: true,
    },

    // Free-text notes from the patient
    notes: { type: String, default: "" },
    attachments: {
      type: [{
        fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
        filename: { type: String, required: true },
        contentType: { type: String, required: true },
        size: { type: Number, required: true },
      }],
      default: [],
    },
    voiceNote: {
      fileId: { type: mongoose.Schema.Types.ObjectId, default: null },
      filename: { type: String, default: "" },
      contentType: { type: String, default: "" },
      size: { type: Number, default: 0 },
    },

    // Lifecycle of the event
    status: {
      type: String,
      enum: [
        "pending_payment",
        "open",
        "accepted",
        "ongoing",
        "completed",
        "cancelled",
      ],
      default: "pending_payment", // Starts as 'open' so helpers can find it
    },

    // Who accepted it? (Filled in Phase 3)
    helperId: { type: String, default: null },
    helperPhone: { type: String, default: null },

    // Payment info (Filled in Phase 5)
    amount: { type: Number, required: true, default: 199 },
    razorpayOrderId: { type: String, default: null },
    razorpayPaymentId: { type: String, default: null },
    meetingCode: { type: String, default: createMeetingCode },
    acceptedAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancellationBy: {
      type: String,
      enum: ["patient", "helper", null],
      default: null,
    },
    cancellationReasons: { type: [String], default: [] },
    cancellationMessage: { type: String, default: "" },
    cancellationPenaltyPercent: { type: Number, min: 0, max: 100, default: 10 },
    startedCancellationPenaltyPercent: {
      type: Number,
      min: 0,
      max: 100,
      default: 20,
    },
    adminPenaltyAdjustmentAmount: { type: Number, default: 0 },
    adminPenaltyAdjustmentReason: { type: String, default: "" },
    appliedPenaltyPercent: { type: Number, min: 0, max: 100, default: 0 },
    penaltyAmount: { type: Number, min: 0, default: 0 },
    penaltyChargedTo: { type: String, default: null },
    refundStatus: {
      type: String,
      enum: ["none", "processed", "failed"],
      default: "none",
    },
  },
  { timestamps: true },
);

eventSchema.index(
  { meetingCode: 1 },
  { unique: true, partialFilterExpression: { meetingCode: { $type: "string" } } },
);

export default mongoose.model("Event", eventSchema);
