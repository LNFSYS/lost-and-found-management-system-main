import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  FileText,
  Filter,
  Handshake,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  Search,
  ShieldAlert,
  X
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AccessibleDialog } from "./accessible-dialog";
import { DirectHandoverReceiptModal } from "./direct-handover-receipt-modal";
import { api } from "../services/api";
import {
  appointmentStatus,
  displayTime,
  minutesStatusLabel,
  type StaffDirectHandoverInspectResponse,
  type StaffDirectHandoverListItem,
  type StaffDirectHandoverListResponse
} from "../services/workflow-types";

export function StaffDirectHandoversTab() {
  const [data, setData] = useState<StaffDirectHandoverListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("ALL");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const [inspectTarget, setInspectTarget] = useState<StaffDirectHandoverListItem | null>(null);
  const [inspectReason, setInspectReason] = useState("");
  const [inspectBusy, setInspectBusy] = useState(false);
  const [inspectError, setInspectError] = useState("");
  const [inspectedData, setInspectedData] = useState<StaffDirectHandoverInspectResponse | null>(null);

  const load = useCallback(async (nextPage = page, nextStatus = status, nextQ = q) => {
    setLoading(true);
    setError("");
    try {
      const res = await api.listStaffDirectHandovers({
        status: nextStatus,
        q: nextQ.trim() || undefined,
        page: nextPage,
        pageSize: 12
      });
      setData(res);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Không thể tải danh sách bàn giao trực tiếp");
    } finally {
      setLoading(false);
    }
  }, [page, q, status]);

  useEffect(() => {
    void load(page, status, q);
  }, [page, status]);

  function onFilterSubmit(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    void load(1, status, q);
  }

  async function submitInspect(event: FormEvent) {
    event.preventDefault();
    if (!inspectTarget) return;
    const reason = inspectReason.trim();
    if (reason.length < 10) {
      setInspectError("Vui lòng nhập lý do đối soát rõ ràng (ít nhất 10 ký tự).");
      return;
    }
    setInspectBusy(true);
    setInspectError("");
    try {
      const result = await api.inspectStaffDirectHandover(inspectTarget.appointmentId, reason);
      setInspectTarget(null);
      setInspectReason("");
      setInspectedData(result);
    } catch (failure) {
      setInspectError(failure instanceof Error ? failure.message : "Không thể mở hồ sơ đối soát");
    } finally {
      setInspectBusy(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / 12));

  return (
    <>
      <div className="admin-stats warehouse-stats" aria-label="Thống kê trả đồ trực tiếp P2P">
        <article className="admin-stat warehouse-stat warehouse-stat--blue">
          <span className="warehouse-stat__icon"><Handshake size={20} /></span>
          <div className="warehouse-stat__content">
            <strong>{data?.counts.total ?? 0}</strong>
            <small>Tổng lịch trả trực tiếp</small>
          </div>
        </article>
        <article className="admin-stat warehouse-stat warehouse-stat--orange">
          <span className="warehouse-stat__icon"><Clock3 size={20} /></span>
          <div className="warehouse-stat__content">
            <strong>{data?.counts.pendingOwner ?? 0}</strong>
            <small>Chờ người mất ký biên bản</small>
          </div>
        </article>
        <article className="admin-stat warehouse-stat warehouse-stat--green">
          <span className="warehouse-stat__icon"><CheckCircle2 size={20} /></span>
          <div className="warehouse-stat__content">
            <strong>{data?.counts.completed ?? 0}</strong>
            <small>Hoàn tất xác nhận 2 phía</small>
          </div>
        </article>
        <article className="admin-stat warehouse-stat warehouse-stat--red">
          <span className="warehouse-stat__icon"><ShieldAlert size={20} /></span>
          <div className="warehouse-stat__content">
            <strong>{data?.counts.disputed ?? 0}</strong>
            <small>Cần đối soát / Tranh chấp</small>
          </div>
        </article>
      </div>

      <div className="staff-alert staff-alert--info" style={{ marginBottom: 16 }}>
        <LockKeyhole size={18} />
        <span>
          <strong>Bảo mật PDPD:</strong> Số CCCD mặc định được che mờ (<code>********1234</code>). Staff chỉ mở xem toàn văn biên bản và số CCCD đầy đủ khi có lý do đối soát/xử lý tranh chấp (hành động sẽ được ghi nhận vào nhật ký kiểm toán).
        </span>
      </div>

      {error && (
        <div className="staff-alert staff-alert--error" role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Đóng"><X size={14} /></button>
        </div>
      )}

      <section className="warehouse-main custody-queue-full">
        <div className="custody-toolbar" style={{ marginBottom: 16 }}>
          <div className="admin-list-heading">
            <h2 style={{ fontSize: "1.2rem", fontWeight: 800, margin: 0, color: "#0f172a" }}>
              THEO DÕI BÀN GIAO TRỰC TIẾP HAI BÊN (P2P)
            </h2>
          </div>
        </div>

        <form className="warehouse-filter-bar" onSubmit={onFilterSubmit}>
          <label className="input-field search-field">
            <span>Tìm kiếm</span>
            <div className="input-with-icon" style={{ position: "relative" }}>
              <Search size={16} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tên món đồ, số biên bản (BBTT-...), người tham gia..."
              />
            </div>
          </label>

          <label className="input-field">
            <span>Trạng thái</span>
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="ALL">Tất cả ({data?.counts.total ?? 0})</option>
              <option value="AWAITING">Chưa lập biên bản ({data?.counts.awaiting ?? 0})</option>
              <option value="PENDING_OWNER">Chờ bên nhận ký ({data?.counts.pendingOwner ?? 0})</option>
              <option value="COMPLETED">Đã hoàn tất 2 phía ({data?.counts.completed ?? 0})</option>
              <option value="DISPUTED">Cần đối soát / Tranh chấp ({data?.counts.disputed ?? 0})</option>
              <option value="CANCELLED">Đã hủy / Từ chối</option>
            </select>
          </label>

          <button type="submit" className="secondary-button search-btn" disabled={loading}>
            <Filter size={16} /> Lọc
          </button>
        </form>

        {loading && !data ? (
          <div className="loading-inline" style={{ padding: "24px 0" }}>
            <LoaderCircle className="spin-icon" size={18} /> Đang tải dữ liệu bàn giao trực tiếp...
          </div>
        ) : data && data.results.length > 0 ? (
          <div className="custody-request-list warehouse-item-list">
            {data.results.map((item) => {
              const isDisputed = item.minutes?.status === "DISPUTED" || item.finderResponse === "DISPUTED" || item.ownerResponse === "DISPUTED";
              const borderColor = isDisputed
                ? "#ef4444"
                : item.appointmentStatus === "COMPLETED"
                ? "#16a34a"
                : item.minutes?.status === "PENDING_OWNER"
                ? "#f59e0b"
                : "#2563eb";
              return (
                <article
                  key={item.appointmentId}
                  className="warehouse-item-card"
                  style={{ borderLeftColor: borderColor }}
                >
                  <div className="warehouse-card-body">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      <span className={`warehouse-status warehouse-status--${isDisputed ? "expired" : item.appointmentStatus === "COMPLETED" ? "claimed" : "received"}`}>
                        {item.minutes ? minutesStatusLabel[item.minutes.status] : appointmentStatus[item.appointmentStatus]}
                      </span>
                      <code className="code-badge">{item.minutes?.documentNumber ?? `#${item.appointmentId.slice(0, 8)}`}</code>
                    </div>

                    <h2>{item.itemTitle}</h2>

                    <dl className="warehouse-card-meta">
                      <div>
                        <dt>Bên giao (Người nhặt)</dt>
                        <dd>{item.finderName} {item.minutes ? `· CCCD ${item.minutes.finderCccdMasked}` : ""}</dd>
                      </div>
                      <div>
                        <dt>Bên nhận (Người mất)</dt>
                        <dd>{item.ownerName} {item.minutes?.ownerCccdMasked ? `· CCCD ${item.minutes.ownerCccdMasked}` : ""}</dd>
                      </div>
                      <div>
                        <dt>Thời gian hẹn</dt>
                        <dd>{displayTime(item.proposedAt)}</dd>
                      </div>
                      <div>
                        <dt>Địa điểm</dt>
                        <dd style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <MapPin size={13} /> {item.location ?? "Chưa ghi nhận"}
                        </dd>
                      </div>
                    </dl>

                    {item.minutes?.disputeReason && (
                      <p style={{ margin: "8px 0 0", fontSize: "0.82rem", color: "#b91c1c" }}>
                        <strong>Lý do đối soát:</strong> {item.minutes.disputeReason}
                      </p>
                    )}
                  </div>

                  <div className="warehouse-card-actions">
                    <button
                      type="button"
                      className={isDisputed ? "primary-button" : "secondary-button"}
                      onClick={() => {
                        setInspectError("");
                        setInspectReason("");
                        setInspectTarget(item);
                      }}
                    >
                      <Eye size={15} /> {item.minutes ? "Mở hồ sơ biên bản (Audit)" : "Xem chi tiết lịch hẹn"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="warehouse-empty">
            <FileText size={48} className="empty-icon" />
            <h3>Chưa có giao dịch bàn giao trực tiếp nào</h3>
            <p>Các lịch hẹn trả đồ trực tiếp giữa người nhặt và người mất sẽ hiển thị tại đây.</p>
          </div>
        )}

        {data && (
          <nav className="warehouse-pagination" aria-label="Phân trang bàn giao trực tiếp">
            <div className="warehouse-pagination__info">
              <span>Trang <strong>{page}</strong> / <strong>{totalPages}</strong></span>
              <span className="warehouse-pagination__badge">{data.total} mục</span>
            </div>
            <div className="warehouse-pagination__actions">
              <button type="button" className="secondary-button" disabled={loading || page <= 1} onClick={() => setPage((p) => p - 1)}>
                <ChevronLeft size={16} /> Trước
              </button>
              <button type="button" className="secondary-button" disabled={loading || page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Sau <ChevronRight size={16} />
              </button>
            </div>
          </nav>
        )}
      </section>

      {inspectTarget && (
        <div className="custody-modal-overlay" onClick={() => { if (!inspectBusy) setInspectTarget(null); }}>
          <AccessibleDialog
            className="custody-modal"
            aria-label="Xác nhận lý do mở hồ sơ biên bản"
            busy={inspectBusy}
            onDismiss={() => setInspectTarget(null)}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="custody-modal__header">
              <span className="modal-badge modal-badge--blue"><LockKeyhole size={18} /></span>
              <div>
                <h3>Mở hồ sơ đối soát biên bản</h3>
                <p>Hồ sơ: <strong>{inspectTarget.minutes?.documentNumber ?? inspectTarget.itemTitle}</strong></p>
              </div>
              <button type="button" className="close-btn" disabled={inspectBusy} onClick={() => setInspectTarget(null)}><X size={18} /></button>
            </div>

            <form className="admin-form modal-form" onSubmit={submitInspect}>
              <div className="staff-alert staff-alert--info">
                <ShieldAlert size={16} />
                <span>
                  Lượt truy cập này sẽ hiển thị đầy đủ nội dung biên bản và thông tin định danh (CCCD) để phục vụ đối soát, đồng thời được ghi nhận vào nhật ký kiểm toán hệ thống.
                </span>
              </div>

              <label className="input-field">
                <span>Lý do truy cập hồ sơ <strong className="required-star">*</strong></span>
                <textarea
                  rows={3}
                  minLength={10}
                  maxLength={500}
                  required
                  value={inspectReason}
                  disabled={inspectBusy}
                  onChange={(e) => setInspectReason(e.target.value)}
                  placeholder="Ví dụ: Người mất lên quầy DVSV khiếu nại thiếu phụ kiện theo biên bản BBTT-..."
                />
              </label>

              {inspectError && <p className="form-error" role="alert">{inspectError}</p>}

              <div className="custody-modal-actions">
                <button type="submit" className="primary-button" disabled={inspectBusy || inspectReason.trim().length < 10}>
                  {inspectBusy ? <LoaderCircle className="spin-icon" size={16} /> : <Eye size={16} />}
                  <span>Ghi Audit &amp; Xem hồ sơ</span>
                </button>
                <button type="button" className="secondary-button" disabled={inspectBusy} onClick={() => setInspectTarget(null)}>
                  Đóng
                </button>
              </div>
            </form>
          </AccessibleDialog>
        </div>
      )}

      {inspectedData?.minutes && (
        <DirectHandoverReceiptModal
          minutes={inspectedData.minutes}
          onClose={() => setInspectedData(null)}
        />
      )}

      {inspectedData && !inspectedData.minutes && (
        <div className="custody-modal-overlay" onClick={() => setInspectedData(null)}>
          <AccessibleDialog
            className="custody-modal"
            aria-label="Chi tiết lịch hẹn chưa có biên bản"
            onDismiss={() => setInspectedData(null)}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="custody-modal__header">
              <span className="modal-badge modal-badge--blue"><FileText size={18} /></span>
              <div>
                <h3>Lịch hẹn chưa lập biên bản</h3>
                <p>{inspectedData.appointment.title}</p>
              </div>
              <button type="button" className="close-btn" onClick={() => setInspectedData(null)}><X size={18} /></button>
            </div>
            <p style={{ margin: "12px 0", color: "#334155" }}>
              Trạng thái lịch hẹn: <strong>{appointmentStatus[inspectedData.appointment.status]}</strong> · Thời gian hẹn: <strong>{displayTime(inspectedData.appointment.proposedAt)}</strong> · Địa điểm: <strong>{inspectedData.appointment.location ?? "Chưa rõ"}</strong>.
            </p>
            <p style={{ margin: "0 0 16px", color: "#64748b", fontSize: "0.9rem" }}>
              Hai bên chưa tạo biên bản bàn giao cho lịch hẹn này.
            </p>
            <div className="custody-modal-actions">
              <button type="button" className="primary-button" onClick={() => setInspectedData(null)}>Đóng</button>
            </div>
          </AccessibleDialog>
        </div>
      )}
    </>
  );
}
