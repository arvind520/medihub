import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import User from "../models/User.js";
import { createSessionToken } from "../middleware/auth.js";

const router = Router();
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

const normalizePhone = (value) =>
  typeof value === "string" ? value.replace(/[\s()-]/g, "") : "";

const serializeUser = (user) => ({
  accountId: user.accountId,
  email: user.email,
  firstName: user.firstName,
  lastName: user.lastName,
  phone: user.phone,
  role: user.role,
  onboardingComplete: user.onboardingComplete,
  isApproved: user.isApproved,
  kycStatus: user.kycStatus,
});

const createSession = (user, isNewUser) => ({
  success: true,
  token: createSessionToken(user.accountId),
  isNewUser,
  user: serializeUser(user),
});

router.post("/signup", async (req, res, next) => {
  try {
    const email = typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const firstName = typeof req.body.firstName === "string" ? req.body.firstName.trim() : "";
    const lastName = typeof req.body.lastName === "string" ? req.body.lastName.trim() : "";
    const phone = normalizePhone(req.body.phone);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    if (
      password.length < MIN_PASSWORD_LENGTH ||
      Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
    ) {
      return res.status(400).json({
        error: "Password must be at least 8 characters and no more than 72 UTF-8 bytes.",
      });
    }
    if (!firstName || firstName.length > 80 || lastName.length > 80) {
      return res.status(400).json({ error: "Enter a first name (up to 80 characters)." });
    }
    if (!/^\+?[1-9]\d{7,14}$/.test(phone)) {
      return res.status(400).json({
        error: "Enter a valid phone number with country code, such as +919876543210.",
      });
    }
    if (await User.exists({ email })) {
      return res.status(409).json({
        error: "An account already uses this email address. Sign in instead.",
      });
    }

    const user = await User.create({
      accountId: crypto.randomUUID(),
      email,
      passwordHash: await bcrypt.hash(password, 12),
      firstName,
      lastName,
      phone,
      onboardingComplete: false,
    });

    res.status(201).json(createSession(user, true));
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        error: "An account already uses this email address. Sign in instead.",
      });
    }
    next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const email = typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";
    if (!email || !password) {
      return res.status(400).json({ error: "Enter your email address and password." });
    }
    if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
      return res.status(400).json({ error: "Password cannot exceed 72 UTF-8 bytes." });
    }

    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    res.json(createSession(user, false));
  } catch (error) {
    next(error);
  }
});

export default router;
