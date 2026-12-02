import { CalendarDays, Files, FileUser, Home, LayoutDashboard, LogOut, Menu, X, MessageCircle, ShieldCheck, UserRound } from "lucide-react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/auth-context";
import { useNetworkStatus } from "../hooks/use-network-status";
import { NotificationCenter } from "./notification-center";

export function AppLayout() {
  const { user, logout, ready } = useAuth();
  const { online } = useNetworkStatus();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menuOpen]);
  const navigation=useRef<HTMLElement>(null);
  useEffect(()=>{
    const nav=navigation.current;const active=nav?.querySelector<HTMLElement>(".active");
    if(!nav||!active)return;
    const bounds=nav.getBoundingClientRect();const item=active.getBoundingClientRect();
    if(item.right>bounds.right)nav.scrollLeft+=item.right-bounds.right;
    else if(item.left<bounds.left)nav.scrollLeft-=bounds.left-item.left;
  },[location.pathname]);
  const isAdmin = user?.roles.includes("ADMIN");
  const hasAdminWorkspace = user?.roles.some(role => role === "STAFF" || role === "ADMIN");
  const viewingOwnMatch = /^\/posts\/[^/]+\/matches$/.test(location.pathname);
  const viewingChat = /^\/claims(?:\/[^/]+)?\/?$/.test(location.pathname);
  if (!ready) return <main className="center-state" role="status">Đang kiểm tra phiên đăng nhập…</main>;
  if (hasAdminWorkspace) {
    const postDetail = /^\/posts\/([^/]+)\/?$/.exec(location.pathname);
    return <Navigate replace to={postDetail ? `/admin?tab=posts&postId=${encodeURIComponent(postDetail[1])}` : isAdmin ? "/admin" : "/admin/staff"} />;
  }
  return <div className={`app-shell${viewingChat ? " app-shell--chat" : ""}`}>
    <header className={`topbar${menuOpen ? " topbar--menu-open" : ""}`}>
      <Link className="brand" to="/home"><span className="brand-mark"><i>F</i><i>P</i><i>T</i></span><span>Lost &amp; Found<small>FPTU Đà Nẵng</small></span></Link>
      <nav ref={navigation} aria-label="Điều hướng chính">
        <NavLink to="/home"><Home size={18} /> Trang chủ</NavLink>
        <NavLink to="/posts" end><Files size={18} /> Bài đăng</NavLink>
        <NavLink to="/my-posts" className={({ isActive }: { isActive: boolean }) => isActive || viewingOwnMatch ? "active" : undefined}><FileUser size={18} /> Bài của tôi</NavLink>
        <NavLink to="/profile"><UserRound size={18} /> Hồ sơ</NavLink>
        {hasAdminWorkspace && <NavLink to={isAdmin ? "/admin" : "/admin/staff"} title="Chuyển sang quản trị"><LayoutDashboard size={18} /> Quản trị</NavLink>}
        <NavLink to="/claims"><MessageCircle size={18} /> Trao đổi riêng</NavLink>
        <NavLink to="/appointments"><CalendarDays size={18} /> Lịch hẹn</NavLink>
        <button className="mobile-session-action icon-text-button" onClick={() => { setMenuOpen(false); void logout().catch(() => undefined); }}><LogOut size={18} /> Đăng xuất</button>
      </nav>
      <div className="topbar-actions">
        <button className="mobile-menu-toggle" type="button" aria-label={menuOpen ? "Đóng menu" : "Mở menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}>{menuOpen ? <X size={22} /> : <Menu size={22} />}</button>
        {user ? (
          <>
            <NotificationCenter />
            <button className="icon-text-button" onClick={() => { void logout().catch(() => undefined); }}>
              <LogOut size={18} /> Đăng xuất
            </button>
          </>
        ) : (
          <Link className="icon-text-button" to="/login">
            <UserRound size={18} /> Đăng nhập
          </Link>
        )}
      </div>
    </header>
    {!online && <div className="offline-banner" role="status">Bạn đang offline. Ứng dụng chỉ hiển thị giao diện hoặc dữ liệu đã lưu tạm; thao tác gửi mới cần kết nối mạng.</div>}
    <main className="workspace"><Outlet /></main>
    {!viewingChat && (
      <footer className="app-footer">
        <div className="app-footer__content">
          <div className="app-footer__brand">
            <span className="brand-mark"><i>F</i><i>P</i><i>T</i></span>
            <div>
              <strong>FPTU Lost &amp; Found</strong>
              <small>Hệ thống Hỗ trợ Đồ Thất Lạc · ĐH FPT Đà Nẵng</small>
            </div>
          </div>
          <nav className="app-footer__links" aria-label="Liên kết chân trang">
            <Link to="/privacy-policy" className="app-footer__link">
              <ShieldCheck size={16} /> Chính sách quyền riêng tư
            </Link>
            <Link to="/posts" className="app-footer__link">Tất cả bài đăng</Link>
            <Link to="/reports" className="app-footer__link">Báo cáo &amp; Phản ánh</Link>
          </nav>
          <div className="app-footer__legal">
            <span>© 2026 Phòng Dịch vụ Sinh viên (DVSV) FPTU Đà Nẵng</span>
            <span>Căn cứ Điều 230 BLDS 2015 &amp; Nghị định 13/2023/NĐ-CP (PDPD)</span>
          </div>
        </div>
      </footer>
    )}
  </div>;
}
