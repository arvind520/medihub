/**
 * FILE: server/src/models/Review.js
 * PURPOSE: Stores the rating a patient gives to a helper after a job.
 */
import mongoose from "mongoose";

const reviewSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true,
      unique: true, // A patient can only review a specific event ONCE
    },
    patientId: {
      type: String, // MediHelp account ID of the patient
      required: true,
    },
    helperId: {
      type: String, // MediHelp account ID of the helper
      required: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    comment: {
      type: String,
      default: "",
      maxlength: 1500,
    },
    experienceTags: {
      type: [String],
      enum: [
        "Friendly",
        "On time",
        "Helpful",
        "Clear communication",
        "Respectful",
        "Needs improvement",
      ],
      default: [],
    },
  },
  { timestamps: true },
);

export default mongoose.model("Review", reviewSchema);
