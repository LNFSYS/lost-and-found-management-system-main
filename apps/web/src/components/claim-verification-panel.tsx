import { IncidentDateTimeField } from "./incident-date-time-field";
import { AlertTriangle, CalendarDays, CheckCircle2, Clock3, FileText, HelpCircle, LoaderCircle, LockKeyhole, PackageCheck, RotateCw, ShieldAlert, ShieldCheck, X, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ClaimAppointmentDialog } from "./claim-appointment-dialog";
import { useModalFocus } from "../hooks/use-modal-focus";
import { CustodyIntakeScheduleHint } from "./custody-intake-schedule-hint";
import { api, type ClaimMessage, type ClaimRecord, type ClaimVerificationState } from "../services/api";

type Decision = "VERIFY_FOR_MEETUP" | "REQUEST_MORE_INFO" | "DECLINE" | "ESCALATE_TO_CUSTODY";

const decisionContent: Record<Decision, { label: string; title: string; icon: typeof HelpCircle }> = {
  VERIFY_FOR_MEETUP: { label: "Đề xuất gặp mặt", title: "ĐỀ XUẤT GẶP MẶT & ĐẶT LỊCH HẸN", icon: CalendarDays },
  REQUEST_MORE_INFO: { label: "Yêu cầu thêm thông tin", title: "YÊU CẦU BỔ SUNG THÔNG TIN", icon: HelpCircle },
  DECLINE: { label: "Từ chối", title: "TỪ CHỐI CLAIM", icon: XCircle },
  ESCALATE_TO_CUSTODY: { label: "Chuyển sang custody", title: "CHUYỂN SANG CUSTODY", icon: ShieldAlert }
};

const finalActions = new Set(["VERIFICATION_ACCEPTED", "VERIFICATION_DECLINED", "MORE_INFO_REQUESTED", "CUSTODY_ESCALATED", "VERIFICATION_DECISION_CORRECTED"]);

function decisionLabel(value: unknown) {
  return typeof value === "string" && value in decisionContent
    ? decisionContent[value as Decision].label
    : null;
}

function metadataText(metadata: Record<string, unknown> | null, key: string) {
  return typeof metadata?.[key] === "string" ? metadata[key] as string : null;
}

function formatLocalDatetimeInput(date: Date = new Date(Date.now() + 120_000)) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface Props {
  claim: ClaimRecord;
  verification: ClaimVerificationState | null;
  loading: boolean;
  loadError: string;
  onRetry: () => void;
  onVerificationChange: (value: ClaimVerificationState) => void;
  onClaimChange: (value: ClaimRecord) => void;
  onDecisionMessage: (value: ClaimMessage) => void;
  onSyncMessages?: () => void;
  openAppointmentsSignal?: number;
}

