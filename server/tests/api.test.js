import test, { after } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "production";
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = "test-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.REDIS_URL = "";
process.env.PERSISTENCE_MODE = "direct";
process.env.MISTRAL_API_KEY = "";

const { default: app } = await import("../app.js");
const { default: prisma } = await import("../configs/prisma.js");
const { supabase } = await import("../configs/supabase.config.js");
const { enqueuePersistenceJob } = await import("../services/queue.service.js");
const { getLLM } = await import("../ai/llm.js");
const server = app.listen(0, "127.0.0.1");
await new Promise(resolve => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
after(async () => { await new Promise(resolve => server.close(resolve)); await prisma.$disconnect(); });
supabase.auth.getUser = async () => ({ data: { user: { id: "owner" } }, error: null });
const request = (path, options = {}) => fetch(base + path, options);
const json = (body, token = "valid.test.token") => ({ method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });

test("health and unknown endpoints", async () => {
  assert.equal((await request("/")).status, 200);
  assert.equal((await request("/api/missing")).status, 404);
});

test("every private route rejects missing and fabricated tokens", async () => {
  const routes = [["PUT", "/api/ai/conversations/x/progress"], ["GET", "/api/profile/me"], ["PATCH", "/api/profile/me"], ["POST", "/api/auth/google/sync"], ["POST", "/api/auth/change-password"], ["GET", "/api/ai/conversations"], ["POST", "/api/ai/conversations"], ["GET", "/api/ai/conversations/x"], ["DELETE", "/api/ai/conversations/x"], ["GET", "/api/ai/conversations/x/messages"], ["POST", "/api/ai/conversations/x/messages"], ["GET", "/api/ai/conversations/x/context"], ["POST", "/api/ai/conversations/x/context"], ["GET", "/api/ai/conversations/x/roadmap"], ["POST", "/api/ai/conversations/x/roadmap"], ["POST", "/api/ai/conversations/x/topics/t/questions"]];
  for (const [method, path] of routes) for (const token of [null, "demo-jwt-token", "token-forged", ""]) {
    const response = await request(path, { method, headers: token === null ? {} : { Authorization: `Bearer ${token}` } });
    assert.equal(response.status, 401, `${method} ${path}: ${token}`);
  }
});

test("production CORS accepts exact frontend and rejects suffix attacks", async () => {
  const origin = "https://ai-powered-personalized-learning-pa-lilac.vercel.app";
  for (const candidate of [origin, origin + ".evil.example", "https://evil.example", "http://localhost:5173"]) {
    const r = await request("/", { headers: { Origin: candidate } });
    assert.equal(r.headers.get("access-control-allow-origin"), candidate === origin ? origin : null);
  }
});

test("malformed JSON and invalid auth bodies return 400", async () => {
  assert.equal((await request("/api/auth/login", { ...json({}), body: "{" })).status, 400);
  for (const [path, body] of [["register", { fullName: [], email: "x", password: {} }], ["login", { email: "x", password: 7 }], ["forgot-password", { email: [] }], ["reset-password", { accessToken: 1, newPassword: {} }], ["refresh", {}]]) {
    assert.equal((await request(`/api/auth/${path}`, json(body))).status, 400, path);
  }
});

test("invalid AI input is rejected before reaching persistence or AI", async () => {
  for (const [path, body] of [["", { title: {} }], ["/x/messages", { message: 123 }], ["/x/context", { learningGoal: "Test", currentLevel: "beginner", weeklyHours: -1 }], ["/x/roadmap", { modificationRequest: [] }], ["/x/topics/t/questions", { question: {} }]]) {
    assert.equal((await request(`/api/ai/conversations${path}`, json(body))).status, 400, path);
  }
});

test("cached resource routes check ownership and sending cannot create a replacement", async () => {
  prisma.conversation.findUnique = async () => ({ id: "private", userId: "another-user" });
  let creates = 0;
  prisma.conversation.create = async () => { creates++; throw new Error("Unexpected create"); };
  for (const suffix of ["", "/messages", "/context", "/roadmap"]) {
    assert.equal((await request(`/api/ai/conversations/private${suffix}`, { headers: { Authorization: "Bearer valid.test.token" } })).status, 403);
  }
  assert.equal((await request("/api/ai/conversations/private/messages", json({ message: "Hello" }))).status, 403);
  assert.equal(creates, 0);
});

test("message persistence works without Redis and propagates database failure", async () => {
  let saved;
  prisma.conversationMessage.createMany = async args => { saved = args; return { count: 2 }; };
  prisma.conversation.update = async () => ({});
  const data = { conversationId: "conversation", humanMessage: { id: "h", content: "hello" }, aiMessage: { id: "a", content: "answer" } };
  await enqueuePersistenceJob(data);
  assert.deepEqual(saved.data.map(m => m.role), ["HUMAN", "AI"]);
  assert.equal(saved.skipDuplicates, true);
  prisma.conversationMessage.createMany = async () => { throw new Error("database offline"); };
  await assert.rejects(enqueuePersistenceJob(data), /database offline/);
});

test("missing AI key produces a configuration error, not fabricated content", () => {
  assert.throws(() => getLLM(), /MISTRAL_API_KEY/);
});

test("progress only accepts topics belonging to the owned roadmap", async () => {
  prisma.conversation.findUnique = async () => ({ id: "owned", userId: "owner", learningContext: { additionalContext: { preserved: true } }, roadmap: { phases: [{ topics: [{ topicId: "topic-1" }] }] } });
  let saved;
  prisma.learningContext.update = async args => { saved = args; return {}; };
  let r = await request("/api/ai/conversations/owned/progress", { ...json({ completedTopicIds: ["other-topic"] }), method: "PUT" });
  assert.equal(r.status, 400);
  r = await request("/api/ai/conversations/owned/progress", { ...json({ completedTopicIds: ["topic-1", "topic-1"] }), method: "PUT" });
  assert.equal(r.status, 200);
  assert.deepEqual(saved.data.additionalContext, { preserved: true, completedTopicIds: ["topic-1"] });
});
