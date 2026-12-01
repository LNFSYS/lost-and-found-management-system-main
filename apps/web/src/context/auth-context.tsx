import { createContext, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { createPortal } from "react-dom";
import { ShieldAlert, X } from "lucide-react";
import { AccessibleDialog } from "../components/accessible-dialog";
import { api, ApiError, refreshSession, type CurrentUser } from "../services/api";

interface AuthContextValue {
  user: CurrentUser | null;
  ready: boolean;
  sessionError: string | null;
  retryAt: number;
  retrySession(): void;
  login(email: string, password: string): Promise<CurrentUser>;
  logout(): Promise<void>;
  refreshUser(): Promise<void>;
  updateProfile(input: { fullName?: string; studentCode?: string | null; phoneNumber?: string | null }): Promise<void>;
  updateAvatar(file: File): Promise<void>;
}
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [ready, setReady] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [retryAt, setRetryAt] = useState(0);
  const [retryIndex, setRetryIndex] = useState(0);
  const [bannedNotice, setBannedNotice] = useState<string | null>(null);
  const sequence = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const current = ++sequence.current;
    let attempts = 0;
    async function restore() {
      attempts++;
      try {
        const session = await refreshSession();
        if (sequence.current !== current) return;
        setUser(session?.user ?? null);
        setSessionError(null);
        setRetryAt(0);
        setReady(true);
      } catch (reason) {
        if (sequence.current !== current) return;
        const deadline = reason instanceof ApiError ? Math.max(Date.now() + 100, reason.retryAt) : Date.now() + 2000;
        setSessionError(reason instanceof Error ? reason.message : "Chưa thể khôi phục phiên đăng nhập.");
        setRetryAt(deadline);
        if (attempts < 3) retryTimer.current = setTimeout(() => { if (sequence.current === current) void restore(); }, deadline - Date.now());
      }
    }
    void restore();
    const ended = () => { sequence.current++; if (retryTimer.current) clearTimeout(retryTimer.current); setUser(null); setSessionError(null); setReady(true); };
    const banned = (event: Event) => {
      sequence.current++;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      setUser(null);
      setSessionError(null);
      setReady(true);
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      setBannedNotice(detail?.message || "Tài khoản của bạn đã bị khóa do đăng nội dung hoặc hình ảnh vi phạm nghiêm trọng quy định.");
    };
    window.addEventListener("lnfs:session-ended", ended);
    window.addEventListener("lnfs:account-banned", banned);
    return () => {
      sequence.current++;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      window.removeEventListener("lnfs:session-ended", ended);
      window.removeEventListener("lnfs:account-banned", banned);
    };
  }, [retryIndex]);
  const value = useMemo<AuthContextValue>(() => ({
    user, ready, sessionError, retryAt,
    retrySession() { setReady(false); setSessionError(null); setRetryIndex(previous => previous + 1); },
    async login(email, password) {
      const current = ++sequence.current;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      setUser(null);
      setSessionError(null);
      setReady(true);
      const authenticatedUser = await api.login(email, password);
      if (sequence.current !== current) return authenticatedUser;
      setUser(authenticatedUser);
      setSessionError(null);
      setReady(true);
      return authenticatedUser;
    },
    async logout() {
      const current = ++sequence.current;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      try {
        await api.clearLostIllustrationDraft().catch(() => undefined);
      } catch {}
      setUser(null);
      setSessionError(null);
      setReady(true);
      try {
        await api.logout();
      } finally {
        if (sequence.current === current) setUser(null);
      }
    },
    async refreshUser() {
      const current = ++sequence.current;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      const refreshed = await api.me();
      if (sequence.current !== current) return;
      setUser(refreshed); setSessionError(null); setReady(true);
    },
    async updateProfile(input) { setUser(await api.updateProfile(input)); },
    async updateAvatar(file) { setUser(await api.uploadProfileAvatar(file)); }
  }), [user, ready, sessionError, retryAt]);
  return <AuthContext.Provider value={value}>
    {children}
    {bannedNotice && typeof document !== "undefined" && createPortal(
      <div className="custody-modal-overlay" onClick={() => setBannedNotice(null)}>
        <AccessibleDialog
          className="custody-modal sensitive-doc-dialog"
          aria-labelledby="account-banned-title"
          aria-describedby="account-banned-desc"
          onDismiss={() => setBannedNotice(null)}
          onClick={(e) => e.stopPropagation()}
        >
          <header className="custody-modal__header">
            <span className="modal-badge" style={{ backgroundColor: "#fee2e2", color: "#b91c1c" }}>
              <ShieldAlert size={24} />
            </span>
            <div style={{ flex: 1 }}>
              <h2 id="account-banned-title" style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700, color: "#991b1b" }}>
                Tài khoản đã bị khóa
              </h2>
            </div>
            <button type="button" className="close-btn" aria-label="Đóng thông báo" onClick={() => setBannedNotice(null)}>
              <X size={20} />
            </button>
          </header>
          <div id="account-banned-desc" style={{ padding: "0.75rem 0 1rem", lineHeight: 1.6, color: "#334155", fontSize: "0.95rem" }}>
            <p style={{ margin: 0 }}>{bannedNotice}</p>
          </div>
          <footer className="custody-modal-actions" style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="button" className="primary-button" onClick={() => setBannedNotice(null)}>
              Đã hiểu
            </button>
          </footer>
        </AccessibleDialog>
      </div>,
      document.body
    )}
  </AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
