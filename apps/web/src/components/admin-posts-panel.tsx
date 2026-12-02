import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AdminPostDetail } from "./admin-post-detail";
import { api, type PostSummary } from "../services/api";
import "./admin-posts-panel.css";

function ItemThumbnail({ post }: { post: PostSummary }) {
  const media = post.media?.find(item => item.mediaKind === "ITEM" && !item.isAiGenerated) ?? post.media?.[0];
  const [source, setSource] = useState("");
  useEffect(() => {
    let active = true;
    let url = "";
    setSource("");
    if (media) void api.getPostMedia(media.url).then(blob => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setSource(url);
    }).catch(() => undefined);
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [media?.url]);
  return <div className="admin-post-thumbnail">{source ? <img src={source} alt={`Ảnh ${post.title}`} onError={() => setSource("")} /> : <span>{media ? "Ảnh chưa tải" : "Chưa có ảnh"}</span>}</div>;
}

const statuses: Record<PostSummary["status"], string> = { OPEN: "Đang mở", MATCHED: "Có gợi ý", RESOLVED: "Đã giải quyết", CLOSED: "Đã đóng", EXPIRED: "Hết hạn", HIDDEN: "Đã ẩn" };

export function AdminPostsPanel() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("postId");
  function selectPost(id?: string) { setParams(previous => { const next = new URLSearchParams(previous); if (id) next.set("postId", id); else next.delete("postId"); return next; }); }
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({ q: "", status: "OPEN" as PostSummary["status"], page: 1 });
  const [items, setItems] = useState<PostSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [action, setAction] = useState<{ post: PostSummary; type: "HIDE_POST" | "DELETE_POST" } | null>(null);
  const [reason, setReason] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = query.trim();
      setFilters(previous => previous.q === q ? previous : { ...previous, q, page: 1 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(""); setItems([]);
    api.listManagedPosts({ ...filters, pageSize: 20 }).then(result => {
      if (!cancelled) { setItems(result.items); setTotal(result.total); }
    }).catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : "Không tải được bài viết"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [filters, refresh]);

  async function moderate() {
    if (!action || busy) return;
    setBusy(true); setError("");
    try {
      await api.moderateAdminPost(action.post.id, { actionType: action.type, reason: reason.trim() });
      setAction(null); setReason(""); setRefresh(n => n + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể xử lý bài viết"); }
    finally { setBusy(false); }
  }

  if (selectedId) return <AdminPostDetail id={selectedId} onBack={() => selectPost()} />;
  return <section className="admin-panel admin-posts-panel">
    <h2>Quản lý bài viết</h2>
    <p>Staff và Admin có thể xem, ẩn hoặc xóa bài viết. Mỗi thao tác đều được ghi nhật ký kèm lý do.</p>
    <form className="admin-form-pair" onSubmit={e => { e.preventDefault(); setFilters(f => f.q === query.trim() ? f : ({ ...f, q: query.trim(), page: 1 })); }}>
      <label className="input-field"><span>Tìm bài viết</span><input value={query} onChange={e => setQuery(e.target.value)} maxLength={120} placeholder="Tên hoặc mô tả vật phẩm" /></label>
      <label className="input-field"><span>Trạng thái</span><select value={filters.status} onChange={e => setFilters(f => ({ ...f, status: e.target.value as PostSummary["status"], page: 1 }))}>{Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </form>
    {error && <p role="alert" className="field-error">{error}</p>}
    {action && <form className="admin-form" onSubmit={e => { e.preventDefault(); void moderate(); }}>
      <strong>{action.type === "HIDE_POST" ? "Ẩn" : "Xóa"} bài “{action.post.title}”?</strong>
      <label className="input-field"><span>Lý do xử lý</span><textarea value={reason} onChange={e => setReason(e.target.value)} minLength={3} maxLength={255} required disabled={busy} /></label>
      <div className="admin-form-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => setAction(null)}>Hủy</button><button className="primary-button" disabled={busy || reason.trim().length < 3}>{busy ? "Đang xử lý…" : "Xác nhận"}</button></div>
    </form>}
    {loading ? <p role="status">Đang tải bài viết…</p> : <>
      <div className="admin-user-table-wrap"><table className="admin-user-table"><thead><tr><th>Bài viết</th><th>Người đăng</th><th>Loại / trạng thái</th><th>Thao tác</th></tr></thead><tbody>
        {items.map(post => <tr key={post.id}><td><div className="admin-post-item"><ItemThumbnail post={post} /><div><button className="admin-post-detail-link" onClick={() => selectPost(post.id)}>{post.title}</button><small style={{ display: "block" }}>{post.category?.name}</small></div></div></td><td>{post.owner.fullName}</td><td>{post.type === "LOST" ? "Báo mất" : "Nhặt được"} · {statuses[post.status]}</td><td>
          {post.status !== "HIDDEN" && <button className="secondary-button" disabled={busy} onClick={() => { setAction({ post, type: "HIDE_POST" }); setReason(""); }}>Ẩn</button>}
          <button className="secondary-button" disabled={busy} onClick={() => { setAction({ post, type: "DELETE_POST" }); setReason(""); }}>Xóa</button>
        </td></tr>)}
        {!items.length && <tr><td colSpan={4}>Không có bài viết phù hợp.</td></tr>}
      </tbody></table></div>
      <div className="admin-form-actions"><button className="secondary-button" disabled={filters.page <= 1 || busy} onClick={() => setFilters(f => ({ ...f, page: f.page - 1 }))}>Trang trước</button><span>Trang {filters.page} · {total} bài viết</span><button className="secondary-button" disabled={filters.page * 20 >= total || busy} onClick={() => setFilters(f => ({ ...f, page: f.page + 1 }))}>Trang sau</button></div>
    </>}
  </section>;
}
