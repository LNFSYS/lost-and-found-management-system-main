import { AlertTriangle, CheckCircle2, FileCheck2, FileText, ImagePlus, LoaderCircle, Printer, Save, ShieldAlert, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { buildDamageConditionNote, cleanAutoConditionNotes, DamageInspectionReport } from "./damage-inspection-report";
import { DirectHandoverReceiptModal } from "./direct-handover-receipt-modal";
import { api, ApiError, type DamageAnalysisResult } from "../services/api";
import {
  displayTime,
  minutesStatusLabel,
  type Appointment,
  type HandoverMinutesResponse
} from "../services/workflow-types";

interface DirectHandoverMinutesPanelProps {
  appointment: Appointment;
  userId?: string;
  occurred: boolean;
  busy: boolean;
  refreshSignal?: number;
  onBusyChange: (busy: boolean) => void;
  onAppointmentUpdated: (appointment: Appointment) => void;
  onDispute: (reason: string) => Promise<void>;
}

type MinutesFieldKey =
  | "itemTitle"
  | "itemQuantity"
  | "handoverLocation"
  | "conditionNotes"
  | "finderFullName"
  | "finderPhone"
  | "finderCccd"
  | "ownerFullName"
  | "ownerPhone"
  | "ownerCccd"
  | "checked"
  | "disputeNote";

function isValidCccd(value: string) {
  return /^\d{12}$/.test(value.replace(/[\s.-]+/g, "").trim());
}

function validateMinutesField(field: MinutesFieldKey, value: string | boolean): string {
  if (field === "checked") {
    return value ? "" : "Hãy tick ô xác nhận đã trực tiếp kiểm tra vật phẩm và cam kết thông tin trên biên bản.";
  }
  const text = String(value);
  switch (field) {
    case "itemTitle":
      return text.trim().length < 2 ? "Vui lòng nhập tên tài sản bàn giao (ít nhất 2 ký tự)." : "";
    case "itemQuantity": {
      const qty = Number(text);
      return !Number.isInteger(qty) || qty < 1 || qty > 99 ? "Số lượng tài sản phải từ 1 đến 99." : "";
    }
    case "handoverLocation":
      return text.trim().length < 3 ? "Vui lòng nhập địa điểm bàn giao (ít nhất 3 ký tự)." : "";
    case "conditionNotes":
      return text.trim().length < 5 ? "Vui lòng mô tả tình trạng thực tế khi bàn giao (ít nhất 5 ký tự)." : "";
    case "finderFullName":
      return text.trim().length < 2 ? "Vui lòng nhập họ và tên người nhặt." : "";
    case "finderPhone":
      return text.trim().length < 9 ? "Vui lòng nhập số điện thoại hợp lệ của người nhặt." : "";
    case "finderCccd":
      return !isValidCccd(text) ? "Số CCCD của người nhặt phải gồm đúng 12 chữ số." : "";
    case "ownerFullName":
      return text.trim().length < 2 ? "Vui lòng nhập họ và tên người nhận." : "";
    case "ownerPhone":
      return text.trim().length < 9 ? "Vui lòng nhập số điện thoại hợp lệ của người nhận." : "";
    case "ownerCccd":
      return !isValidCccd(text) ? "Số CCCD của người nhận phải gồm đúng 12 chữ số." : "";
    case "disputeNote":
      return text.trim().length < 3 ? "Vui lòng nhập lý do chưa khớp hoặc nội dung cần người nhặt chỉnh sửa (ít nhất 3 ký tự)." : "";
  }
}

export function DirectHandoverMinutesPanel({
  appointment,
  userId,
  occurred,
  busy,
  refreshSignal = 0,
  onBusyChange,
  onAppointmentUpdated,
  onDispute
}: DirectHandoverMinutesPanelProps) {
  const [data, setData] = useState<HandoverMinutesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<MinutesFieldKey, string>>>({});
  const [notice, setNotice] = useState("");
  const [showReceipt, setShowReceipt] = useState(false);
  const [editingRevision, setEditingRevision] = useState(false);

  // Finder fields
  const [itemTitle, setItemTitle] = useState("");
  const [itemQuantity, setItemQuantity] = useState("1");
  const [accessories, setAccessories] = useState("");
  const [conditionNotes, setConditionNotes] = useState("");
  const [handoverLocation, setHandoverLocation] = useState("");
  const [finderFullName, setFinderFullName] = useState("");
  const [finderPhone, setFinderPhone] = useState("");
  const [finderCccd, setFinderCccd] = useState("");

  // Owner fields
  const [ownerFullName, setOwnerFullName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [ownerCccd, setOwnerCccd] = useState("");
  const [disputeNote, setDisputeNote] = useState("");

  const [checked, setChecked] = useState(false);
  const [scanPhoto, setScanPhoto] = useState<{ file: File; previewUrl: string } | null>(null);
  const [scanningDamage, setScanningDamage] = useState(false);
  const [dragOverScan, setDragOverScan] = useState(false);
  const [damageInspection, setDamageInspection] = useState<DamageAnalysisResult | null>(null);
  const [showDamagePreview, setShowDamagePreview] = useState(false);
  const scanInputRef = useRef<HTMLInputElement>(null);
  const scanTokenRef = useRef(0);
  const lastAutoConditionNote = useRef("");
  const confirmRetry = useRef<{ fingerprint: string; key: string } | null>(null);
  const hydratedKey = useRef<string>("");
  const dirtyFinderRef = useRef(false);
  const dirtyOwnerRef = useRef(false);
  const loadedAppointmentIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (scanPhoto?.previewUrl) URL.revokeObjectURL(scanPhoto.previewUrl);
    };
  }, [scanPhoto?.previewUrl]);

  useEffect(() => {
    return () => {
      scanTokenRef.current++;
    };
  }, []);

  function hydrateForm(res: HandoverMinutesResponse, force = false) {
    const m = res.minutes;
    const nextKey = `${res.appointmentId}:${m?.version ?? 0}:${appointment.version}`;
    if (!force && hydratedKey.current === nextKey) return;
    hydratedKey.current = nextKey;

    if (force || !dirtyFinderRef.current) {
      setItemTitle(m?.itemTitle || res.prefill.itemTitle || appointment.title);
      setItemQuantity(String(m?.itemQuantity ?? 1));
      setAccessories(m?.accessories ?? "");
      setConditionNotes(m?.conditionNotes ?? "");
      setHandoverLocation(m?.handoverLocation || res.prefill.handoverLocation || appointment.location || "");
      setFinderFullName(m?.finder.fullName || res.prefill.finderFullName || "");
      setFinderPhone(m?.finder.phone || res.prefill.finderPhone || "");
      setFinderCccd(m?.finder.cccd ?? "");
    }

    if (force || !dirtyOwnerRef.current) {
      setOwnerFullName(m?.owner.fullName || res.prefill.ownerFullName || "");
      setOwnerPhone(m?.owner.phone || res.prefill.ownerPhone || "");
      setOwnerCccd(m?.owner.cccd ?? "");
    }
    if (force) setFieldErrors({});
  }

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const needsInitialLoad = loadedAppointmentIdRef.current !== appointment.id;
    if (needsInitialLoad) {
      dirtyFinderRef.current = false;
      dirtyOwnerRef.current = false;
      hydratedKey.current = "";
      setLoading(true);
      setLoadError("");
    }
    void api.getAppointmentMinutes(appointment.id, controller.signal)
      .then((res) => {
        if (!active) return;
        const wasInitial = loadedAppointmentIdRef.current !== appointment.id;
        loadedAppointmentIdRef.current = appointment.id;
        setData(prev => (prev && JSON.stringify(prev) === JSON.stringify(res) ? prev : res));
        hydrateForm(res, wasInitial);
        setLoadError("");
        setLoading(false);
      })
      .catch((err) => {
        if (!active || controller.signal.aborted) return;
        if (loadedAppointmentIdRef.current !== appointment.id) {
          setLoadError(err instanceof Error ? err.message : "Không thể tải biên bản bàn giao");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [appointment.id, appointment.version, refreshSignal]);

  if (appointment.custodyAuthorized) return null;

  const isFinder = appointment.finderId === userId;
  const minutes = data?.minutes ?? null;
  const finderFilled = Boolean(minutes?.finder.fullName && minutes?.finder.phone && minutes?.finder.cccdMasked);
  const ownerFilled = Boolean(minutes?.owner.fullName && minutes?.owner.phone && minutes?.owner.cccdMasked);
  const bothFilled = finderFilled && ownerFilled;
  const finderDone = Boolean(minutes?.finder.confirmedAt && appointment.finderResponse === "CONFIRMED");
  const ownerDone = Boolean(minutes?.owner.confirmedAt && appointment.ownerResponse === "CONFIRMED");
  const isCompleted = appointment.status === "COMPLETED" || minutes?.status === "CONFIRMED";
  const isEnded = ["COMPLETED", "CANCELLED", "REJECTED"].includes(appointment.status);

  function setFieldValue(field: MinutesFieldKey, value: string | boolean, setter: (v: never) => void) {
    if (["itemTitle", "itemQuantity", "accessories", "conditionNotes", "handoverLocation", "finderFullName", "finderPhone", "finderCccd"].includes(field)) {
      dirtyFinderRef.current = true;
    } else if (["ownerFullName", "ownerPhone", "ownerCccd"].includes(field)) {
      dirtyOwnerRef.current = true;
    }
    setter(value as never);
    if (fieldErrors[field]) {
      const nextMsg = validateMinutesField(field, value);
      setFieldErrors(prev => ({ ...prev, [field]: nextMsg || undefined }));
    }
  }

  function handleFieldBlur(field: MinutesFieldKey, value: string) {
    const nextMsg = validateMinutesField(field, value);
    setFieldErrors(prev => ({ ...prev, [field]: nextMsg || undefined }));
  }

  function renderFieldError(field: MinutesFieldKey) {
    const msg = fieldErrors[field];
    return msg ? <small className="direct-minutes-field-error" role="alert">{msg}</small> : null;
  }

  function validateFinderInputs(): Partial<Record<MinutesFieldKey, string>> {
    const pairs: Array<[MinutesFieldKey, string]> = [
      ["itemTitle", itemTitle],
      ["itemQuantity", itemQuantity],
      ["handoverLocation", handoverLocation],
      ["conditionNotes", conditionNotes],
      ["finderFullName", finderFullName],
      ["finderPhone", finderPhone],
      ["finderCccd", finderCccd]
    ];
    const next: Partial<Record<MinutesFieldKey, string>> = {};
    for (const [key, val] of pairs) {
      const msg = validateMinutesField(key, val);
      if (msg) next[key] = msg;
    }
    return next;
  }

  function validateOwnerInputs(): Partial<Record<MinutesFieldKey, string>> {
    const pairs: Array<[MinutesFieldKey, string]> = [
      ["ownerFullName", ownerFullName],
      ["ownerPhone", ownerPhone],
      ["ownerCccd", ownerCccd]
    ];
    const next: Partial<Record<MinutesFieldKey, string>> = {};
    for (const [key, val] of pairs) {
      const msg = validateMinutesField(key, val);
      if (msg) next[key] = msg;
    }
    return next;
  }

  function applyApiFieldErrors(failure: unknown) {
    if (failure instanceof ApiError && Object.keys(failure.fieldErrors).length > 0) {
      const mapped: Partial<Record<MinutesFieldKey, string>> = {};
      for (const [key, messages] of Object.entries(failure.fieldErrors)) {
        mapped[key as MinutesFieldKey] = messages.join(" ");
      }
      setFieldErrors(prev => ({ ...prev, ...mapped }));
    }
  }

  async function saveDraft() {
    const errs = isFinder ? validateFinderInputs() : validateOwnerInputs();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setActionError("");
      return;
    }
    setFieldErrors({});
    onBusyChange(true);
    setActionError("");
    setNotice("");
    try {
      const payload = isFinder
        ? {
            itemTitle: itemTitle.trim(),
            itemQuantity: Number(itemQuantity),
            accessories: accessories.trim() || null,
            conditionNotes: conditionNotes.trim(),
            handoverLocation: handoverLocation.trim(),
            finderFullName: finderFullName.trim(),
            finderPhone: finderPhone.trim(),
            finderCccd: finderCccd.trim(),
            version: appointment.version
          }
        : {
            ownerFullName: ownerFullName.trim(),
            ownerPhone: ownerPhone.trim(),
            ownerCccd: ownerCccd.trim(),
            version: appointment.version
          };
      const updated = await api.saveAppointmentMinutesDraft(appointment.id, payload);
      if (isFinder) dirtyFinderRef.current = false;
      else dirtyOwnerRef.current = false;
      setData(updated);
      hydrateForm(updated, true);
      setEditingRevision(false);
      const nextOwnerFilled = Boolean(updated.minutes?.owner.fullName && updated.minutes?.owner.cccdMasked);
      setNotice(
        isFinder
          ? nextOwnerFilled
            ? "Đã lưu thông tin biên bản. Cả hai bên đã điền đủ thông tin và có thể ký xác nhận khi gặp mặt."
            : "Đã lập thông tin biên bản (chưa ký). Hãy chờ người mất điền thông tin Bên nhận xong rồi hai bên cùng ký xác nhận."
          : "Đã lưu thông tin Bên nhận vào biên bản (chưa ký). Hai bên đã điền đủ thông tin và có thể ký xác nhận khi bàn giao đồ."
      );
      const refreshedAppt = await api.getAppointment(appointment.id);
      onAppointmentUpdated(refreshedAppt);
    } catch (failure) {
      applyApiFieldErrors(failure);
      setActionError(failure instanceof Error ? failure.message : "Không thể lưu thông tin biên bản");
    } finally {
      onBusyChange(false);
    }
  }

  async function submitConfirmation() {
    if (!bothFilled) {
      setActionError("Cả người nhặt và người mất cần điền đầy đủ thông tin vào biên bản trước khi ký xác nhận.");
      return;
    }
    const checkedErr = validateMinutesField("checked", checked);
    if (checkedErr) {
      setFieldErrors(prev => ({ ...prev, checked: checkedErr }));
      setActionError("");
      return;
    }
    setFieldErrors(prev => ({ ...prev, checked: undefined }));

    const payload = {
      version: appointment.version,
      physicallyChecked: true
    };

    const fingerprint = JSON.stringify([appointment.id, userId, payload, minutes?.version ?? 0]);
    if (confirmRetry.current?.fingerprint !== fingerprint) {
      confirmRetry.current = { fingerprint, key: crypto.randomUUID() };
    }

    onBusyChange(true);
    setActionError("");
    setNotice("");
    try {
      const result = await api.confirmAppointmentMinutes(appointment.id, {
        ...payload,
        requestKey: confirmRetry.current.key
      });
      confirmRetry.current = null;
      dirtyFinderRef.current = false;
      dirtyOwnerRef.current = false;
      setData(result.minutes);
      hydrateForm(result.minutes, true);
      setChecked(false);
      setEditingRevision(false);
      onAppointmentUpdated(result.appointment);
      setNotice(
        result.appointment.status === "COMPLETED"
          ? "Hai bên đã ký xác nhận hoàn tất biên bản bàn giao! Bạn có thể xem và in biên bản A4."
          : isFinder
            ? "Bạn đã ký xác nhận đã giao đồ. Đang chờ người mất ký xác nhận đã nhận đồ."
            : "Bạn đã ký xác nhận đã nhận đồ. Đang chờ người nhặt ký xác nhận đã giao đồ."
      );
    } catch (failure) {
      applyApiFieldErrors(failure);
      setActionError(failure instanceof Error ? failure.message : "Không thể ký xác nhận biên bản bàn giao");
    } finally {
      onBusyChange(false);
    }
  }

  function isSupportedScanImage(file: File) {
    return ["image/jpeg", "image/png", "image/webp"].includes(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
  }

  async function scanImageCondition(file: File, reuseCurrent = false) {
    if (!reuseCurrent) {
      if (!isSupportedScanImage(file)) {
        setActionError("Chỉ hỗ trợ ảnh JPG, PNG hoặc WEBP để quét tình trạng.");
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setActionError("Ảnh quét vết xước vượt quá giới hạn 10 MB.");
        return;
      }
      setScanPhoto({ file, previewUrl: URL.createObjectURL(file) });
    }
    const token = ++scanTokenRef.current;
    setScanningDamage(true);
    setActionError("");
    setNotice("");
    setDamageInspection(null);
    setShowDamagePreview(false);
    try {
      const result = await api.analyzeDamageInspection(file);
      if (scanTokenRef.current !== token) return;
      const generatedNote = buildDamageConditionNote(result);
      setDamageInspection(result);
      setShowDamagePreview(true);
      dirtyFinderRef.current = true;
      setConditionNotes(prev => {
        const cleaned = cleanAutoConditionNotes(prev, lastAutoConditionNote.current);
        const nextVal = cleaned ? `${cleaned}\n${generatedNote}` : generatedNote;
        if (fieldErrors.conditionNotes) {
          const msg = validateMinutesField("conditionNotes", nextVal);
          setFieldErrors(curr => ({ ...curr, conditionNotes: msg || undefined }));
        }
        return nextVal;
      });
      lastAutoConditionNote.current = generatedNote;
      setNotice("AI đã quét xong vết xước và cập nhật vào mục Tình trạng thực tế lúc bàn giao.");
    } catch (failure) {
      if (scanTokenRef.current !== token) return;
      setActionError(failure instanceof Error ? failure.message : "Mô hình AI quét vết xước chưa phản hồi; bạn vẫn có thể tự nhập tình trạng.");
    } finally {
      if (scanTokenRef.current === token) setScanningDamage(false);
    }
  }

  function clearScanPhoto() {
    scanTokenRef.current++;
    setScanPhoto(null);
    setScanningDamage(false);
    setDamageInspection(null);
    setShowDamagePreview(false);
    if (scanInputRef.current) scanInputRef.current.value = "";
  }

  async function submitDispute() {
    const disputeErr = validateMinutesField("disputeNote", disputeNote);
    if (disputeErr) {
      setFieldErrors(prev => ({ ...prev, disputeNote: disputeErr }));
      return;
    }
    setFieldErrors(prev => ({ ...prev, disputeNote: undefined }));
    const note = disputeNote.trim();
    setActionError("");
    setNotice("");
    try {
      await onDispute(note);
      setDisputeNote("");
      setNotice("Đã gửi yêu cầu đối soát / chỉnh sửa biên bản cho người nhặt.");
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : "Không thể gửi yêu cầu đối soát");
    }
  }

  return (
    <section className="direct-minutes-card" aria-label="Biên bản bàn giao trực tiếp">
      <header className="direct-minutes-card__header">
        <div>
          <span className="direct-minutes-card__eyebrow">
            <FileCheck2 size={15} /> BIÊN BẢN BÀN GIAO TRỰC TIẾP HAI BÊN
          </span>
          <h2>{minutes ? `Biên bản số ${minutes.documentNumber}` : "Biên bản bàn giao & Xác nhận CCCD"}</h2>
        </div>
        <div className="direct-minutes-card__header-actions">
          {minutes && (
            <>
              <span className={`workflow-status direct-minutes-badge direct-minutes-badge--${minutes.status.toLowerCase()}`}>
                {minutesStatusLabel[minutes.status]}
              </span>
              <button type="button" className="direct-minutes-print-btn" onClick={() => setShowReceipt(true)}>
                <Printer size={16} /> Xem &amp; In biên bản A4
              </button>
            </>
          )}
        </div>
      </header>

      <ol className="direct-minutes-steps direct-minutes-steps--three" aria-label="Tiến độ lập biên bản và ký xác nhận">
        <li className={finderFilled ? "is-done" : appointment.status === "ACCEPTED" ? "is-active" : ""}>
          <span>1</span>
          <div>
            <strong>Bên giao lập thông tin</strong>
            <small>{finderFilled ? `Đã điền tài sản & CCCD (${minutes!.finder.cccdMasked})` : "Điền tài sản, tình trạng & CCCD Bên A"}</small>
          </div>
        </li>
        <li className={ownerFilled ? "is-done" : finderFilled ? "is-active" : ""}>
          <span>2</span>
          <div>
            <strong>Bên nhận điền thông tin</strong>
            <small>{ownerFilled ? `Đã điền thông tin & CCCD (${minutes!.owner.cccdMasked})` : "Kiểm tra biên bản & điền CCCD Bên B"}</small>
          </div>
        </li>
        <li className={isCompleted ? "is-done" : bothFilled ? "is-active" : ""}>
          <span>3</span>
          <div>
            <strong>Hai bên ký xác nhận</strong>
            <small>
              {isCompleted
                ? "Hai bên đã ký xác nhận hoàn tất"
                : bothFilled
                  ? finderDone && !ownerDone
                    ? "Người nhặt đã ký · Chờ người mất ký"
                    : !finderDone && ownerDone
                      ? "Người mất đã ký · Chờ người nhặt ký"
                      : "Đã đủ thông tin 2 bên · Chờ ký xác nhận"
                  : "Mở sau khi cả 2 bên điền thông tin"}
            </small>
          </div>
        </li>
      </ol>

      {loading && <p role="status">Đang tải thông tin biên bản...</p>}
      {loadError && <p className="workflow-error" role="alert">{loadError}</p>}
      {actionError && <p className="workflow-error" role="alert">{actionError}</p>}
      {notice && <p className="direct-minutes-notice" role="status"><CheckCircle2 size={16} /> {notice}</p>}

      {!loading && appointment.status === "PENDING" && (
        <p className="direct-minutes-hint">
          Biên bản bàn giao sẽ mở sau khi cả hai bên chấp nhận thời gian và địa điểm gặp mặt.
        </p>
      )}

      {!loading && isCompleted && minutes && (
        <div className="direct-minutes-completed">
          <div className="direct-minutes-completed__banner">
            <CheckCircle2 size={20} />
            <div>
              <strong>Biên bản đã được hai bên xác nhận hoàn tất và khóa hồ sơ</strong>
              <p>
                Bên giao: {minutes.finder.fullName} (CCCD: {minutes.finder.cccdMasked}) · Bên nhận: {minutes.owner.fullName} (CCCD: {minutes.owner.cccdMasked})
              </p>
            </div>
          </div>
          <dl className="direct-minutes-review-grid">
            <div><dt>Tài sản</dt><dd>{minutes.itemTitle} ({minutes.itemQuantity} món)</dd></div>
            <div><dt>Địa điểm</dt><dd>{minutes.handoverLocation}</dd></div>
            <div><dt>Phụ kiện kèm theo</dt><dd>{minutes.accessories || "Không có"}</dd></div>
            <div><dt>Tình trạng thực tế</dt><dd>{minutes.conditionNotes}</dd></div>
          </dl>
          <div className="direct-minutes-inline-actions">
            <button type="button" className="direct-minutes-primary-btn" onClick={() => setShowReceipt(true)}>
              <Printer size={16} /> Xem &amp; In biên bản bàn giao
            </button>
          </div>
        </div>
      )}

      {!loading && !isEnded && appointment.status === "ACCEPTED" && isFinder && (
        finderFilled && !editingRevision ? (
          <div className="direct-minutes-form">
            {minutes?.status === "DISPUTED" && (
              <div className="direct-minutes-alert" role="alert">
                <AlertTriangle size={18} />
                <div>
                  <strong>Người nhận yêu cầu đối soát / chỉnh sửa thông tin biên bản</strong>
                  {minutes.disputeReason && <p>Lý do: {minutes.disputeReason}</p>}
                </div>
              </div>
            )}

            <div className="direct-minutes-review-box">
              <h3>Thông tin biên bản ({minutes?.documentNumber})</h3>
              <dl className="direct-minutes-review-grid">
                <div><dt>Tài sản &amp; Số lượng</dt><dd>{minutes?.itemTitle} ({minutes?.itemQuantity} món)</dd></div>
                <div><dt>Địa điểm bàn giao</dt><dd>{minutes?.handoverLocation}</dd></div>
                <div><dt>Phụ kiện kèm theo</dt><dd>{minutes?.accessories || "Không có"}</dd></div>
                <div><dt>Tình trạng thực tế</dt><dd>{minutes?.conditionNotes}</dd></div>
                <div><dt>Bên giao (Người nhặt)</dt><dd>{minutes?.finder.fullName} · {minutes?.finder.phone} (CCCD: {minutes?.finder.cccd || minutes?.finder.cccdMasked})</dd></div>
                <div>
                  <dt>Bên nhận (Người mất)</dt>
                  <dd>
                    {ownerFilled
                      ? `${minutes?.owner.fullName} · ${minutes?.owner.phone} (CCCD: ${minutes?.owner.cccd || minutes?.owner.cccdMasked})`
                      : "Chưa điền (đang chờ người mất điền thông tin Bên nhận)"}
                  </dd>
                </div>
              </dl>
              <div className="direct-minutes-inline-actions">
                <button type="button" onClick={() => setShowReceipt(true)}><FileText size={16} /> Xem biên bản A4</button>
                {!finderDone && (
                  <button type="button" disabled={busy} onClick={() => setEditingRevision(true)}>Chỉnh sửa thông tin biên bản</button>
                )}
              </div>
            </div>

            {!bothFilled ? (
              <p className="direct-minutes-hint">
                Đã lập thông tin biên bản (chưa ký). Sau khi người mất điền xong họ tên, SĐT và CCCD Bên nhận, mục <strong>Ký xác nhận giao đồ</strong> sẽ mở tại đây để hai bên cùng ký lúc gặp mặt.
              </p>
            ) : !finderDone ? (
              <div className="direct-minutes-sign-box">
                <h3>Bước 3: Ký xác nhận đã giao đồ</h3>
                <div className="direct-minutes-check-block">
                  <label className="workflow-check">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={busy}
                      onChange={(e) => setFieldValue("checked", e.target.checked, setChecked)}
                    />
                    <span>Tôi đã kiểm tra lại đầy đủ thông tin hai bên trên biên bản, xác nhận đã trực tiếp bàn giao đúng tài sản cho người mất và chịu trách nhiệm về chữ ký này.</span>
                  </label>
                  {renderFieldError("checked")}
                </div>
                <div className="direct-minutes-inline-actions">
                  <button type="button" className="direct-minutes-primary-btn" disabled={busy || !checked} onClick={() => void submitConfirmation()}>
                    <CheckCircle2 size={16} /> Ký xác nhận đã giao đồ
                  </button>
                </div>
              </div>
            ) : (
              <div className="direct-minutes-waiting-box">
                <p>
                  <strong>Bạn đã ký xác nhận đã giao đồ lúc {displayTime(minutes!.finder.confirmedAt!)}.</strong> Đang chờ người mất ký xác nhận đã nhận đồ để hoàn tất và khóa biên bản.
                </p>
                {!ownerDone && (
                  <div className="direct-minutes-inline-actions">
                    <button type="button" disabled={busy} onClick={() => setEditingRevision(true)}>Chỉnh sửa lại thông tin</button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <form className="direct-minutes-form" noValidate onSubmit={(e) => { e.preventDefault(); void saveDraft(); }}>
            {minutes?.status === "DISPUTED" && (
              <div className="direct-minutes-alert" role="alert">
                <AlertTriangle size={18} />
                <div>
                  <strong>Người nhận yêu cầu đối soát / chỉnh sửa biên bản</strong>
                  {minutes.disputeReason && <p>Lý do: {minutes.disputeReason}</p>}
                </div>
              </div>
            )}

            <div className="direct-minutes-form__grid">
              <label>
                <span>Tên tài sản bàn giao <strong>*</strong></span>
                <input
                  required
                  maxLength={255}
                  value={itemTitle}
                  disabled={busy}
                  aria-invalid={Boolean(fieldErrors.itemTitle)}
                  onChange={(e) => setFieldValue("itemTitle", e.target.value, setItemTitle)}
                  onBlur={(e) => handleFieldBlur("itemTitle", e.target.value)}
                />
                {renderFieldError("itemTitle")}
              </label>
              <label>
                <span>Số lượng <strong>*</strong></span>
                <input
                  required
                  type="number"
                  min={1}
                  max={99}
                  value={itemQuantity}
                  disabled={busy}
                  aria-invalid={Boolean(fieldErrors.itemQuantity)}
                  onChange={(e) => setFieldValue("itemQuantity", e.target.value, setItemQuantity)}
                  onBlur={(e) => handleFieldBlur("itemQuantity", e.target.value)}
                />
                {renderFieldError("itemQuantity")}
              </label>
              <label>
                <span>Địa điểm bàn giao thực tế <strong>*</strong></span>
                <input
                  required
                  maxLength={255}
                  value={handoverLocation}
                  disabled={busy}
                  aria-invalid={Boolean(fieldErrors.handoverLocation)}
                  onChange={(e) => setFieldValue("handoverLocation", e.target.value, setHandoverLocation)}
                  onBlur={(e) => handleFieldBlur("handoverLocation", e.target.value)}
                />
                {renderFieldError("handoverLocation")}
              </label>
              <label>
                <span>Phụ kiện kèm theo</span>
                <input maxLength={500} value={accessories} disabled={busy} placeholder="Ví dụ: Dây sạc, móc khóa, thẻ bên trong..." onChange={(e) => { dirtyFinderRef.current = true; setAccessories(e.target.value); }} />
              </label>
              <div className="direct-minutes-scan-box is-full">
                <div className="direct-minutes-scan-box__header">
                  <div>
                    <strong><Sparkles size={15} /> AI Quét vết xước &amp; tình trạng tài sản</strong>
                    <small>Đưa ảnh tài sản vào để hệ thống tự động nhận diện vết trầy xước, nứt, móp và điền tình trạng thực tế.</small>
                  </div>
                  <input
                    ref={scanInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy || scanningDamage}
                    className="direct-minutes-scan-input"
                    aria-label="Chọn ảnh tài sản để AI quét vết xước"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) void scanImageCondition(file);
                    }}
                  />
                </div>

                {!scanPhoto ? (
                  <button
                    type="button"
                    className={`direct-minutes-scan-dropzone${dragOverScan ? " is-dragover" : ""}`}
                    disabled={busy || scanningDamage}
                    onClick={() => scanInputRef.current?.click()}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (!busy && !scanningDamage) setDragOverScan(true);
                    }}
                    onDragLeave={() => setDragOverScan(false)}
                    onDrop={(event) => {
                      event.preventDefault();
                      setDragOverScan(false);
                      if (busy || scanningDamage) return;
                      const file = event.dataTransfer.files?.[0];
                      if (file) void scanImageCondition(file);
                    }}
                  >
                    <ImagePlus size={20} />
                    <span>Chọn hoặc kéo thả ảnh vật phẩm vào đây để quét tình trạng ngay</span>
                    <small>Hỗ trợ JPG, PNG, WEBP (tối đa 10 MB)</small>
                  </button>
                ) : (
                  <div className="direct-minutes-scan-preview">
                    <img src={scanPhoto.previewUrl} alt="Ảnh đưa vào quét vết xước" />
                    <div className="direct-minutes-scan-preview__meta">
                      <strong>{scanPhoto.file.name}</strong>
                      <span>{(scanPhoto.file.size / 1024).toFixed(0)} KB</span>
                      <div className="direct-minutes-inline-actions">
                        <button type="button" disabled={busy || scanningDamage} onClick={() => scanInputRef.current?.click()}>
                          <ImagePlus size={14} /> Đổi ảnh khác
                        </button>
                        <button type="button" disabled={busy || scanningDamage} onClick={() => void scanImageCondition(scanPhoto.file, true)}>
                          <Sparkles size={14} /> Quét lại
                        </button>
                        <button type="button" disabled={busy || scanningDamage} onClick={clearScanPhoto}>
                          <Trash2 size={14} /> Xóa ảnh
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {scanningDamage && (
                  <p className="direct-minutes-scan-status" role="status">
                    <LoaderCircle size={15} className="spin-icon" /> Đang chạy mô hình AI quét vết xước và đánh giá tình trạng...
                  </p>
                )}

                {damageInspection && (
                  <DamageInspectionReport
                    result={damageInspection}
                    updatedFieldLabel="Tình trạng thực tế lúc bàn giao"
                    showPreview={showDamagePreview}
                    onTogglePreview={() => setShowDamagePreview(prev => !prev)}
                  />
                )}
              </div>

              <label className="is-full">
                <span>Tình trạng thực tế lúc bàn giao <strong>*</strong></span>
                <textarea
                  required
                  rows={2}
                  maxLength={2000}
                  value={conditionNotes}
                  disabled={busy}
                  aria-invalid={Boolean(fieldErrors.conditionNotes)}
                  placeholder="Ví dụ: Nguyên vẹn, màn hình không trầy xước, hoạt động bình thường..."
                  onChange={(e) => setFieldValue("conditionNotes", e.target.value, setConditionNotes)}
                  onBlur={(e) => handleFieldBlur("conditionNotes", e.target.value)}
                />
                {renderFieldError("conditionNotes")}
              </label>
            </div>

            <fieldset className="direct-minutes-party-fieldset" disabled={busy}>
              <legend>Thông tin Bên A (Người nhặt được)</legend>
              <div className="direct-minutes-form__grid direct-minutes-form__grid--three">
                <label>
                  <span>Họ và tên <strong>*</strong></span>
                  <input
                    required
                    maxLength={160}
                    value={finderFullName}
                    aria-invalid={Boolean(fieldErrors.finderFullName)}
                    onChange={(e) => setFieldValue("finderFullName", e.target.value, setFinderFullName)}
                    onBlur={(e) => handleFieldBlur("finderFullName", e.target.value)}
                  />
                  {renderFieldError("finderFullName")}
                </label>
                <label>
                  <span>Số điện thoại <strong>*</strong></span>
                  <input
                    required
                    maxLength={20}
                    value={finderPhone}
                    aria-invalid={Boolean(fieldErrors.finderPhone)}
                    onChange={(e) => setFieldValue("finderPhone", e.target.value, setFinderPhone)}
                    onBlur={(e) => handleFieldBlur("finderPhone", e.target.value)}
                  />
                  {renderFieldError("finderPhone")}
                </label>
                <label>
                  <span>Số CCCD (12 chữ số) <strong>*</strong></span>
                  <input
                    required
                    inputMode="numeric"
                    maxLength={20}
                    value={finderCccd}
                    aria-invalid={Boolean(fieldErrors.finderCccd)}
                    placeholder="048203001234"
                    onChange={(e) => setFieldValue("finderCccd", e.target.value, setFinderCccd)}
                    onBlur={(e) => handleFieldBlur("finderCccd", e.target.value)}
                  />
                  {renderFieldError("finderCccd")}
                </label>
              </div>
              <small className="direct-minutes-privacy-note">
                Số CCCD được mã hóa lưu trữ an toàn theo Nghị định 13/2023/NĐ-CP và chỉ dùng để đối chiếu giao nhận trên biên bản.
              </small>
            </fieldset>

            <div className="direct-minutes-inline-actions">
              <button type="submit" className="direct-minutes-save-btn" disabled={busy || scanningDamage}>
                <Save size={16} /> {finderFilled ? "Lưu cập nhật thông tin biên bản" : "Lập thông tin biên bản (chưa ký)"}
              </button>
              {editingRevision && (
                <button type="button" disabled={busy || scanningDamage} onClick={() => setEditingRevision(false)}>Hủy chỉnh sửa</button>
              )}
            </div>
          </form>
        )
      )}

      {!loading && !isEnded && appointment.status === "ACCEPTED" && !isFinder && (
        !finderFilled ? (
          <div className="direct-minutes-waiting-box">
            <p>
              <strong>Đang chờ người nhặt lập thông tin biên bản</strong> (tên tài sản, tình trạng thực tế và thông tin Bên giao). Sau khi người nhặt lưu thông tin, bạn sẽ điền thông tin Bên nhận rồi hai bên cùng ký xác nhận.
            </p>
          </div>
        ) : !ownerFilled || editingRevision ? (
          <form className="direct-minutes-form" noValidate onSubmit={(e) => { e.preventDefault(); void saveDraft(); }}>
            <div className="direct-minutes-review-box">
              <h3>Thông tin biên bản do người nhặt lập ({minutes?.documentNumber})</h3>
              <dl className="direct-minutes-review-grid">
                <div><dt>Bên giao (Người nhặt)</dt><dd>{minutes?.finder.fullName} · {minutes?.finder.phone}</dd></div>
                <div><dt>CCCD Bên giao</dt><dd><strong>{minutes?.finder.cccd || minutes?.finder.cccdMasked}</strong></dd></div>
                <div><dt>Tên tài sản &amp; Số lượng</dt><dd>{minutes?.itemTitle} ({minutes?.itemQuantity} món)</dd></div>
                <div><dt>Địa điểm bàn giao</dt><dd>{minutes?.handoverLocation}</dd></div>
                <div><dt>Phụ kiện kèm theo</dt><dd>{minutes?.accessories || "Không có"}</dd></div>
                <div><dt>Tình trạng thực tế</dt><dd>{minutes?.conditionNotes}</dd></div>
              </dl>
            </div>

            <fieldset className="direct-minutes-party-fieldset" disabled={busy}>
              <legend>Bước 2: Điền thông tin Bên B (Người mất / Người nhận tài sản)</legend>
              <div className="direct-minutes-form__grid direct-minutes-form__grid--three">
                <label>
                  <span>Họ và tên người nhận <strong>*</strong></span>
                  <input
                    required
                    maxLength={160}
                    value={ownerFullName}
                    aria-invalid={Boolean(fieldErrors.ownerFullName)}
                    onChange={(e) => setFieldValue("ownerFullName", e.target.value, setOwnerFullName)}
                    onBlur={(e) => handleFieldBlur("ownerFullName", e.target.value)}
                  />
                  {renderFieldError("ownerFullName")}
                </label>
                <label>
                  <span>Số điện thoại <strong>*</strong></span>
                  <input
                    required
                    maxLength={20}
                    value={ownerPhone}
                    aria-invalid={Boolean(fieldErrors.ownerPhone)}
                    onChange={(e) => setFieldValue("ownerPhone", e.target.value, setOwnerPhone)}
                    onBlur={(e) => handleFieldBlur("ownerPhone", e.target.value)}
                  />
                  {renderFieldError("ownerPhone")}
                </label>
                <label>
                  <span>Số CCCD (12 chữ số) <strong>*</strong></span>
                  <input
                    required
                    inputMode="numeric"
                    maxLength={20}
                    value={ownerCccd}
                    aria-invalid={Boolean(fieldErrors.ownerCccd)}
                    placeholder="048203005678"
                    onChange={(e) => setFieldValue("ownerCccd", e.target.value, setOwnerCccd)}
                    onBlur={(e) => handleFieldBlur("ownerCccd", e.target.value)}
                  />
                  {renderFieldError("ownerCccd")}
                </label>
              </div>
              <small className="direct-minutes-privacy-note">
                Lưu thông tin Bên nhận vào biên bản trước (chưa ký). Khi cả hai bên đã điền đủ thông tin và đối chiếu thực tế xong sẽ tiến hành ký xác nhận ở bước 3.
              </small>
            </fieldset>

            <div className="direct-minutes-inline-actions">
              <button type="submit" className="direct-minutes-save-btn" disabled={busy}>
                <Save size={16} /> Lưu thông tin Bên nhận (chưa ký)
              </button>
              <button type="button" onClick={() => setShowReceipt(true)}><FileText size={16} /> Xem biên bản A4</button>
              {editingRevision && (
                <button type="button" disabled={busy} onClick={() => setEditingRevision(false)}>Hủy chỉnh sửa</button>
              )}
            </div>

            <div className="direct-minutes-dispute-box">
              <label className="workflow-note">
                <span>Nếu thông tin biên bản hoặc tài sản chưa đúng, hãy ghi lý do để yêu cầu người nhặt chỉnh sửa:</span>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={disputeNote}
                  disabled={busy}
                  aria-invalid={Boolean(fieldErrors.disputeNote)}
                  placeholder="Ví dụ: Thiếu dây sạc kèm theo hoặc ghi nhận sai tình trạng..."
                  onChange={(e) => setFieldValue("disputeNote", e.target.value, setDisputeNote)}
                  onBlur={(e) => {
                    if (e.target.value.trim().length > 0) handleFieldBlur("disputeNote", e.target.value);
                  }}
                />
                {renderFieldError("disputeNote")}
              </label>
              <button type="button" disabled={busy} onClick={() => void submitDispute()}>
                <ShieldAlert size={16} /> Nội dung chưa khớp / Yêu cầu sửa
              </button>
            </div>
          </form>
        ) : (
          <div className="direct-minutes-form">
            <div className="direct-minutes-review-box">
              <h3>Biên bản bàn giao đầy đủ thông tin ({minutes?.documentNumber})</h3>
              <dl className="direct-minutes-review-grid">
                <div><dt>Bên giao (Người nhặt)</dt><dd>{minutes?.finder.fullName} · {minutes?.finder.phone} (CCCD: {minutes?.finder.cccd || minutes?.finder.cccdMasked})</dd></div>
                <div><dt>Bên nhận (Người mất)</dt><dd>{minutes?.owner.fullName} · {minutes?.owner.phone} (CCCD: {minutes?.owner.cccd || minutes?.owner.cccdMasked})</dd></div>
                <div><dt>Tên tài sản &amp; Số lượng</dt><dd>{minutes?.itemTitle} ({minutes?.itemQuantity} món)</dd></div>
                <div><dt>Địa điểm bàn giao</dt><dd>{minutes?.handoverLocation}</dd></div>
                <div><dt>Phụ kiện kèm theo</dt><dd>{minutes?.accessories || "Không có"}</dd></div>
                <div><dt>Tình trạng thực tế</dt><dd>{minutes?.conditionNotes}</dd></div>
              </dl>
              <div className="direct-minutes-inline-actions">
                <button type="button" onClick={() => setShowReceipt(true)}><FileText size={16} /> Xem biên bản A4</button>
                {!ownerDone && (
                  <button type="button" disabled={busy} onClick={() => setEditingRevision(true)}>Chỉnh sửa thông tin của tôi</button>
                )}
              </div>
            </div>

            {!ownerDone ? (
              <div className="direct-minutes-sign-box">
                <h3>Bước 3: Ký xác nhận đã nhận đồ</h3>
                <div className="direct-minutes-check-block">
                  <label className="workflow-check">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={busy}
                      onChange={(e) => setFieldValue("checked", e.target.checked, setChecked)}
                    />
                    <span>Tôi đã trực tiếp kiểm tra tài sản khớp với biên bản trên, xác nhận đã nhận đủ đồ và chịu trách nhiệm về tính chính xác của số CCCD cũng như quyền sở hữu hợp pháp.</span>
                  </label>
                  {renderFieldError("checked")}
                </div>
                <div className="direct-minutes-inline-actions">
                  <button type="button" className="direct-minutes-primary-btn" disabled={busy || !checked} onClick={() => void submitConfirmation()}>
                    <CheckCircle2 size={16} /> Ký xác nhận đã nhận đồ
                  </button>
                </div>
              </div>
            ) : (
              <div className="direct-minutes-waiting-box">
                <p>
                  <strong>Bạn đã ký xác nhận đã nhận đồ lúc {displayTime(minutes!.owner.confirmedAt!)}.</strong> Đang chờ người nhặt ký xác nhận đã giao đồ để hoàn tất và khóa biên bản.
                </p>
              </div>
            )}

            <div className="direct-minutes-dispute-box">
              <label className="workflow-note">
                <span>Nếu thông tin biên bản hoặc tài sản thực tế chưa khớp, hãy ghi lý do để yêu cầu người nhặt chỉnh sửa:</span>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={disputeNote}
                  disabled={busy}
                  aria-invalid={Boolean(fieldErrors.disputeNote)}
                  placeholder="Ví dụ: Thiếu dây sạc kèm theo hoặc ghi nhận sai tình trạng..."
                  onChange={(e) => setFieldValue("disputeNote", e.target.value, setDisputeNote)}
                  onBlur={(e) => {
                    if (e.target.value.trim().length > 0) handleFieldBlur("disputeNote", e.target.value);
                  }}
                />
                {renderFieldError("disputeNote")}
              </label>
              <button type="button" disabled={busy} onClick={() => void submitDispute()}>
                <ShieldAlert size={16} /> Nội dung chưa khớp / Yêu cầu sửa
              </button>
            </div>
          </div>
        )
      )}

      {showReceipt && minutes && (
        <DirectHandoverReceiptModal minutes={minutes} onClose={() => setShowReceipt(false)} />
      )}
    </section>
  );
}
