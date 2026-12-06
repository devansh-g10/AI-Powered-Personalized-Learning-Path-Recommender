import { z } from "zod";
export const validate = schema => (req, res, next) => {
  const result = schema.safeParse(req.body || {});
  if (!result.success) return res.status(400).json({ message: "Invalid request", errors: result.error.issues.map(issue => ({ field: issue.path.join("."), message: issue.message })) });
  req.body = result.data;
  next();
};
const text = z.string().trim().min(1).max(20000);
export const contextSchema = z.object({
  learningGoal: text, currentLevel: z.enum(["beginner", "intermediate", "advanced"]),
  motivation: z.string().max(5000).optional(), existingSkills: z.array(z.string().max(100)).max(100).optional(),
  currentlyLearning: z.string().max(5000).optional(), nextToLearn: z.string().max(5000).optional(),
  depthPreference: z.enum(["surface", "balanced", "deep"]).optional(),
  weeklyHours: z.number().int().min(1).max(168).optional(), targetOutcome: z.string().max(5000).optional(), preferences: z.string().max(5000).optional(),
});
export const titleSchema = z.object({ title: z.string().trim().min(1).max(200).optional() });
export const messageSchema = z.object({ message: text, stream: z.boolean().optional() });
export const questionSchema = z.object({ question: text });
export const roadmapSchema = z.object({ modificationRequest: text.optional() });
export const registerSchema = z.object({ fullName: z.string().trim().min(1).max(100), email: z.email(), password: z.string().min(8).max(128) });
export const loginSchema = registerSchema.pick({ email: true, password: true });
export const emailSchema = registerSchema.pick({ email: true });
export const passwordSchema = z.object({ newPassword: z.string().min(8).max(128) });
export const resetSchema = passwordSchema.extend({ accessToken: z.string().min(1).max(10000) });
