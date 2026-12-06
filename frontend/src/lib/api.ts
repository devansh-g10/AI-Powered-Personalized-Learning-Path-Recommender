import axios from "axios";

const getApiBaseUrl = (): string => {
  const envUrl =
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_BACKEND_URL ||
    import.meta.env.VITE_SERVER_URL ||
    "/api";

  const trimmed = envUrl.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
};

export const API_BASE_URL = getApiBaseUrl();

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
});

// ─── Request interceptor: attach Bearer token ─────────────────────────────────
api.interceptors.request.use((config) => {
  const session = localStorage.getItem("session");
  if (session) {
    try {
      const parsed = JSON.parse(session);
      if (parsed.access_token) {
        config.headers.Authorization = `Bearer ${parsed.access_token}`;
      }
    } catch {
      // ignore parse errors
    }
  }
  return config;
});

// ─── Response interceptor: handle 401 ─────────────────────────────────────────
let refreshPromise: Promise<string> | null = null;
async function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const saved = JSON.parse(localStorage.getItem("session") || "null");
      if (!saved?.refresh_token) throw new Error("Please sign in again");
      const { data } = await axios.post(API_BASE_URL + "/auth/refresh", { refreshToken: saved.refresh_token });
      // A response from a previous login must not restore a logged-out session.
      if (localStorage.getItem("session") !== JSON.stringify(saved)) throw new Error("Session changed");
      localStorage.setItem("session", JSON.stringify(data.session));
      return data.session.access_token;
    })().finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}
api.interceptors.response.use(res => res, async error => {
  const config = error.config;
  if (error.response?.status === 401 && config && !config._retried && !config.url?.startsWith("/auth/")) {
    config._retried = true;
    try {
      config.headers.Authorization = 'Bearer ' + await refreshAccessToken();
      return api(config);
    } catch {
      localStorage.removeItem("session");
      localStorage.removeItem("user");
      window.dispatchEvent(new Event("auth-expired"));
    }
  }
  return Promise.reject(error);
});

export const authApi = {
  register: (data: { fullName: string; email: string; password: string }) =>
    api.post("/auth/register", data),

  login: (data: { email: string; password: string }) =>
    api.post("/auth/login", data),

  getGoogleOAuthUrl: (redirectUri?: string) =>
    api.get("/auth/google", {
      params: redirectUri ? { redirect_to: redirectUri } : {},
    }),

  syncGoogleProfile: () => api.post("/auth/google/sync"),

  forgotPassword: (email: string) =>
    api.post("/auth/forgot-password", { email }),

  resetPassword: (data: { accessToken: string; newPassword: string }) =>
    api.post("/auth/reset-password", data),

  changePassword: (newPassword: string) =>
    api.post("/auth/change-password", { newPassword }),
};

// ─── Profile API ──────────────────────────────────────────────────────────────

export const profileApi = {
  getMe: () => api.get("/profile/me"),
  update: (data: { fullName?: string; bio?: string | null; avatarUrl?: string | null }) => api.patch("/profile/me", data),
};

// ─── Conversations API ────────────────────────────────────────────────────────

export const conversationsApi = {
  create: (title?: string) =>
    api.post("/ai/conversations", { title: title || "New Learning Path" }),

  list: () => api.get("/ai/conversations"),

  get: (conversationId: string) =>
    api.get(`/ai/conversations/${conversationId}`),

  delete: (conversationId: string) =>
    api.delete(`/ai/conversations/${conversationId}`),
};

// ─── Messages API ─────────────────────────────────────────────────────────────

export const messagesApi = {
  list: (conversationId: string) =>
    api.get(`/ai/conversations/${conversationId}/messages`),

  send: (conversationId: string, message: string) =>
    api.post(`/ai/conversations/${conversationId}/messages`, { message }),

  sendStream: async (
    conversationId: string,
    message: string,
    onChunk: (accumulated: string, delta: string) => void,
    signal?: AbortSignal
  ) => {
    const session = localStorage.getItem("session");
    let token = "";
    if (session) {
      try {
        token = JSON.parse(session).access_token || "";
      } catch {
        // ignore
      }
    }

    const sendRequest = (accessToken: string) => fetch(
      `${API_BASE_URL}/ai/conversations/${conversationId}/messages`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ message }),
        signal,
      }
    );

    let response = await sendRequest(token);
    if (response.status === 401) response = await sendRequest(await refreshAccessToken());
    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.message || `Request failed with status ${response.status}`);
    }

    if (!response.body) {
      throw new Error("Response body not readable");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let accumulated = "", messageId = "", buffer = "";
    let complete = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = done ? "" : lines.pop() || "";
        for (const line of lines) {
          if (!line.trim().startsWith("data:")) continue;
          const parsed = JSON.parse(line.trim().slice(5).trim());
          if (parsed.type === "error") throw new Error(parsed.message || "AI request failed");
          if (parsed.type === "metadata") messageId = parsed.messageId || "";
          if (parsed.type === "chunk" && parsed.content) {
            accumulated += parsed.content;
            onChunk(accumulated, parsed.content);
          }
          if (parsed.type === "done") complete = true;
        }
        if (done) break;
      }
      if (!complete) throw new Error("Response interrupted. Please retry.");
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }

    return { message: accumulated, messageId };
  },
};

// ─── Learning Context API ─────────────────────────────────────────────────────

export interface LearningContextData {
  learningGoal: string;
  motivation?: string;
  currentLevel: string;
  existingSkills?: string[];
  currentlyLearning?: string;
  nextToLearn?: string;
  depthPreference?: string;
  weeklyHours?: number;
  targetOutcome?: string;
  preferences?: string;
}

export const contextApi = {
  save: (conversationId: string, data: LearningContextData) =>
    api.post(`/ai/conversations/${conversationId}/context`, data),

  get: (conversationId: string) =>
    api.get(`/ai/conversations/${conversationId}/context`),
};

// ─── Roadmap API ──────────────────────────────────────────────────────────────

export const roadmapApi = {
  saveProgress: (id: string, completedTopicIds: string[]) => api.put(`/ai/conversations/${id}/progress`, { completedTopicIds }),
  generate: (conversationId: string, modificationRequest?: string) =>
    api.post(`/ai/conversations/${conversationId}/roadmap`, {
      ...(modificationRequest ? { modificationRequest } : {}),
    }),

  get: (conversationId: string) =>
    api.get(`/ai/conversations/${conversationId}/roadmap`),
};

// ─── Topic Questions API ──────────────────────────────────────────────────────

export const topicApi = {
  askQuestion: (conversationId: string, topicId: string, question: string) =>
    api.post(
      `/ai/conversations/${conversationId}/topics/${topicId}/questions`,
      { question }
    ),
};

export default api;