export function ClaimVerificationPanel({ claim, verification, loading, loadError, onRetry, onVerificationChange, onClaimChange, onDecisionMessage, onSyncMessages, openAppointmentsSignal }: Props) {
  const [decision, setDecision] = useState<Decision | null>(null);
  const [reason, setReason] = useState("");
  const [handoverPoints, setHandoverPoints] = useState<Array<{ id: string; name: string; address: string }>>([]);
  const [handoverPointId, setHandoverPointId] = useState("");
  const [requestedIntakeAt, setRequestedIntakeAt] = useState("");
  const [meetupDate, setMeetupDate] = useState("");
  const [meetupLocationMode, setMeetupLocationMode] = useState<"point" | "custom">("point");
  const [meetupCustomLocation, setMeetupCustomLocation] = useState("");
  const [loadingHandoverPoints, setLoadingHandoverPoints] = useState(false);
  const [correctionMode, setCorrectionMode] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showAppointments, setShowAppointments] = useState(false);
  useEffect(() => {
    if (openAppointmentsSignal) setShowAppointments(true);
  }, [openAppointmentsSignal]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const retry = useRef<{ fingerprint: string; key: string } | null>(null);
  const apptRetry = useRef<{ fingerprint: string; key: string } | null>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const decisionRef = useRef<HTMLElement>(null);
  const meetupRef = useRef<HTMLElement>(null);
  const custodyRef = useRef<HTMLElement>(null);
  const detailsRef = useRef<HTMLElement>(null);
  useModalFocus(decisionRef, Boolean(decision && decision !== "ESCALATE_TO_CUSTODY" && decision !== "VERIFY_FOR_MEETUP"), () => setDecision(null), busy);
  useModalFocus(meetupRef, decision === "VERIFY_FOR_MEETUP", () => setDecision(null), busy);
  useModalFocus(custodyRef, decision === "ESCALATE_TO_CUSTODY", () => setDecision(null), busy);
  useModalFocus(detailsRef, showDetails && Boolean(verification) && !loadError, () => setShowDetails(false));
  const active = verification?.status === "CONVERSATION_OPEN" || verification?.status === "NEED_MORE_INFO";
  const finder = verification?.participantRole === "FINDER";
  const latestDecision = useMemo(
    () => [...(verification?.history ?? [])].reverse().find((event) => finalActions.has(event.action)) ?? null,
    [verification?.history]
  );

  function actorName(actorId: string) {
    if (actorId === claim.finderId) return claim.finder.fullName;
    if (actorId === claim.claimantId) return claim.claimant.fullName;
    return "System";
  }

  async function openDecision(value: Decision) {
    if (value === "VERIFY_FOR_MEETUP" && !verification?.policy.readyForDecision) return;
    setDecision(value);
    setReason(value === "VERIFY_FOR_MEETUP" ? "Đã đối chiếu thông tin phù hợp, hẹn gặp mặt trực tiếp để bàn giao." : "");
    setRequestedIntakeAt("");
    setMeetupDate("");
    setMeetupLocationMode("point");
    setMeetupCustomLocation("");
    setError("");
    if (value === "ESCALATE_TO_CUSTODY" || value === "VERIFY_FOR_MEETUP") {
      setHandoverPoints([]);
      setHandoverPointId("");
      setLoadingHandoverPoints(true);
      try {
        const result = await api.listPublicHandoverPoints();
        const activePoints = result.handoverPoints.filter((point) => point.isActive);
        setHandoverPoints(activePoints);
        setHandoverPointId(activePoints[0]?.id ?? "");
        if (value === "VERIFY_FOR_MEETUP" && activePoints.length === 0) {
          setMeetupLocationMode("custom");
        }
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Không tải được danh sách điểm bàn giao");
      } finally {
        setLoadingHandoverPoints(false);
      }
    }
  }

  function toggleCorrection() {
    setCorrectionMode((current) => {
      const next = !current;
      if (next) window.requestAnimationFrame(() => actionsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return next;
    });
  }

  async function confirmDecision() {
    if (!verification || !decision || !reason.trim()) return;
    if (decision === "ESCALATE_TO_CUSTODY" && (!handoverPointId || !requestedIntakeAt)) return;

    if (decision === "VERIFY_FOR_MEETUP") {
      const proposedTime = new Date(meetupDate);
      const customLoc = meetupCustomLocation.trim();
      if (!meetupDate || !Number.isFinite(proposedTime.getTime())) {
        setError("Vui lòng chọn thời gian gặp mặt");
        return;
      }
      if (meetupLocationMode === "point" ? !handoverPointId : customLoc.length < 3 || customLoc.length > 255) {
        setError("Chọn một điểm bàn giao hoặc nhập địa điểm riêng (3–255 ký tự)");
        return;
      }
      if (reason.trim().length < 3) {
        setError("Lý do / nhận xét cần ít nhất 3 ký tự");
        return;
      }
      setBusy(true);
      setError("");
      try {
        if (!verification.appointmentEligible || correctionMode) {
          const fingerprint = JSON.stringify([decision, reason.trim(), active ? null : latestDecision?.id]);
          if (retry.current?.fingerprint !== fingerprint) retry.current = { fingerprint, key: crypto.randomUUID() };
          const result = await api.decideClaimVerification(claim.id, {
            decision,
            reason: reason.trim(),
            correctsEventId: active ? undefined : latestDecision?.id,
            idempotencyKey: retry.current.key
          });
          retry.current = null;
          setCorrectionMode(false);
          onClaimChange(result.claim);
          onVerificationChange(result.verification);
          if (result.message) onDecisionMessage(result.message);
        }

        const destination = meetupLocationMode === "point"
          ? { handoverPointId }
          : { customLocation: customLoc };
        const apptFingerprint = JSON.stringify([claim.id, meetupDate, destination]);
        if (apptRetry.current?.fingerprint !== apptFingerprint) {
          apptRetry.current = { fingerprint: apptFingerprint, key: crypto.randomUUID() };
        }
        await api.createAppointment({
          claimId: claim.id,
          proposedAt: proposedTime.toISOString(),
          ...destination,
          requestKey: apptRetry.current.key
        });
        apptRetry.current = null;
        setDecision(null);
        setShowAppointments(true);
        onSyncMessages?.();
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Không thể gửi đề xuất gặp mặt");
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    setError("");
    const fingerprint = JSON.stringify([decision, reason.trim(), handoverPointId, requestedIntakeAt, active ? null : latestDecision?.id]);
    if (retry.current?.fingerprint !== fingerprint) retry.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const result = await api.decideClaimVerification(claim.id, {
        decision,
        reason: reason.trim(),
        handoverPointId: decision === "ESCALATE_TO_CUSTODY" ? handoverPointId : undefined,
        requestedIntakeAt: decision === "ESCALATE_TO_CUSTODY" ? new Date(requestedIntakeAt).toISOString() : undefined,
        correctsEventId: active ? undefined : latestDecision?.id,
        idempotencyKey: retry.current.key
      });
      retry.current = null;
      setDecision(null);
      setCorrectionMode(false);
      onClaimChange(result.claim);
      onVerificationChange(result.verification);
      if (result.message) onDecisionMessage(result.message);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Không thể ghi quyết định");
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <section className="review-panel review-panel--error">
    <header><span>Xác minh vật phẩm</span><ShieldAlert /></header>
    <p className="review-load-error" role="alert">Không tải được trạng thái xác minh. {loadError}</p>
    <button type="button" className="review-retry" onClick={onRetry} disabled={loading}><RotateCw />{loading ? "Đang thử lại..." : "Thử lại"}</button>
  </section>;
  if (!verification) return <section className="review-panel review-panel--loading" role="status" aria-busy="true"><Clock3 /> Đang tải trạng thái xác minh...</section>;

  const accepted = verification.appointmentEligible;
  const custody = Boolean(verification.roomEscalation);
  const lastReason = metadataText(latestDecision?.metadata ?? null, "reason");
  const selectedDecision = decisionLabel(latestDecision?.metadata?.decision);
  const showActions = finder && (active || correctionMode) && !custody;
  const canCorrect = finder && latestDecision && !custody && (accepted || !active);
  const outcome = custody ? "Đã gửi yêu cầu chuyển sang custody"
    : selectedDecision ? `Finder đã chọn: ${selectedDecision}`
      : accepted ? "Finder đã đề xuất gặp mặt"
        : verification.status === "PENDING" ? "Chờ Finder mở conversation"
          : verification.status === "REJECTED" ? "Claim đã bị từ chối" : "Conversation đã đóng";
  const detailsActor = custody ? verification.roomEscalation?.escalatedBy : latestDecision?.actorId;
  const detailsTime = custody ? verification.roomEscalation?.escalatedAt : latestDecision?.createdAt;
  const detailsReason = custody ? verification.roomEscalation?.reason : lastReason;

  return <>
    <section className={`review-panel review-panel--${custody ? "custody" : accepted ? "eligible" : verification.status.toLowerCase()}`} aria-label="Xác minh vật phẩm">
      <header><span>Xác minh vật phẩm</span>{custody ? <PackageCheck /> : accepted ? <CheckCircle2 /> : <ShieldCheck />}</header>
      <div className="review-progress">
        <strong>{verification.policy.photoContactEligible ? "Ảnh đã đạt điều kiện trao đổi" : `${accepted ? "✓ " : ""}${verification.policy.answeredCount} / ${verification.policy.minimumAnswers} câu trả lời tối thiểu`}</strong>
        <span className={accepted && !custody ? "success" : "pending"}>{custody ? "Đang chuyển sang kho" : accepted ? "Đủ điều kiện đặt lịch" : verification.policy.readyForDecision ? "Có thể đưa ra quyết định" : "Chưa đủ điều kiện đặt lịch"}</span>
      </div>

      {custody && <div className="review-outcome review-outcome--custody" role="status">
        <strong>Đã gửi yêu cầu chuyển sang custody</strong>
        <p>Yêu cầu đang chờ Staff xử lý. Hai bên vẫn có thể tiếp tục trao đổi.</p>
      </div>}

      {!custody && !active && (!accepted || latestDecision) && <div className="review-outcome"><strong>{outcome}</strong></div>}
      {!finder && accepted && !custody && (
        <p className="review-outcome__guide">
          Bạn hãy vào mục <strong>Lịch hẹn</strong> bên dưới để xác minh và phản hồi lịch hẹn.
        </p>
      )}

      {(custody || latestDecision || accepted) && <div className="review-tools">
        {accepted && !custody && <button type="button" className="review-appointment-link" onClick={() => setShowAppointments(true)}><CalendarDays /> Lịch hẹn</button>}
        {(custody || latestDecision) && <button type="button" className="review-details" onClick={() => setShowDetails(true)}><FileText /> Chi tiết xác minh</button>}
        {canCorrect && <button type="button" className="review-correct" onClick={toggleCorrection}><RotateCw />{correctionMode ? "Ẩn lựa chọn quyết định" : "Điều chỉnh quyết định"}</button>}
      </div>}

      {showActions && <div ref={actionsRef} className="review-actions" role="group" aria-label="Quyết định xác minh">
        {(Object.keys(decisionContent) as Decision[]).map((value) => {
          const item = decisionContent[value];
          const Icon = item.icon;
          const disabled = (value === "VERIFY_FOR_MEETUP" && !verification.policy.readyForDecision) ||
            (value === "ESCALATE_TO_CUSTODY" && correctionMode && verification.status !== "ACCEPTED");
          return <button type="button" key={value} className={`review-action review-action--${value.toLowerCase()}`} disabled={disabled} onClick={() => openDecision(value)} title={disabled ? "Cần trả lời câu hỏi xác minh trước khi đề xuất gặp mặt" : item.label}><Icon /><span>{item.label}</span>{disabled && <LockKeyhole />}</button>;
        })}
      </div>}
    </section>

    {showAppointments && <ClaimAppointmentDialog key={claim.id} claimId={claim.id} canPropose={!custody} onDismiss={() => { setShowAppointments(false); onSyncMessages?.(); }} />}

    {showDetails && <div className="decision-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowDetails(false); }}>
      <section ref={detailsRef} tabIndex={-1} className="decision-modal review-details-modal" role="dialog" aria-modal="true" aria-labelledby="review-details-title">
        <header><h3 id="review-details-title">Chi tiết xác minh</h3><button type="button" onClick={() => setShowDetails(false)} aria-label="Đóng chi tiết xác minh"><X /></button></header>
        <p>{outcome}</p>
        {custody && <p>Yêu cầu đang chờ Staff xử lý. Claim vẫn giữ nguyên trạng thái, chưa được chấp nhận hoặc từ chối; hai bên vẫn có thể tiếp tục trao đổi.</p>}
        <dl>
          {detailsActor && <div><dt>Quyết định bởi</dt><dd>{actorName(detailsActor)}</dd></div>}
          {detailsTime && <div><dt>Thời gian</dt><dd>{new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(detailsTime))}</dd></div>}
          {detailsReason && <div className="review-details-reason"><dt>Lý do</dt><dd>{detailsReason}</dd></div>}
        </dl>
      </section>
    </div>}

    {decision === "VERIFY_FOR_MEETUP" && <div className="custody-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setDecision(null); }}>
      <section ref={meetupRef} tabIndex={-1} className="custody-modal custody-modal--claim-transfer" role="dialog" aria-modal="true" aria-labelledby="meetup-proposal-title">
        <header className="custody-modal__header">
          <span className="modal-badge modal-badge--blue"><CalendarDays /></span>
          <div>
            <h3 id="meetup-proposal-title">Đề xuất gặp mặt &amp; Đặt lịch hẹn</h3>
            <p>
              {verification.policy.photoContactEligible
                ? <>Chọn thời gian và địa điểm gặp trực tiếp để đối chiếu vật phẩm bài đăng <strong>{claim.posts.found.title}</strong>.</>
                : <>Chốt đồng ý gặp mặt, chọn thời gian và địa điểm bàn giao trực tiếp cho bài đăng <strong>{claim.posts.found.title}</strong>.</>}
            </p>
          </div>
          <button type="button" className="close-btn" onClick={() => setDecision(null)} disabled={busy} title="Đóng"><X /></button>
        </header>

        <div className="claim-custody-hours">
          <CalendarDays />
          <div className="custody-intake-schedule-hint">
            <p className="custody-intake-schedule-hint__title">Ghi nhận quyết định &amp; lịch hẹn trực tiếp</p>
            <span>Lịch hẹn và thông báo xác nhận sẽ được gửi ngay cho đối phương để đối chiếu và lập biên bản bàn giao.</span>
          </div>
        </div>

        <form className="modal-form claim-custody-form" onSubmit={(event) => { event.preventDefault(); void confirmDecision(); }}>
          <fieldset className="claim-meetup-mode-group" disabled={busy}>
            <legend className="claim-meetup-mode-legend">Hình thức địa điểm gặp mặt <span className="required-star">*</span></legend>
            <div className="claim-meetup-mode-options">
              <label className={`claim-meetup-mode-option${meetupLocationMode === "point" ? " is-active" : ""}`}>
                <input type="radio" name="meetup-location-mode" checked={meetupLocationMode === "point"} onChange={() => setMeetupLocationMode("point")} />
                <span>Điểm bàn giao</span>
              </label>
              <label className={`claim-meetup-mode-option${meetupLocationMode === "custom" ? " is-active" : ""}`}>
                <input type="radio" name="meetup-location-mode" checked={meetupLocationMode === "custom"} onChange={() => setMeetupLocationMode("custom")} />
                <span>Địa điểm riêng tự chọn</span>
              </label>
            </div>
          </fieldset>

          <div className="claim-custody-form__row">
            {meetupLocationMode === "point" ? (
              <label htmlFor="meetup-handover-point">Điểm hẹn <span className="required-star">*</span>
                <select id="meetup-handover-point" value={handoverPointId} onChange={(event) => setHandoverPointId(event.target.value)} required disabled={busy || loadingHandoverPoints || handoverPoints.length === 0}>
                  <option value="">{loadingHandoverPoints ? "Đang tải điểm hẹn..." : "Chọn điểm hẹn"}</option>
                  {handoverPoints.map((point) => <option key={point.id} value={point.id}>{point.name} - {point.address}</option>)}
                </select>
              </label>
            ) : (
              <label htmlFor="meetup-custom-location">Địa điểm hẹn riêng <span className="required-star">*</span>
                <input id="meetup-custom-location" required minLength={3} maxLength={255} value={meetupCustomLocation} onChange={(event) => setMeetupCustomLocation(event.target.value)} disabled={busy} placeholder="Ví dụ: Sảnh tòa nhà Alpha, cổng chính..." />
              </label>
            )}

            <label htmlFor="meetup-proposed-at">Thời gian hẹn <span className="required-star">*</span>
              <IncidentDateTimeField id="meetup-proposed-at" type="datetime-local" min={formatLocalDatetimeInput()} value={meetupDate} onChange={(event) => setMeetupDate(event.target.value)} disabled={busy} required />
            </label>
          </div>
          {meetupLocationMode === "point" && !loadingHandoverPoints && handoverPoints.length === 0 && <small className="field-hint">Hiện chưa có điểm bàn giao nào đang hoạt động.</small>}

          <label htmlFor="meetup-reason">Lý do / nhận xét <span className="required-star">*</span>
            <textarea id="meetup-reason" value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={1000} disabled={busy} placeholder="Ví dụ: Các đặc điểm mô tả trùng khớp, hẹn gặp để đối chiếu và bàn giao..." required />
          </label>

          {meetupLocationMode === "point" && loadingHandoverPoints && <small className="field-hint" role="status"><LoaderCircle className="spin-icon" /> Đang tải điểm bàn giao...</small>}
          {error && <div className="decision-modal-error"><AlertTriangle /> {error}</div>}
          <footer className="custody-modal-actions">
            <button className="primary-button" type="submit" disabled={busy || (meetupLocationMode === "point" && (loadingHandoverPoints || !handoverPointId)) || (meetupLocationMode === "custom" && meetupCustomLocation.trim().length < 3) || !meetupDate || reason.trim().length < 3}>
              {busy ? <LoaderCircle className="spin-icon" /> : <CheckCircle2 size={18} />}
              {busy ? "Đang tạo lịch hẹn..." : "Xác nhận & Gửi lịch hẹn"}
            </button>
            <button className="secondary-button" type="button" onClick={() => setDecision(null)} disabled={busy}>Đóng</button>
          </footer>
        </form>
      </section>
    </div>}

    {decision && decision !== "ESCALATE_TO_CUSTODY" && decision !== "VERIFY_FOR_MEETUP" && <div className="decision-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setDecision(null); }}>
      <section ref={decisionRef} tabIndex={-1} className="decision-modal" role="dialog" aria-modal="true" aria-labelledby="decision-modal-title">
        <header><div><span>Xác nhận quyết định</span><h3 id="decision-modal-title">{decisionContent[decision].title}</h3></div><button type="button" onClick={() => setDecision(null)} disabled={busy} title="Đóng"><X /></button></header>
        <p>Quyết định sẽ cập nhật trạng thái claim trên server.</p>
        <label>Lý do / nhận xét<textarea value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={1000} autoFocus required /></label>
        <div className="decision-audit-note"><LockKeyhole /> Quyết định này sẽ được ghi vào audit.</div>
        {error && <div className="decision-modal-error"><AlertTriangle /> {error}</div>}
        <footer><button type="button" className="secondary" onClick={() => setDecision(null)} disabled={busy}>Hủy</button><button type="button" onClick={() => void confirmDecision()} disabled={busy || !reason.trim()}>{busy ? "Đang ghi..." : "Xác nhận quyết định"}</button></footer>
      </section>
    </div>}

    {decision === "ESCALATE_TO_CUSTODY" && <div className="custody-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setDecision(null); }}>
      <section ref={custodyRef} tabIndex={-1} className="custody-modal custody-modal--claim-transfer" role="dialog" aria-modal="true" aria-labelledby="custody-transfer-title">
        <header className="custody-modal__header">
          <span className="modal-badge modal-badge--blue"><PackageCheck /></span>
          <div>
            <h3 id="custody-transfer-title">Yêu cầu Bàn giao cho Quầy Staff (Custody)</h3>
            <p>Chuyển giao vật phẩm bài đăng <strong>{claim.posts.found.title}</strong> cho nhân viên lưu trữ tại quầy.</p>
          </div>
          <button type="button" className="close-btn" onClick={() => setDecision(null)} disabled={busy} title="Đóng"><X /></button>
        </header>

        <div className="claim-custody-hours"><Clock3 /><CustodyIntakeScheduleHint /></div>

        {correctionMode && <p className="claim-custody-reminder">Nếu đã có lịch hẹn, hãy hủy lịch trước khi gửi custody. Xác nhận bàn giao hoặc tranh chấp cần hai bên đối soát trước.</p>}

        <form className="modal-form claim-custody-form" onSubmit={(event) => { event.preventDefault(); void confirmDecision(); }}>
          <div className="claim-custody-form__row">
            <label htmlFor="claim-custody-handover-point">Điểm quầy nhận bàn giao <span className="required-star">*</span>
              <select id="claim-custody-handover-point" value={handoverPointId} onChange={(event) => setHandoverPointId(event.target.value)} required disabled={busy || loadingHandoverPoints || handoverPoints.length === 0}>
                <option value="">{loadingHandoverPoints ? "Đang tải danh sách quầy..." : "Chọn quầy bàn giao"}</option>
                {handoverPoints.map((point) => <option key={point.id} value={point.id}>{point.name} - {point.address}</option>)}
              </select>
            </label>
            <label htmlFor="claim-custody-requested-at">Thời gian dự kiến đến quầy <span className="required-star">*</span>
              <IncidentDateTimeField id="claim-custody-requested-at" type="datetime-local" value={requestedIntakeAt} onChange={event => setRequestedIntakeAt(event.target.value)} required />
            </label>
          </div>
          {!loadingHandoverPoints && handoverPoints.length === 0 && <small className="field-hint">Hiện chưa có quầy bàn giao nào đang hoạt động.</small>}
          <label htmlFor="claim-custody-reason">Ghi chú / Lời nhắn cho Staff
            <textarea id="claim-custody-reason" value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={1000} disabled={busy} placeholder="Ví dụ: Tôi sẽ mang chìa khóa đến quầy vào giờ ra chơi 10h sáng..." required />
          </label>
          {loadingHandoverPoints && <small className="field-hint" role="status"><LoaderCircle className="spin-icon" /> Đang tải quầy bàn giao...</small>}
          {error && <div className="decision-modal-error"><AlertTriangle /> {error}</div>}
          <footer className="custody-modal-actions">
            <button className="primary-button" type="submit" disabled={busy || loadingHandoverPoints || !handoverPointId || !requestedIntakeAt || reason.trim().length < 3}>
              {busy ? <LoaderCircle className="spin-icon" /> : <CheckCircle2 size={18} />}
              {busy ? "Đang gửi yêu cầu..." : "Gửi Yêu cầu Bàn giao"}
            </button>
            <button className="secondary-button" type="button" onClick={() => setDecision(null)} disabled={busy}>Đóng</button>
          </footer>
        </form>
      </section>
    </div>}
  </>;
}
