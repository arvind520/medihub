/**
 * FILE: server/src/routes/review.routes.js
 * PURPOSE: Handles submitting reviews and updating helper ratings.
 */
import { Router } from "express";
import { getAuth } from "../middleware/auth.js";
import Review from "../models/Review.js";
import Event from "../models/Event.js";
import User from "../models/User.js";

const router = Router();

router.get("/mine", async (req, res, next) => {
  try {
    const { userId: accountId } = getAuth(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    const reviews = await Review.find({ patientId: accountId }).select("eventId");
    res.json({ success: true, reviews });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/reviews
 * PROTECTED: Patient submits a rating for a completed event.
 */
router.post("/", async (req, res, next) => {
  try {
    const { userId: accountId } = getAuth(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });

    const { eventId, rating, comment, experienceTags = [] } = req.body;
    const numericRating = Number(rating);
    const allowedTags = [
      "Friendly",
      "On time",
      "Helpful",
      "Clear communication",
      "Respectful",
      "Needs improvement",
    ];
    if (
      !Number.isInteger(numericRating) ||
      numericRating < 1 ||
      numericRating > 5 ||
      !Array.isArray(experienceTags) ||
      experienceTags.some((tag) => !allowedTags.includes(tag)) ||
      (typeof comment !== "string" || comment.length > 1500)
    ) {
      return res.status(400).json({ error: "Enter a valid rating and review." });
    }

    // 1. Validate the event
    const event = await Event.findById(eventId);
    if (!event) return res.status(404).json({ error: "Event not found" });

    if (event.patientId !== accountId) {
      return res
        .status(403)
        .json({ error: "You can only review your own events" });
    }
    if (event.status !== "completed") {
      return res
        .status(400)
        .json({ error: "You can only review completed events" });
    }

    // 2. Create the review
    const review = await Review.create({
      eventId,
      patientId: accountId,
      helperId: event.helperId,
      rating: numericRating,
      comment: comment.trim(),
      experienceTags,
    });

    // 3. Calculate the Helper's new average rating
    // Find all reviews for this helper
    const allHelperReviews = await Review.find({ helperId: event.helperId });

    // Sum up all the ratings and divide by the number of reviews
    const totalRating = allHelperReviews.reduce(
      (sum, rev) => sum + rev.rating,
      0,
    );
    const avgRating = totalRating / allHelperReviews.length;

    // Update the Helper's User document
    await User.findOneAndUpdate(
      { accountId: event.helperId },
      {
        avgRating: Number(avgRating.toFixed(1)),
        totalReviews: allHelperReviews.length,
      },
    );

    res.status(201).json({ success: true, review });
  } catch (err) {
    // Handle duplicate review error (MongoDB unique index)
    if (err.code === 11000) {
      return res
        .status(400)
        .json({ error: "You have already reviewed this event" });
    }
    next(err);
  }
});

export default router;
