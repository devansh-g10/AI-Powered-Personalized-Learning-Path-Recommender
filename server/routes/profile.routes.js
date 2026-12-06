import prisma from "../configs/prisma.js";
import { Router } from "express";
import { getMyProfile } from "../controllers/profile.controller.js";
import authMiddleware from "../middleware/auth.middleware.js";

const router = Router();

// All profile routes require authentication
router.get("/me", authMiddleware, getMyProfile);

router.patch("/me", authMiddleware, async (req, res) => {
  const { fullName, bio, avatarUrl } = req.body || {};
  if (typeof fullName !== "string" || !fullName.trim() || fullName.length > 100 ||
      (bio != null && (typeof bio !== "string" || bio.length > 2000)) ||
      (avatarUrl != null && (typeof avatarUrl !== "string" || avatarUrl.length > 800000 || (avatarUrl && !/^https:\/\/|^data:image\/(png|jpeg|webp);base64,/.test(avatarUrl))))) {
    return res.status(400).json({ message: "Invalid profile details or image" });
  }
  try {
    const profile = await prisma.profile.upsert({
      where: { userId: req.user.id },
      create: { userId: req.user.id, fullName: fullName.trim(), bio: bio || null, avatarUrl: avatarUrl || null },
      update: { fullName: fullName.trim(), bio: bio || null, avatarUrl: avatarUrl || null },
    });
    return res.json({ profile });
  } catch { return res.status(500).json({ message: "Unable to save profile" }); }
});
export default router;
