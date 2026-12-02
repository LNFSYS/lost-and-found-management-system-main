import { useEffect, useState } from "react";
import { api, type PostSummary } from "../services/api";

function DetailImage({ url, label }: { url: string; label: string }) {
  const [source, setSource] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setSource(""); setFailed(false);
    void api.getPostMedia(url).then(blob => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob); setSource(objectUrl);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url]);
  return <figure>{source ? <a href={source} target="_blank" rel="noreferrer"><img src={source} alt={label} /></a> : <p>{failed ? "Không tải được ảnh" : "Đang tải ảnh…"}</p>}<figcaption>{label}</figcaption></figure>;
}

type Detail = PostSummary & { contactInfo?: string | null; expiresAt?: string | null; resolvedAt?: string | null; updatedAt?: string; viewCount?: number };
const date = (value?: string | null) => value ? new Date(value).toLocaleString("vi-VN") : "Chưa có";

export function AdminPostDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const [post, setPost] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setPost(null); setError("");
    void api.getPost(id).then(value => { if (active) setPost(value); }).catch(e => { if (active) setError(e instanceof Error ? e.message : "Không tải được bài viết"); });
    return () => { active = false; };
  }, [id, retry]);
  return <section className="admin-panel admin-posts-panel">
    <button className="secondary-button" onClick={onBack}>← Quay lại quản lý bài viết</button>
    <h2 style={{ marginTop: 20 }}>Chi tiết bài viết</h2>
    {error ? <div role="alert"><p>{error}</p><button className="secondary-button" onClick={() => setRetry(n => n + 1)}>Thử lại</button></div> : !post ? <p role="status">Đang tải chi tiết…</p> : <>
      <h3>{post.title}</h3>
      <dl className="admin-post-detail-facts">
        {Object.entries({ "Mã bài viết": post.id, "Người đăng": post.owner.fullName, "Liên hệ": post.contactInfo || "Chưa có", "Loại bài": post.type === "LOST" ? "Báo mất" : "Nhặt được", "Trạng thái": post.status, "Quyền riêng tư": post.visibilityMode === "PRIVATE_DETAILS" ? "Chi tiết riêng tư — quyền nội bộ" : "Công khai", "Danh mục": post.category?.name || "Chưa có", "Khu vực": post.location.area?.name || "Chưa có", "Tòa nhà": post.location.building?.name || "Chưa có", "Phòng / vị trí": post.location.roomText || "Chưa có", "Vị trí khác": post.location.customLocation || "Chưa có", "Điểm bàn giao": [post.handoverPoint?.name, post.handoverPoint?.address].filter(Boolean).join(" · ") || "Chưa có", "Thời điểm mất / nhặt": date(post.lostFoundAt), "Ngày đăng": date(post.createdAt), "Cập nhật": date(post.updatedAt), "Hết hạn": date(post.expiresAt), "Giải quyết": date(post.resolvedAt), "Lượt xem": String(post.viewCount ?? 0) }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <h3>Mô tả đầy đủ</h3><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{post.description || "Chưa có mô tả"}</p>
      <h3>Ảnh vật phẩm và bằng chứng ({post.media.length})</h3>
      <div className="admin-post-detail-images">{post.media.map((media, index) => <DetailImage key={media.id} url={media.url} label={`${media.mediaKind === "EVIDENCE" ? "Bằng chứng" : "Ảnh vật phẩm"} ${index + 1}${media.isAiGenerated ? " · Minh họa AI" : ""}`} />)}</div>
    </>}
  </section>;
}
