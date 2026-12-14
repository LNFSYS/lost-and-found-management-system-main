import { IncidentDateTimeField } from "../components/incident-date-time-field";
import { ArrowRight, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, FileText, ImageOff, MapPin, MessageCircle, PackageCheck, RotateCw, UserRound, X, XCircle, ZoomIn } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/auth-context";
import { AccessibleDialog } from "../components/accessible-dialog";
import { DirectHandoverMinutesPanel } from "../components/direct-handover-minutes-panel";
import { api } from "../services/api";
import { appointmentStatus, displayTime, eventLabel, type Appointment, type AppointmentAction } from "../services/workflow-types";
import "./workflow-pages.css";

function formatLocalDatetimeInput(date: Date = new Date(Date.now() + 60000)) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function AppointmentImage({ appointment }: { appointment: Appointment }) {
  const path = appointment.itemImageUrl ?? null;
  const [image, setImage] = useState<{ path: string; source: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const source = image?.path === path ? image.source : null;
  useEffect(() => {
    let active = true, objectUrl = "";
    setImage(null); setExpanded(false);
    if (path) void api.getPostMedia(path).then(blob => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob); setImage({ path, source: objectUrl });
    }).catch(() => { if (active) setImage({ path, source: "" }); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [path, attempt]);
  return <>
    <div className="appointment-image">
      {source ? <button type="button" className="appointment-image__open" title="Phóng to ảnh vật phẩm" aria-label={`Phóng to ảnh ${appointment.title}`} onClick={() => setExpanded(true)}>
        <img src={source} alt={`Ảnh ${appointment.title}`} onError={() => { if (path) setImage({ path, source: "" }); }} />
        <span className="appointment-image__zoom" aria-hidden="true"><ZoomIn size={18} /></span>
      </button> : <div className="appointment-image__placeholder"><ImageOff size={30} />
        <span>{source === "" ? "Không tải được ảnh" : path ? "Đang tải ảnh..." : "Chưa có ảnh công khai"}</span>
        {source === "" && <button type="button" title="Tải lại ảnh vật phẩm" aria-label={`Tải lại ảnh ${appointment.title}`} onClick={() => setAttempt(value => value + 1)}><RotateCw size={16} /></button>}
      </div>}
    </div>
    {expanded && source && <div className="custody-modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setExpanded(false); }}>
      <AccessibleDialog className="custody-modal appointment-image-dialog" aria-label="Ảnh vật phẩm" onDismiss={() => setExpanded(false)}>
        <header><h2>{appointment.title}</h2><button type="button" title="Đóng ảnh" aria-label="Đóng ảnh" onClick={() => setExpanded(false)}><X size={18} /></button></header>
        <img src={source} alt={`Ảnh ${appointment.title}`} />
      </AccessibleDialog>
    </div>}
  </>;
}

function AppointmentSchedule({ proposedAt }: { proposedAt: string }) {
  const date = new Date(proposedAt);
  return <div className="appointment-schedule">
    <div className="appointment-date" aria-hidden="true"><strong>{date.getDate().toString().padStart(2, "0")}</strong><small>Tháng {date.getMonth() + 1}</small></div>
    <time dateTime={proposedAt}><strong>{date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false })}</strong>
      <span>{date.toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}</span></time>
  </div>;
}

export function AppointmentsPage() {
  const { appointmentId }=useParams();const [query]=useSearchParams();const claimId=query.get("claimId") ?? undefined;
  const navigate=useNavigate();
  return <AppointmentWorkspace key={claimId ?? "all"} claimId={claimId} appointmentId={appointmentId}
    onSelect={id=>navigate(id ? `/appointments/${id}` : claimId ? `/appointments?claimId=${claimId}` : "/appointments")} />;
}

export interface AppointmentHeaderActionsState {
  busy: boolean;
  canAcceptReject: boolean;
  canCancel: boolean;
  onAccept: () => void;
  onReject: () => void;
  onCancel: () => void;
}

