import prisma from "../configs/prisma.js";
import { z } from "zod";
import { getConversationById } from "../services/conversation.service.js";
import { invalidateConversationCache } from "../services/cache.service.js";
import { validate, contextSchema, titleSchema, messageSchema, questionSchema, roadmapSchema } from "../middleware/validate.middleware.js";
import { Router } from "express";
import authMiddleware from "../middleware/auth.middleware.js";
import {
  createConversationHandler,
  getConversationsHandler,
  getConversationHandler,
  deleteConversationHandler,
  getMessagesHandler,
  sendMessageHandler,
  saveLearningContextHandler,
  getLearningContextHandler,
  generateRoadmapHandler,
  getRoadmapHandler,
  askTopicQuestionHandler,
} from "./ai.controller.js";

const router = Router();

// All AI routes require authentication
router.use(authMiddleware);

// ─── Conversation management ──────────────────────────────────────────────────
router.post("/conversations", validate(titleSchema), createConversationHandler);
router.get("/conversations", getConversationsHandler);
router.get("/conversations/:conversationId", getConversationHandler);
router.delete("/conversations/:conversationId", deleteConversationHandler);

// ─── Messages ─────────────────────────────────────────────────────────────────
router.get("/conversations/:conversationId/messages", getMessagesHandler);
router.post("/conversations/:conversationId/messages", validate(messageSchema), sendMessageHandler);

// ─── Learning context (questionnaire) ─────────────────────────────────────────
router.post("/conversations/:conversationId/context", validate(contextSchema), saveLearningContextHandler);
router.get("/conversations/:conversationId/context", getLearningContextHandler);

// ─── Roadmap generation & retrieval ──────────────────────────────────────────
router.post("/conversations/:conversationId/roadmap", validate(roadmapSchema), generateRoadmapHandler);
router.get("/conversations/:conversationId/roadmap", getRoadmapHandler);

// ─── Topic cross-questioning ──────────────────────────────────────────────────
router.post(
  "/conversations/:conversationId/topics/:topicId/questions",
  validate(questionSchema),
  askTopicQuestionHandler
);

router.put("/conversations/:conversationId/progress", validate(z.object({ completedTopicIds: z.array(z.string().min(1).max(200)).max(2000) })), async (req, res) => {
  try {
    const conversation = await getConversationById(req.params.conversationId, req.user.id);
    if (!conversation.learningContext || !conversation.roadmap) return res.status(400).json({ message: "Generate a roadmap before saving progress" });
    const validIds = new Set(conversation.roadmap.phases.flatMap(phase => phase.topics.map(topic => topic.topicId)));
    if (req.body.completedTopicIds.some(id => !validIds.has(id))) return res.status(400).json({ message: "Unknown roadmap topic" });
    const completedTopicIds = [...new Set(req.body.completedTopicIds)];
    const previous = conversation.learningContext.additionalContext;
    await prisma.learningContext.update({ where: { conversationId: conversation.id }, data: { additionalContext: { ...(previous && typeof previous === "object" && !Array.isArray(previous) ? previous : {}), completedTopicIds } } });
    await invalidateConversationCache(conversation.id);
    return res.json({ completedTopicIds });
  } catch (error) {
    return res.status(error.message === "Forbidden" ? 403 : error.message === "Conversation not found" ? 404 : 500).json({ message: "Unable to save progress" });
  }
});
export default router;
