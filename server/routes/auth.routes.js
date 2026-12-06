import { validate, registerSchema, loginSchema, emailSchema, passwordSchema, resetSchema } from "../middleware/validate.middleware.js";
import { refreshSession } from "../services/auth.service.js";
import { Router } from "express";
import {
  register,
  login,
  googleOAuth,
  googleSync,
  forgotPasswordHandler,
  resetPasswordHandler,
  changePasswordHandler,
} from "../controllers/auth.controller.js";
import authMiddleware from "../middleware/auth.middleware.js";

const router = Router();

router.post("/refresh", async (req, res) => {
  if (typeof req.body?.refreshToken !== "string" || !req.body.refreshToken) return res.status(400).json({ message: "Refresh token is required" });
  try { return res.json({ session: await refreshSession(req.body.refreshToken) }); }
  catch { return res.status(401).json({ message: "Session expired. Please sign in again." }); }
});

// Public routes
router.post("/register", validate(registerSchema), register);
router.post("/login", validate(loginSchema), login);
router.get("/google", googleOAuth);                          // returns Google OAuth URL
router.post("/forgot-password", validate(emailSchema), forgotPasswordHandler);
router.post("/reset-password", validate(resetSchema), resetPasswordHandler);       // uses Supabase token from email link

// Protected routes (require valid Supabase session token)
router.post("/google/sync", authMiddleware, googleSync);    // sync Google profile to DB after OAuth
router.post("/change-password", authMiddleware, validate(passwordSchema), changePasswordHandler);

export default router;