export function AppointmentWorkspace({ claimId, appointmentId, embedded = false, canPropose = true, onSelect, onBusyChange, onHeaderActionsChange }: {
  claimId?: string; appointmentId?: string; embedded?: boolean; canPropose?: boolean;
  onSelect: (id?: string) => void; onBusyChange?: (busy: boolean) => void;
  onHeaderActionsChange?: (state: AppointmentHeaderActionsState | null) => void;
}) {
  const { user }=useAuth();
  const [items,setItems]=useState<Appointment[]>([]);const [selected,setSelected]=useState<Appointment|null>(null);
  const [total,setTotal]=useState(0);const [page,setPage]=useState(1);const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);
  const [date,setDate]=useState("");const [point,setPoint]=useState("");
  const [locationMode,setLocationMode]=useState<"point"|"custom">("point");const [customLocation,setCustomLocation]=useState("");
  const [reason,setReason]=useState("");const [clock,setClock]=useState(Date.now());
  const [reasonModalAction, setReasonModalAction] = useState<"CANCEL" | "REJECT" | null>(null);
  const [cancelModalError, setCancelModalError] = useState("");
  const [minutesRefreshSignal, setMinutesRefreshSignal] = useState(0);
  const [points,setPoints]=useState<Array<{id:string;name:string;address:string}>>([]);
  const [proposingNew,setProposingNew]=useState(false);
  const generation=useRef(0);const mutation=useRef<number|null>(null);const retry=useRef<{fingerprint:string;key:string}|null>(null);
  const actRef = useRef<(action: AppointmentAction) => Promise<void>>(async () => {});
  const ended = Boolean(selected && ["COMPLETED", "CANCELLED", "REJECTED"].includes(selected.status));
  const occurred = Boolean(selected && new Date(selected.proposedAt).getTime() <= clock);
  const canAcceptReject = Boolean(
    selected &&
    !ended &&
    !selected.custodyAuthorized &&
    selected.version > 0 &&
    selected.status === "PENDING" &&
    selected.proposerId !== user?.id
  );
  const canCancel = Boolean(
    selected &&
    !ended &&
    !selected.custodyAuthorized &&
    selected.version > 0 &&
    !canAcceptReject &&
    ((selected.finderResponse === "PENDING" && selected.ownerResponse === "PENDING") ||
      (selected.finderResponse === "DISPUTED" && selected.ownerResponse === "DISPUTED"))
  );
  const openReasonModal = useCallback((action: "CANCEL" | "REJECT") => {
    setCancelModalError("");
    setReasonModalAction(action);
  }, []);
  const handleAcceptFromHeader = useCallback(() => { void actRef.current("ACCEPT"); }, []);
  const handleRejectFromHeader = useCallback(() => { openReasonModal("REJECT"); }, [openReasonModal]);
  const handleCancelFromHeader = useCallback(() => { openReasonModal("CANCEL"); }, [openReasonModal]);
  useEffect(()=>{onBusyChange?.(busy);return()=>onBusyChange?.(false);},[busy,onBusyChange]);
  useEffect(() => {
    if (!onHeaderActionsChange) return;
    if (!canAcceptReject && !canCancel) {
      onHeaderActionsChange(null);
      return;
    }
    onHeaderActionsChange({
      busy,
      canAcceptReject,
      canCancel,
      onAccept: handleAcceptFromHeader,
      onReject: handleRejectFromHeader,
      onCancel: handleCancelFromHeader
    });
    return () => onHeaderActionsChange(null);
  }, [busy, canAcceptReject, canCancel, handleAcceptFromHeader, handleRejectFromHeader, handleCancelFromHeader, onHeaderActionsChange]);
  useEffect(()=>{setReason("");setReasonModalAction(null);setCancelModalError("");},[appointmentId]);
  useEffect(()=>{if(!canCancel && !canAcceptReject){setReasonModalAction(null);setCancelModalError("");}},[canCancel,canAcceptReject]);
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),30000);return()=>clearInterval(timer);},[]);
  useEffect(()=>{const token=++generation.current;const controller=new AbortController();let autoSelecting=false;setLoading(true);setError("");setSelected(null);setBusy(false);
    const request=appointmentId ? api.getAppointment(appointmentId,controller.signal).then(a=>{if(generation.current===token)setSelected(a);})
      : embedded && proposingNew ? Promise.resolve()
      : api.listAppointments({claimId,page},controller.signal).then(r=>{
        if(generation.current!==token)return;
        if(embedded){
          const target=r.results.find(item=>["PENDING","ACCEPTED","RESCHEDULED"].includes(item.status))??r.results[0];
          if(target){autoSelecting=true;onSelect(target.id);return;}
        }
        setItems(r.results);setTotal(r.total);
      });
    void request.catch(e=>{if(generation.current===token&&!controller.signal.aborted)setError(e instanceof Error?e.message:"Không thể tải lịch hẹn");}).finally(()=>{if(generation.current===token&&!autoSelecting)setLoading(false);});
    return ()=>{generation.current++;controller.abort();};
  },[appointmentId,claimId,embedded,page,proposingNew]);
  useEffect(()=>{
    const canSyncSelected = Boolean(appointmentId && selected && !["COMPLETED", "CANCELLED", "REJECTED"].includes(selected.status));
    const canSyncEmbeddedEmpty = Boolean(embedded && !appointmentId && claimId && !proposingNew);
    if (!canSyncSelected && !canSyncEmbeddedEmpty) return;

    let active = true;
    let inFlight = false;
    let activeController: AbortController | null = null;
    const token = generation.current;

    const refreshNow = () => {
      if (!active || busy || inFlight || document.hidden) return;
      inFlight = true;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      if (canSyncSelected && appointmentId) {
        setMinutesRefreshSignal(prev => prev + 1);
        void api.getAppointment(appointmentId, controller.signal).then(a => {
          if (!active || generation.current !== token) return;
          setSelected(prev => (prev && JSON.stringify(prev) === JSON.stringify(a) ? prev : a));
          setError("");
        }).catch(err => {
          if (!active || controller.signal.aborted || generation.current !== token) return;
          setError(err instanceof Error ? err.message : "Không thể cập nhật lịch hẹn");
        }).finally(() => {
          inFlight = false;
        });
      } else if (canSyncEmbeddedEmpty && claimId) {
        void api.listAppointments({ claimId, page: 1 }, controller.signal).then(r => {
          if (!active || generation.current !== token) return;
          const target = r.results.find(item => ["PENDING", "ACCEPTED", "RESCHEDULED"].includes(item.status)) ?? r.results[0];
          if (target) onSelect(target.id);
        }).catch(() => undefined).finally(() => {
          inFlight = false;
        });
      } else {
        inFlight = false;
      }
    };

    const timer = setInterval(refreshNow, 4000);
    const onSyncEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ claimId?: string; appointmentId?: string }>).detail;
      if (detail?.appointmentId && appointmentId && detail.appointmentId !== appointmentId) return;
      if (detail?.claimId && claimId && detail.claimId !== claimId) return;
      refreshNow();
    };
    const onVisibleOrFocus = () => {
      if (!document.hidden) refreshNow();
    };
    window.addEventListener("lnfs:appointment-sync", onSyncEvent);
    window.addEventListener("focus", onVisibleOrFocus);
    document.addEventListener("visibilitychange", onVisibleOrFocus);
    const unsubscribe = api.subscribeRealtime({
      onNotification: (event) => {
        if (event.workflow === "APPOINTMENT" || event.workflow === "RETURN" || event.workflow === "CHAT") {
          refreshNow();
        }
      }
    });

    return () => {
      active = false;
      clearInterval(timer);
      activeController?.abort();
      window.removeEventListener("lnfs:appointment-sync", onSyncEvent);
      window.removeEventListener("focus", onVisibleOrFocus);
      document.removeEventListener("visibilitychange", onVisibleOrFocus);
      unsubscribe();
    };
  },[appointmentId,busy,claimId,embedded,proposingNew,selected?.status]);
  useEffect(()=>{let active=true;if(claimId&&!appointmentId)void api.listPublicHandoverPoints().then(r=>{if(active)setPoints(r.handoverPoints.filter(p=>p.isActive));}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[claimId,appointmentId]);
  function key(fingerprint:string){if(retry.current?.fingerprint!==fingerprint)retry.current={fingerprint,key:crypto.randomUUID()};return retry.current.key;}
  async function create(event:React.FormEvent) {
    event.preventDefault();if(mutation.current===generation.current||!claimId)return;
    const time=new Date(date);const location=customLocation.trim();
    if(!date||!Number.isFinite(time.getTime())||(locationMode==="point"?!point:location.length<3||location.length>255)){setError("Vui lòng chọn thời gian và điểm hẹn hoặc nhập địa điểm riêng (3–255 ký tự)");return;}
    const token=generation.current;mutation.current=token;setBusy(true);setError("");
    const destination=locationMode==="point"?{handoverPointId:point}:{customLocation:location};
    try {const a=await api.createAppointment({claimId,proposedAt:time.toISOString(),...destination,requestKey:key(JSON.stringify([claimId,date,destination]))});
      if(generation.current===token){retry.current=null;setProposingNew(false);onSelect(a.id);}}
    catch(e){if(generation.current===token)setError(e instanceof Error?e.message:"Không thể tạo lịch");}
    finally{if(mutation.current===token)mutation.current=null;if(generation.current===token)setBusy(false);}
  }
  async function act(action:AppointmentAction) {
    if(!selected||mutation.current===generation.current)return;
    const isReasonModal = action === "CANCEL" || action === "REJECT";
    if(isReasonModal&&reason.trim().length<3){
      setCancelModalError(action === "REJECT" ? "Nhập lý do từ chối lịch (ít nhất 3 ký tự)" : "Nhập lý do hủy lịch (ít nhất 3 ký tự)");
      return;
    }
    const token=generation.current;mutation.current=token;setBusy(true);setError("");
    if (isReasonModal) setCancelModalError("");
    try {const a=await api.actOnAppointment(selected.id,{action,version:selected.version,requestKey:key(JSON.stringify([selected.id,action,selected.version,reason])),reason:reason.trim()||undefined});
      if(generation.current===token){setSelected(a);retry.current=null;if(isReasonModal){setReasonModalAction(null);setReason("");setCancelModalError("");}}}
    catch(e){if(generation.current===token){const msg=e instanceof Error?e.message:"Không thể cập nhật lịch";if(isReasonModal)setCancelModalError(msg);else setError(msg);}}
    finally{if(mutation.current===token)mutation.current=null;if(generation.current===token)setBusy(false);}
  }
  actRef.current = act;
  async function disputeWithReason(disputeReason: string) {
    if (!selected || mutation.current === generation.current) return;
    const trimmed = disputeReason.trim();
    const token = generation.current;
    mutation.current = token;
    setBusy(true);
    setError("");
    try {
      const a = await api.actOnAppointment(selected.id, {
        action: "DISPUTE",
        version: selected.version,
        requestKey: key(JSON.stringify([selected.id, "DISPUTE", selected.version, trimmed])),
        reason: trimmed
      });
      if (generation.current === token) {
        setSelected(a);
        retry.current = null;
      }
    } catch (e) {
      if (generation.current === token) setError(e instanceof Error ? e.message : "Không thể gửi yêu cầu đối soát");
      throw e;
    } finally {
      if (mutation.current === token) mutation.current = null;
      if (generation.current === token) setBusy(false);
    }
  }
  return <section className={`workflow-page appointments-page${embedded ? " appointments-page--embedded" : ""}`} aria-busy={busy}>
    {!embedded && (
      <header className="workflow-heading">
        <h1><CalendarDays/> Lịch hẹn trả đồ</h1>
        <div>
          {canAcceptReject && (
            <>
              <button type="button" className="appointment-accept-header-btn" disabled={busy} onClick={() => void act("ACCEPT")}>
                <CheckCircle2 size={16} /> Chấp nhận lịch
              </button>
              <button type="button" className="appointment-cancel-header-btn" disabled={busy} onClick={() => openReasonModal("REJECT")}>
                <XCircle size={16} /> Từ chối lịch
              </button>
            </>
          )}
          {canCancel && (
            <button type="button" className="appointment-cancel-header-btn" disabled={busy} onClick={() => openReasonModal("CANCEL")}>
              <XCircle size={16} /> Hủy cuộc hẹn
            </button>
          )}
          <Link to="/appointments">Tất cả lịch</Link>
        </div>
      </header>
    )}
    {error&&<p className="workflow-error" role="alert">{error}</p>}
    {loading?<p role="status">Đang tải lịch hẹn...</p>:selected?<>
      {embedded && !canPropose && <p role="status">Vật phẩm đang chuyển sang kho. Lịch hẹn trực tiếp chỉ được xem; việc tiếp nhận và trả đồ sẽ do Staff xử lý.</p>}
      <section className="appointment-overview" aria-label="Thông tin lịch hẹn">
        <AppointmentImage appointment={selected} />
        <div className="appointment-overview__content">
          <span className={`workflow-status appointment-status appointment-status--${selected.status.toLowerCase()}`}>{appointmentStatus[selected.status]}</span>
          <h2>{selected.title}</h2>
          <AppointmentSchedule proposedAt={selected.proposedAt} />
          <p className="appointment-location"><MapPin size={18} /><span>{selected.location ?? "Chưa ghi nhận điểm hẹn"}</span></p>
          {!embedded && <Link className="appointment-conversation" to={`/claims/${selected.claimId}`}><MessageCircle size={18} /> Mở cuộc trao đổi <ArrowRight size={16} /></Link>}
        </div>
      </section>
      {selected.custodyAuthorized&&<p>Staff đã hoàn tất trả đồ tại quầy. Lịch này không dùng xác nhận bàn giao trực tiếp.</p>}
      {selected.version===0&&!selected.custodyAuthorized&&<p className="workflow-error" role="status">Đây là lịch sử cũ, chỉ có thể xem. Cần quản trị đối soát trước khi dùng quy trình xác nhận bàn giao mới; hệ thống không tự chuyển đổi xác nhận cũ.</p>}
      <p><Link to={`/reports?targetType=HANDOVER&targetId=${selected.id}`}>Báo cáo vấn đề bàn giao</Link></p>
      {(selected.finderResponse==="DISPUTED"||selected.ownerResponse==="DISPUTED")&&<p className="workflow-error" role="alert">Hai bên cần đối soát. Vật phẩm chưa được đánh dấu đã trả. Chỉ xác nhận lại sau khi đã kiểm tra và thống nhất.</p>}
      {selected.noShowUserId&&<p role="status">Một bên báo người còn lại không đến. Đây là ghi nhận một phía, không tự động xử phạt hay xác nhận đã trả.</p>}
      {!selected.custodyAuthorized && selected.version > 0 && (
        <DirectHandoverMinutesPanel
          appointment={selected}
          userId={user?.id}
          occurred={Boolean(occurred)}
          busy={busy}
          refreshSignal={minutesRefreshSignal}
          onBusyChange={setBusy}
          onAppointmentUpdated={setSelected}
          onDispute={disputeWithReason}
        />
      )}
      {!ended && !selected.custodyAuthorized && selected.version > 0 && selected.status === "ACCEPTED" && (
        <div className="workflow-actions">
          <button disabled={busy || !occurred || clock < new Date(selected.proposedAt).getTime() + 900000 || selected.finderResponse !== "PENDING" || selected.ownerResponse !== "PENDING"} onClick={() => void act("NO_SHOW")}>
            <XCircle /> Báo bên còn lại không đến
          </button>
        </div>
      )}
      <h2>Nhật ký lịch hẹn</h2><ol className="workflow-timeline">{selected.events.map(e=><li key={e.id}><strong>{eventLabel[e.action]??e.action}</strong><time>{displayTime(e.createdAt)}</time>{e.note&&<p>{e.note}</p>}</li>)}</ol>
      {ended&&selected.status!=="COMPLETED"&&(!embedded||canPropose)&&(embedded ? <button type="button" onClick={()=>{setProposingNew(true);setItems([]);setSelected(null);onSelect();}}>Đề xuất lịch khác</button> : <Link to={`/appointments?claimId=${selected.claimId}`}>Đề xuất lịch khác</Link>)}
    </>:<>
      {!canPropose && <p role="status">Vật phẩm đang chuyển sang kho. Lịch hẹn trực tiếp chỉ được xem; việc tiếp nhận và trả đồ sẽ do Staff xử lý.</p>}
      {claimId&&canPropose&&!items.some(a=>["PENDING","ACCEPTED","RESCHEDULED"].includes(a.status))&&<form className="workflow-proposal" onSubmit={e=>void create(e)}><h2>Đề xuất lịch mới</h2>
        <label>Thời gian hẹn<IncidentDateTimeField required type="datetime-local" min={formatLocalDatetimeInput()} value={date} disabled={busy} onChange={e=>setDate(e.target.value)}/></label>
        <fieldset className="appointment-location-choice" disabled={busy}><legend>Địa điểm</legend>
          <label><input type="radio" name="appointment-location" checked={locationMode==="point"} onChange={()=>setLocationMode("point")}/> Điểm bàn giao</label>
          <label><input type="radio" name="appointment-location" checked={locationMode==="custom"} onChange={()=>setLocationMode("custom")}/> Địa điểm riêng</label>
        </fieldset>
        {locationMode==="point" ? <label>Điểm hẹn<select required value={point} disabled={busy} onChange={e=>setPoint(e.target.value)}><option value="">Chọn điểm hẹn</option>{points.map(p=><option key={p.id} value={p.id}>{p.name} · {p.address}</option>)}</select></label>
          : <label>Địa điểm hẹn riêng<input required minLength={3} maxLength={255} value={customLocation} disabled={busy} placeholder="Ví dụ: Sảnh thư viện, cổng chính" onChange={e=>setCustomLocation(e.target.value)}/></label>}
        <button type="submit" disabled={busy}><CalendarDays/> Gửi đề xuất</button></form>}
      {!embedded && <>
        {!error && <p className="appointment-list-count">{total} lịch hẹn</p>}
        {items.length ? <ul className="appointment-list">{items.map(a => <li key={a.id}>
          <article className="appointment-card">
            <AppointmentImage appointment={a} />
            <div className="appointment-card__body">
              <div className="appointment-card__meta"><span className={`workflow-status appointment-status appointment-status--${a.status.toLowerCase()}`}>{appointmentStatus[a.status]}</span>
                <span className="appointment-channel">{a.custodyAuthorized ? <PackageCheck size={15} /> : <UserRound size={15} />}{a.custodyAuthorized ? "Tại kho" : "Trực tiếp"}</span></div>
              <h2><Link to={`/appointments/${a.id}`}>{a.title}</Link></h2>
              <AppointmentSchedule proposedAt={a.proposedAt} />
              <p className="appointment-location"><MapPin size={17} /><span>{a.location ?? "Chưa ghi nhận điểm hẹn"}</span></p>
              {a.handoverMinutes && (
                <p className="appointment-minutes-chip">
                  <FileText size={14} />
                  <span>Biên bản {a.handoverMinutes.documentNumber}</span>
                </p>
              )}
            </div>
            <footer className="appointment-card__footer"><span>{a.finderId === user?.id ? "Bạn là người nhặt" : "Bạn là người mất"}</span>
              <Link to={`/appointments/${a.id}`} aria-label={`Xem lịch hẹn ${a.title}`}>Xem lịch hẹn <ArrowRight size={16} /></Link></footer>
          </article>
        </li>)}</ul> : !error && <div className="appointment-empty"><CalendarDays size={36} /><h2>Chưa có lịch hẹn</h2></div>}
        <div className="workflow-pagination"><button aria-label="Trang trước" disabled={page===1||busy} onClick={()=>setPage(p=>p-1)}><ChevronLeft/></button><span>Trang {page} · {total} lịch</span><button aria-label="Trang sau" disabled={page*20>=total||busy} onClick={()=>setPage(p=>p+1)}><ChevronRight/></button></div>
      </>}
    </>}
    {reasonModalAction && (canCancel || canAcceptReject) && createPortal(
      <div
        className="custody-modal-overlay custody-modal-overlay--nested"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) {
            setReasonModalAction(null);
            setCancelModalError("");
          }
        }}
      >
        <AccessibleDialog
          className="custody-modal appointment-cancel-dialog"
          aria-labelledby="appointment-cancel-modal-title"
          busy={busy}
          onDismiss={() => {
            if (!busy) {
              setReasonModalAction(null);
              setCancelModalError("");
            }
          }}
        >
          <header className="appointment-cancel-dialog__header">
            <h3 id="appointment-cancel-modal-title">
              <XCircle size={20} />
              {reasonModalAction === "REJECT" ? "Từ chối lịch hẹn trả đồ" : "Hủy cuộc hẹn trả đồ"}
            </h3>
            <button
              type="button"
              className="appointment-cancel-dialog__close"
              title="Đóng"
              aria-label="Đóng hộp thoại lý do"
              disabled={busy}
              onClick={() => {
                setReasonModalAction(null);
                setCancelModalError("");
              }}
            >
              <X size={18} />
            </button>
          </header>
          <form
            className="appointment-cancel-dialog__form"
            onSubmit={(event) => {
              event.preventDefault();
              void act(reasonModalAction);
            }}
          >
            <p className="appointment-cancel-dialog__hint">
              {reasonModalAction === "REJECT"
                ? "Vui lòng nhập lý do từ chối lịch hẹn để thông báo cho bên còn lại và đề xuất lịch khác nếu cần."
                : "Vui lòng nhập lý do hủy lịch hẹn để thông báo cho bên còn lại và lưu vào nhật ký đối soát."}
            </p>
            <label className="workflow-note" htmlFor="appointment-cancel-reason">
              <span>{reasonModalAction === "REJECT" ? "Lý do từ chối / ghi chú lịch hẹn" : "Lý do hủy / ghi chú lịch hẹn"} <span className="required-star">*</span></span>
              <textarea
                id="appointment-cancel-reason"
                value={reason}
                rows={3}
                maxLength={500}
                disabled={busy}
                aria-invalid={Boolean(cancelModalError)}
                placeholder="Ví dụ: Không sắp xếp được thời gian, muốn hẹn lại giờ khác hoặc bàn giao tại quầy Staff..."
                onChange={(event) => {
                  const next = event.target.value;
                  setReason(next);
                  if (cancelModalError && next.trim().length >= 3) setCancelModalError("");
                }}
              />
            </label>
            {cancelModalError && <p className="workflow-error" role="alert">{cancelModalError}</p>}
            <div className="appointment-cancel-dialog__actions">
              <button
                type="button"
                className="appointment-cancel-dialog__dismiss"
                disabled={busy}
                onClick={() => {
                  setReasonModalAction(null);
                  setCancelModalError("");
                }}
              >
                Quay lại
              </button>
              <button type="submit" className="appointment-cancel-dialog__confirm" disabled={busy}>
                <XCircle size={16} />
                {busy
                  ? reasonModalAction === "REJECT" ? "Đang từ chối..." : "Đang hủy lịch..."
                  : reasonModalAction === "REJECT" ? "Xác nhận từ chối lịch" : "Xác nhận hủy cuộc hẹn"}
              </button>
            </div>
          </form>
        </AccessibleDialog>
      </div>,
      document.body
    )}
  </section>;
}
