import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react";
import { authApi, profileApi } from "@/lib/api";
export interface User { id: string; email: string; fullName: string; avatarUrl?: string | null; bio?: string | null; isGoogleUser?: boolean }
export interface Session { access_token: string; refresh_token: string }
interface AuthContextType {
  user: User | null; session: Session | null; isAuthenticated: boolean; isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<{ requiresEmailConfirmation?: boolean; user?: User }>;
  loginWithGoogle: () => Promise<void>;
  handleGoogleCallback: (accessToken: string, refreshToken: string) => Promise<void>;
  logout: () => void;
  updateUserProfile: (updates: Partial<User>) => Promise<void>;
  fetchProfile: () => Promise<void>;
}
function stored<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) || "null") as T | null; } catch { return null; }
}
function clearLearningCache() {
  for (const key of Object.keys(localStorage)) {
    if (/^(messages_|roadmap_|context_|completed_topics_|pathai_|local_conversations$|app_notifications$)/.test(key)) localStorage.removeItem(key);
  }
}
const AuthContext = createContext<AuthContextType | undefined>(undefined);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(() => stored<Session>("session"));
  const [isLoading, setIsLoading] = useState(() => !!stored<Session>("session"));
  const clearSession = useCallback(() => {
    localStorage.removeItem("session"); localStorage.removeItem("user");
    clearLearningCache(); setSession(null); setUser(null);
  }, []);
  const saveSession = (sess: Session, usr: User) => {
    if (stored<User>("user")?.id !== usr.id) clearLearningCache();
    localStorage.setItem("session", JSON.stringify(sess)); localStorage.setItem("user", JSON.stringify(usr));
    setSession(sess); setUser(usr);
  };
  const fetchProfile = useCallback(async () => {
    const { data } = await profileApi.getMe();
    if (!localStorage.getItem("session")) return;
    const profile = data.profile;
    const loaded: User = { id: profile.id, email: profile.email, fullName: profile.profile.fullName, avatarUrl: profile.profile.avatarUrl, bio: profile.profile.bio, isGoogleUser: profile.isGoogleUser };
    if (stored<User>("user")?.id !== loaded.id) clearLearningCache();
    setUser(loaded); setSession(stored<Session>("session"));
    localStorage.setItem("user", JSON.stringify(loaded));
  }, []);
  useEffect(() => {
    window.addEventListener("auth-expired", clearSession);
    if (stored<Session>("session")) {
      // fetchProfile updates state only after the profile request resolves.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchProfile().catch(() => { setUser(null); }).finally(() => setIsLoading(false));
    }
    return () => window.removeEventListener("auth-expired", clearSession);
  }, [fetchProfile, clearSession]);
  const login = async (email: string, password: string) => {
    const { data } = await authApi.login({ email, password }); saveSession(data.session, data.user);
  };
  const register = async (fullName: string, email: string, password: string) => {
    const { data } = await authApi.register({ fullName, email, password });
    if (data.session) saveSession(data.session, data.user);
    return { requiresEmailConfirmation: !!data.requiresEmailConfirmation, user: data.user };
  };
  const loginWithGoogle = async () => {
    const { data } = await authApi.getGoogleOAuthUrl(window.location.origin + "/auth/callback");
    if (!data?.url) throw new Error("Unable to start Google login");
    window.location.assign(data.url);
  };
  const handleGoogleCallback = async (accessToken: string, refreshToken: string) => {
    const sess = { access_token: accessToken, refresh_token: refreshToken };
    localStorage.setItem("session", JSON.stringify(sess));
    try {
      const { data } = await authApi.syncGoogleProfile();
      if (!data?.user?.id) throw new Error("Unable to verify your account");
      saveSession(sess, data.user);
    } catch (error) { clearSession(); throw error; }
  };
  const updateUserProfile = async (updates: Partial<User>) => {
    if (!user) throw new Error("Please sign in");
    const { data } = await profileApi.update({ fullName: updates.fullName ?? user.fullName, bio: updates.bio ?? user.bio, avatarUrl: updates.avatarUrl ?? user.avatarUrl });
    const updated = { ...user, fullName: data.profile.fullName, bio: data.profile.bio, avatarUrl: data.profile.avatarUrl };
    setUser(updated); localStorage.setItem("user", JSON.stringify(updated));
  };
  return <AuthContext.Provider value={{ user, session, isAuthenticated: !!user && !!session, isLoading, login, register, loginWithGoogle, handleGoogleCallback, logout: clearSession, updateUserProfile, fetchProfile }}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
