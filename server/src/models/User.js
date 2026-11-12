/**
 * FILE: server/src/models/User.js
 * PURPOSE: Defines the schema for a User in MongoDB.
 * WHY: Password hashes authenticate users; MongoDB stores
 *      profile and marketplace data.
 */
import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    accountId: {
      type: String,
      required: true,
      unique: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, select: false },
    firstName: { type: String },
    lastName: { type: String },

    // ROLES: 'patient', 'helper', or 'admin'
    // Default is patient. They can switch to helper later.
    role: {
      type: String,
      enum: ["patient", "helper", "admin"],
      default: "patient",
    },

    // Optional fields for helpers (Phase 3+)
    // phone: { type: String },
    phone: { type: String, trim: true },
    onboardingComplete: { type: Boolean, default: true },
    isApproved: { type: Boolean, default: false }, // Admin approves helpers
    avgRating: { type: Number, default: 0 },
    totalReviews: { type: Number, default: 0 },
    penaltyBalance: { type: Number, default: 0 },
    kycDocument: { type: String, default: null }, // URL or text of ID (e.g., Aadhaar)
    kycRejectionReason: { type: String, default: "" },
    kycStatus: {
      type: String,
      enum: ["not_submitted", "pending", "approved", "rejected"],
      default: "not_submitted",
    },
  },
  { timestamps: true }, // Automatically adds createdAt and updatedAt
);

export default mongoose.model("User", userSchema);
