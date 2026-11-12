/**
 * FILE: server/src/routes/user.routes.js
 * PURPOSE: Handles user-related API endpoints.
 */
import { Router } from "express";
import { getAuth } from "../middleware/auth.js";
import User from "../models/User.js";

const router = Router();

/**
 * GET /api/users/me
 * PROTECTED: Requires a valid MediHelp session token.
 * Purpose: Verifies that our backend can securely read the logged-in user.
 */
router.get("/me", async (req, res, next) => {
  try {
    const { userId: accountId } = getAuth(req);
    if (!accountId) return res.status(401).json({ error: "Unauthorized" });

    const user = await User.findOne({ accountId });
    if (!user) return res.status(404).json({ error: "User not found" });

    res.json({
      success: true,
      user: {
        role: user.role,
        accountId: user.accountId,
        onboardingComplete: user.onboardingComplete,
        firstName: user.firstName,
        email: user.email,
        phone: user.phone,
        avgRating: user.avgRating,
        totalReviews: user.totalReviews,
        isApproved: user.isApproved, // 👈 Add
        kycStatus: user.kycStatus, // 👈 Add
        kycRejectionReason: user.kycRejectionReason,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/users/role
 * PROTECTED: Sets the user's role to 'patient' or 'helper'.
 */
router.put("/role", async (req, res, next) => {
  try {
    // 1. Manually get the auth state
    const { userId } = getAuth(req);

    // 2. If no userId, the user is not logged in
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { role } = req.body;

    // Validate the role
    if (!["patient", "helper"].includes(role)) {
      return res.status(400).json({ error: "Invalid role" });
    }

    // 3. Update the user in MongoDB
    const updatedUser = await User.findOneAndUpdate(
      { accountId: userId },
      { role, onboardingComplete: true },
      { new: true },
    ).select("accountId email firstName lastName phone role onboardingComplete isApproved kycStatus");

    if (!updatedUser) {
      return res
        .status(404)
        .json({ error: "User not found." });
    }

    res.json({ success: true, user: updatedUser });
  } catch (err) {
    next(err); // Pass to our global error handler
  }
});

/**
 * POST /api/users/kyc
 * PROTECTED: Helper submits their KYC document.
 */
router.post("/kyc", async (req, res, next) => {
  try {
    const { userId: accountId } = getAuth(req);
    const { kycDocument } = req.body;

    if (!accountId) return res.status(401).json({ error: "Unauthorized" });
    if (!kycDocument)
      return res.status(400).json({ error: "Document required" });

    const existingUser = await User.findOne({ accountId }).select("role isApproved");
    if (!existingUser || existingUser.role !== "helper") {
      return res.status(403).json({ error: "Only helpers can submit KYC documents." });
    }
    if (existingUser.isApproved) {
      return res.status(409).json({ error: "This helper account is already approved." });
    }

    const user = await User.findOneAndUpdate(
      { accountId },
      {
        kycDocument,
        kycStatus: "pending",
      },
      { new: true },
    );

    res.json({ success: true, user });
  } catch (err) {
    next(err);
  }
});

export default router;
