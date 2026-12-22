import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

import {
  buildDamageConditionNote,
  cleanAutoConditionNotes,
  DamageInspectionReport,
} from "@/components/damage-inspection-report";
import { DirectHandoverReceiptModal } from "@/components/direct-handover-receipt-modal";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { minutesStatusLabels } from "@/constants/labels";
import { colors, radii, spacing } from "@/constants/theme";
import {
  appointmentService,
  createRequestUuid,
  damageInspectionService,
  getApiErrorMessage,
  getApiFieldErrors,
  type AppointmentRecord,
  type DamageAnalysisResult,
  type HandoverMinutesResponse,
  type HandoverMinutesStatus,
  type MobileImageFile,
} from "@/services/api";

interface DirectHandoverMinutesPanelProps {
  appointment: AppointmentRecord;
  userId?: string;
  busy: boolean;
  refreshSignal?: number;
  onBusyChange: (busy: boolean) => void;
  onAppointmentUpdated: (appointment: AppointmentRecord) => void;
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

function displayTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

function isSupportedScanImage(file: MobileImageFile) {
  const mime = (file.type ?? "").toLowerCase();
  const name = (file.name ?? "").toLowerCase();
  return ["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(mime) || /\.(jpe?g|png|webp)$/.test(name);
}

const minutesBadgeTones: Record<HandoverMinutesStatus, { bg: string; color: string }> = {
  DRAFT: { bg: colors.primarySoft, color: colors.primaryDark },
  PENDING_OWNER: { bg: colors.warningSoft, color: colors.warning },
  CONFIRMED: { bg: colors.successSoft, color: colors.success },
  DISPUTED: { bg: colors.dangerSoft, color: colors.danger },
  CANCELLED: { bg: colors.neutralSoft, color: colors.neutral },
};

export function DirectHandoverMinutesPanel({
  appointment,
  userId,
  busy,
  refreshSignal = 0,
  onBusyChange,
  onAppointmentUpdated,
  onDispute,
}: DirectHandoverMinutesPanelProps) {
  const [data, setData] = useState<HandoverMinutesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<MinutesFieldKey, string>>>({});
  const [notice, setNotice] = useState<string | null>(null);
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
  const [scanPhoto, setScanPhoto] = useState<MobileImageFile | null>(null);
  const [scanningDamage, setScanningDamage] = useState(false);
  const [damageInspection, setDamageInspection] = useState<DamageAnalysisResult | null>(null);
  const [showDamagePreview, setShowDamagePreview] = useState(false);

  const scanTokenRef = useRef(0);
  const lastAutoConditionNote = useRef("");
  const confirmRetry = useRef<{ fingerprint: string; key: string } | null>(null);
  const hydratedKey = useRef("");
  const dirtyFinderRef = useRef(false);
  const dirtyOwnerRef = useRef(false);
  const loadedAppointmentIdRef = useRef<string | null>(null);

  useEffect(() => {
    const tokenRef = scanTokenRef;
    return () => {
      tokenRef.current++;
    };
  }, []);

  const hydrateForm = (res: HandoverMinutesResponse, force = false) => {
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
  };

  useEffect(() => {
    let active = true;
    const isInitial = loadedAppointmentIdRef.current !== appointment.id;
    if (isInitial) {
      dirtyFinderRef.current = false;
      dirtyOwnerRef.current = false;
      hydratedKey.current = "";
      setLoading(true);
      setLoadError(null);
    }
    void appointmentService
      .getMinutes(appointment.id)
      .then((res) => {
        if (!active) return;
        const wasInitial = loadedAppointmentIdRef.current !== appointment.id;
        loadedAppointmentIdRef.current = appointment.id;
        setData((prev) => (prev && JSON.stringify(prev) === JSON.stringify(res) ? prev : res));
        hydrateForm(res, wasInitial);
        setLoadError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (loadedAppointmentIdRef.current !== appointment.id) {
          setLoadError(getApiErrorMessage(err));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const setFieldValue = (field: MinutesFieldKey, value: string | boolean, setter: (v: never) => void) => {
    if (["itemTitle", "itemQuantity", "accessories", "conditionNotes", "handoverLocation", "finderFullName", "finderPhone", "finderCccd"].includes(field)) {
      dirtyFinderRef.current = true;
    } else if (["ownerFullName", "ownerPhone", "ownerCccd"].includes(field)) {
      dirtyOwnerRef.current = true;
    }
    setter(value as never);
    if (fieldErrors[field]) {
      const nextMsg = validateMinutesField(field, value);
      setFieldErrors((prev) => ({ ...prev, [field]: nextMsg || undefined }));
    }
  };

  const handleFieldBlur = (field: MinutesFieldKey, value: string) => {
    const nextMsg = validateMinutesField(field, value);
    setFieldErrors((prev) => ({ ...prev, [field]: nextMsg || undefined }));
  };

  const validateFinderInputs = (): Partial<Record<MinutesFieldKey, string>> => {
    const pairs: [MinutesFieldKey, string][] = [
      ["itemTitle", itemTitle],
      ["itemQuantity", itemQuantity],
      ["handoverLocation", handoverLocation],
      ["conditionNotes", conditionNotes],
      ["finderFullName", finderFullName],
      ["finderPhone", finderPhone],
      ["finderCccd", finderCccd],
    ];
    const next: Partial<Record<MinutesFieldKey, string>> = {};
    for (const [key, val] of pairs) {
      const msg = validateMinutesField(key, val);
      if (msg) next[key] = msg;
    }
    return next;
  };

  const validateOwnerInputs = (): Partial<Record<MinutesFieldKey, string>> => {
    const pairs: [MinutesFieldKey, string][] = [
      ["ownerFullName", ownerFullName],
      ["ownerPhone", ownerPhone],
      ["ownerCccd", ownerCccd],
    ];
    const next: Partial<Record<MinutesFieldKey, string>> = {};
    for (const [key, val] of pairs) {
      const msg = validateMinutesField(key, val);
      if (msg) next[key] = msg;
    }
    return next;
  };

  const applyApiFieldErrors = (failure: unknown) => {
    const serverFields = getApiFieldErrors(failure);
    if (Object.keys(serverFields).length > 0) {
      const mapped: Partial<Record<MinutesFieldKey, string>> = {};
      for (const [key, messages] of Object.entries(serverFields)) {
        mapped[key as MinutesFieldKey] = messages.join(" ");
      }
      setFieldErrors((prev) => ({ ...prev, ...mapped }));
    }
  };

  const saveDraft = async () => {
    const errs = isFinder ? validateFinderInputs() : validateOwnerInputs();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setActionError(null);
      return;
    }
    setFieldErrors({});
    onBusyChange(true);
    setActionError(null);
    setNotice(null);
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
            version: appointment.version,
          }
        : {
            ownerFullName: ownerFullName.trim(),
            ownerPhone: ownerPhone.trim(),
            ownerCccd: ownerCccd.trim(),
            version: appointment.version,
          };
      const updated = await appointmentService.saveMinutesDraft(appointment.id, payload);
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
          : "Đã lưu thông tin Bên nhận vào biên bản (chưa ký). Hai bên đã điền đủ thông tin và có thể ký xác nhận khi bàn giao đồ.",
      );
      const refreshedAppt = await appointmentService.get(appointment.id);
      onAppointmentUpdated(refreshedAppt);
    } catch (failure) {
      applyApiFieldErrors(failure);
      setActionError(getApiErrorMessage(failure));
    } finally {
      onBusyChange(false);
    }
  };

  const submitConfirmation = async () => {
    if (!bothFilled) {
      setActionError("Cả người nhặt và người mất cần điền đầy đủ thông tin vào biên bản trước khi ký xác nhận.");
      return;
    }
    const checkedErr = validateMinutesField("checked", checked);
    if (checkedErr) {
      setFieldErrors((prev) => ({ ...prev, checked: checkedErr }));
      setActionError(null);
      return;
    }
    setFieldErrors((prev) => ({ ...prev, checked: undefined }));

    const payload = { version: appointment.version, physicallyChecked: true };
    const fingerprint = JSON.stringify([appointment.id, userId, payload, minutes?.version ?? 0]);
    if (confirmRetry.current?.fingerprint !== fingerprint) {
      confirmRetry.current = { fingerprint, key: createRequestUuid() };
    }

    onBusyChange(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await appointmentService.confirmMinutes(appointment.id, {
        ...payload,
        requestKey: confirmRetry.current.key,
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
          ? "Hai bên đã ký xác nhận hoàn tất biên bản bàn giao! Bạn có thể xem và chia sẻ biên bản A4."
          : isFinder
            ? "Bạn đã ký xác nhận đã giao đồ. Đang chờ người mất ký xác nhận đã nhận đồ."
            : "Bạn đã ký xác nhận đã nhận đồ. Đang chờ người nhặt ký xác nhận đã giao đồ.",
      );
    } catch (failure) {
      applyApiFieldErrors(failure);
      setActionError(getApiErrorMessage(failure));
    } finally {
      onBusyChange(false);
    }
  };

  const scanImageCondition = async (file: MobileImageFile, reuseCurrent = false) => {
    if (!reuseCurrent) {
      if (!isSupportedScanImage(file)) {
        setActionError("Chỉ hỗ trợ ảnh JPG, PNG hoặc WEBP để quét tình trạng.");
        return;
      }
      if (file.size && file.size > 10 * 1024 * 1024) {
        setActionError("Ảnh quét vết xước vượt quá giới hạn 10 MB.");
        return;
      }
      setScanPhoto(file);
    }
    const token = ++scanTokenRef.current;
    setScanningDamage(true);
    setActionError(null);
    setNotice(null);
    setDamageInspection(null);
    setShowDamagePreview(false);
    try {
      const result = await damageInspectionService.analyze(file);
      if (scanTokenRef.current !== token) return;
      const generatedNote = buildDamageConditionNote(result);
      setDamageInspection(result);
      setShowDamagePreview(true);
      dirtyFinderRef.current = true;
      setConditionNotes((prev) => {
        const cleaned = cleanAutoConditionNotes(prev, lastAutoConditionNote.current);
        const nextVal = cleaned ? `${cleaned}\n${generatedNote}` : generatedNote;
        if (fieldErrors.conditionNotes) {
          const msg = validateMinutesField("conditionNotes", nextVal);
          setFieldErrors((curr) => ({ ...curr, conditionNotes: msg || undefined }));
        }
        return nextVal;
      });
      lastAutoConditionNote.current = generatedNote;
      setNotice("AI đã quét xong vết xước và cập nhật vào mục Tình trạng thực tế lúc bàn giao.");
    } catch (failure) {
      if (scanTokenRef.current !== token) return;
      setActionError(getApiErrorMessage(failure));
    } finally {
      if (scanTokenRef.current === token) setScanningDamage(false);
    }
  };

  const pickScanImage = async (source: "camera" | "library") => {
    if (busy || scanningDamage) return;
    setActionError(null);
    try {
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new Error("Cần cấp quyền camera để chụp ảnh quét vết xước.");
      } else {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) throw new Error("Cần cấp quyền thư viện ảnh để chọn ảnh quét vết xước.");
      }
      const result = source === "camera"
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.85 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 });
      const asset = result.canceled ? null : result.assets[0];
      if (!asset) return;
      const extension = asset.mimeType === "image/png" ? "png" : asset.mimeType === "image/webp" ? "webp" : "jpg";
      const file: MobileImageFile = {
        uri: asset.uri,
        name: asset.fileName || `condition-scan-${Date.now()}.${extension}`,
        type: asset.mimeType || "image/jpeg",
        size: asset.fileSize,
      };
      await scanImageCondition(file);
    } catch (pickError) {
      setActionError(getApiErrorMessage(pickError));
    }
  };

  const clearScanPhoto = () => {
    scanTokenRef.current++;
    setScanPhoto(null);
    setScanningDamage(false);
    setDamageInspection(null);
    setShowDamagePreview(false);
  };

  const submitDispute = async () => {
    const disputeErr = validateMinutesField("disputeNote", disputeNote);
    if (disputeErr) {
      setFieldErrors((prev) => ({ ...prev, disputeNote: disputeErr }));
      return;
    }
    setFieldErrors((prev) => ({ ...prev, disputeNote: undefined }));
    const note = disputeNote.trim();
    setActionError(null);
    setNotice(null);
    try {
      await onDispute(note);
      setDisputeNote("");
      setNotice("Đã gửi yêu cầu đối soát / chỉnh sửa biên bản cho người nhặt.");
    } catch (failure) {
      setActionError(getApiErrorMessage(failure));
    }
  };

  const step1State = finderFilled ? "done" : appointment.status === "ACCEPTED" ? "active" : "idle";
  const step2State = ownerFilled ? "done" : finderFilled ? "active" : "idle";
  const step3State = isCompleted ? "done" : bothFilled ? "active" : "idle";

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={styles.eyebrowRow}>
            <MaterialCommunityIcons name="file-sign" size={16} color={colors.primary} />
            <Text style={styles.eyebrow}>BIÊN BẢN BÀN GIAO TRỰC TIẾP HAI BÊN</Text>
          </View>
          {minutes ? (
            <View style={[styles.badge, { backgroundColor: minutesBadgeTones[minutes.status].bg }]}>
              <Text style={[styles.badgeText, { color: minutesBadgeTones[minutes.status].color }]}>
                {minutesStatusLabels[minutes.status]}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.title}>{minutes ? `Biên bản số ${minutes.documentNumber}` : "Biên bản bàn giao & Xác nhận CCCD"}</Text>
        {minutes ? (
          <Button
            title="Xem & Chia sẻ biên bản A4"
            variant="secondary"
            onPress={() => setShowReceipt(true)}
          />
        ) : null}
      </View>

      <View style={styles.steps}>
        <StepRow
          number={1}
          state={step1State}
          title="Bên giao lập thông tin"
          subtitle={finderFilled ? `Đã điền tài sản & CCCD (${minutes!.finder.cccdMasked})` : "Điền tài sản, tình trạng & CCCD Bên A"}
        />
        <StepRow
          number={2}
          state={step2State}
          title="Bên nhận điền thông tin"
          subtitle={ownerFilled ? `Đã điền thông tin & CCCD (${minutes!.owner.cccdMasked})` : "Kiểm tra biên bản & điền CCCD Bên B"}
        />
        <StepRow
          number={3}
          state={step3State}
          title="Hai bên ký xác nhận"
          subtitle={
            isCompleted
              ? "Hai bên đã ký xác nhận hoàn tất"
              : bothFilled
                ? finderDone && !ownerDone
                  ? "Người nhặt đã ký · Chờ người mất ký"
                  : !finderDone && ownerDone
                    ? "Người mất đã ký · Chờ người nhặt ký"
                    : "Đã đủ thông tin 2 bên · Chờ ký xác nhận"
                : "Mở sau khi cả 2 bên điền thông tin"
          }
        />
      </View>

      {loading ? <View style={styles.loadingRow}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Đang tải thông tin biên bản…</Text></View> : null}
      {loadError ? <ErrorBanner message={loadError} /> : null}
      {actionError ? <ErrorBanner message={actionError} /> : null}
      {notice ? <View style={styles.noticeBox}><MaterialCommunityIcons name="check-circle-outline" size={18} color={colors.success} /><Text style={styles.noticeText}>{notice}</Text></View> : null}

      {!loading && appointment.status === "PENDING" ? (
        <View style={styles.hintBox}>
          <MaterialCommunityIcons name="information-outline" size={18} color={colors.primary} />
          <Text style={styles.hintText}>Biên bản bàn giao sẽ mở sau khi cả hai bên chấp nhận thời gian và địa điểm gặp mặt.</Text>
        </View>
      ) : null}

      {!loading && isCompleted && minutes ? (
        <View style={styles.section}>
          <View style={styles.completedBanner}>
            <MaterialCommunityIcons name="check-decagram-outline" size={21} color={colors.success} />
            <View style={styles.flexCopy}>
              <Text style={styles.completedTitle}>Biên bản đã được hai bên xác nhận hoàn tất và khóa hồ sơ</Text>
              <Text style={styles.completedSub}>
                Bên giao: {minutes.finder.fullName} ({minutes.finder.cccdMasked}) · Bên nhận: {minutes.owner.fullName} ({minutes.owner.cccdMasked})
              </Text>
            </View>
          </View>
          <View style={styles.summaryBox}>
            <SummaryLine label="Tài sản" value={`${minutes.itemTitle} (${minutes.itemQuantity} món)`} />
            <SummaryLine label="Địa điểm" value={minutes.handoverLocation} />
            <SummaryLine label="Phụ kiện kèm theo" value={minutes.accessories || "Không có"} />
            <SummaryLine label="Tình trạng thực tế" value={minutes.conditionNotes} />
          </View>
          <Button title="Xem & Chia sẻ biên bản bàn giao" onPress={() => setShowReceipt(true)} />
        </View>
      ) : null}

      {!loading && !isEnded && appointment.status === "ACCEPTED" && isFinder ? (
        finderFilled && !editingRevision ? (
          <View style={styles.section}>
            {minutes?.status === "DISPUTED" ? (
              <View style={styles.disputeBanner}>
                <MaterialCommunityIcons name="alert-circle-outline" size={19} color={colors.danger} />
                <View style={styles.flexCopy}>
                  <Text style={styles.disputeTitle}>Người nhận yêu cầu đối soát / chỉnh sửa thông tin biên bản</Text>
                  {minutes.disputeReason ? <Text style={styles.disputeReason}>Lý do: {minutes.disputeReason}</Text> : null}
                </View>
              </View>
            ) : null}

            <View style={styles.summaryBox}>
              <Text style={styles.subHeading}>Thông tin biên bản ({minutes?.documentNumber})</Text>
              <SummaryLine label="Tài sản & Số lượng" value={`${minutes?.itemTitle} (${minutes?.itemQuantity} món)`} />
              <SummaryLine label="Địa điểm bàn giao" value={minutes?.handoverLocation || ""} />
              <SummaryLine label="Phụ kiện kèm theo" value={minutes?.accessories || "Không có"} />
              <SummaryLine label="Tình trạng thực tế" value={minutes?.conditionNotes || ""} />
              <SummaryLine label="Bên giao (Người nhặt)" value={`${minutes?.finder.fullName} · ${minutes?.finder.phone} (CCCD: ${minutes?.finder.cccd || minutes?.finder.cccdMasked})`} />
              <SummaryLine
                label="Bên nhận (Người mất)"
                value={
                  ownerFilled
                    ? `${minutes?.owner.fullName} · ${minutes?.owner.phone} (CCCD: ${minutes?.owner.cccd || minutes?.owner.cccdMasked})`
                    : "Chưa điền (đang chờ người mất điền thông tin Bên nhận)"
                }
              />
              {!finderDone ? (
                <Button title="Chỉnh sửa thông tin biên bản" variant="secondary" disabled={busy} onPress={() => setEditingRevision(true)} />
              ) : null}
            </View>

            {!bothFilled ? (
              <View style={styles.hintBox}>
                <MaterialCommunityIcons name="clock-outline" size={18} color={colors.primary} />
                <Text style={styles.hintText}>
                  Đã lập thông tin biên bản (chưa ký). Sau khi người mất điền xong họ tên, SĐT và CCCD Bên nhận, mục Ký xác nhận giao đồ sẽ mở tại đây.
                </Text>
              </View>
            ) : !finderDone ? (
              <View style={styles.signBox}>
                <Text style={styles.subHeading}>Bước 3: Ký xác nhận đã giao đồ</Text>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  disabled={busy}
                  onPress={() => setFieldValue("checked", !checked, setChecked)}
                  style={styles.checkRow}
                >
                  <MaterialCommunityIcons name={checked ? "checkbox-marked" : "checkbox-blank-outline"} size={22} color={checked ? colors.primary : colors.muted} />
                  <Text style={styles.checkText}>
                    Tôi đã kiểm tra lại đầy đủ thông tin hai bên trên biên bản, xác nhận đã trực tiếp bàn giao đúng tài sản cho người mất và chịu trách nhiệm về chữ ký này.
                  </Text>
                </Pressable>
                {fieldErrors.checked ? <Text style={styles.fieldError}>{fieldErrors.checked}</Text> : null}
                <Button title="Ký xác nhận đã giao đồ" loading={busy} disabled={!checked} onPress={() => void submitConfirmation()} />
              </View>
            ) : (
              <View style={styles.waitingBox}>
                <MaterialCommunityIcons name="check-circle-outline" size={19} color={colors.success} />
                <View style={styles.flexCopy}>
                  <Text style={styles.waitingText}>
                    Bạn đã ký xác nhận đã giao đồ lúc {displayTime(minutes!.finder.confirmedAt!)}. Đang chờ người mất ký xác nhận đã nhận đồ để hoàn tất và khóa biên bản.
                  </Text>
                  {!ownerDone ? (
                    <Button title="Chỉnh sửa lại thông tin" variant="secondary" disabled={busy} onPress={() => setEditingRevision(true)} />
                  ) : null}
                </View>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.section}>
            {minutes?.status === "DISPUTED" ? (
              <View style={styles.disputeBanner}>
                <MaterialCommunityIcons name="alert-circle-outline" size={19} color={colors.danger} />
                <View style={styles.flexCopy}>
                  <Text style={styles.disputeTitle}>Người nhận yêu cầu đối soát / chỉnh sửa biên bản</Text>
                  {minutes.disputeReason ? <Text style={styles.disputeReason}>Lý do: {minutes.disputeReason}</Text> : null}
                </View>
              </View>
            ) : null}

            <Input
              label="Tên tài sản bàn giao *"
              value={itemTitle}
              maxLength={255}
              editable={!busy}
              error={fieldErrors.itemTitle}
              onChangeText={(v) => setFieldValue("itemTitle", v, setItemTitle)}
              onBlur={() => handleFieldBlur("itemTitle", itemTitle)}
            />
            <Input
              label="Số lượng *"
              value={itemQuantity}
              keyboardType="number-pad"
              maxLength={2}
              editable={!busy}
              error={fieldErrors.itemQuantity}
              onChangeText={(v) => setFieldValue("itemQuantity", v, setItemQuantity)}
              onBlur={() => handleFieldBlur("itemQuantity", itemQuantity)}
            />
            <Input
              label="Địa điểm bàn giao thực tế *"
              value={handoverLocation}
              maxLength={255}
              editable={!busy}
              error={fieldErrors.handoverLocation}
              onChangeText={(v) => setFieldValue("handoverLocation", v, setHandoverLocation)}
              onBlur={() => handleFieldBlur("handoverLocation", handoverLocation)}
            />
            <Input
              label="Phụ kiện kèm theo"
              value={accessories}
              maxLength={500}
              editable={!busy}
              placeholder="Ví dụ: Dây sạc, móc khóa, thẻ bên trong…"
              onChangeText={(v) => {
                dirtyFinderRef.current = true;
                setAccessories(v);
              }}
            />

            <View style={styles.scanBox}>
              <View style={styles.scanHeader}>
                <MaterialCommunityIcons name="creation" size={18} color={colors.primary} />
                <View style={styles.flexCopy}>
                  <Text style={styles.scanTitle}>AI Quét vết xước &amp; tình trạng tài sản</Text>
                  <Text style={styles.scanSub}>Chọn hoặc chụp ảnh tài sản để hệ thống tự nhận diện vết xước, nứt, móp và điền tình trạng.</Text>
                </View>
              </View>

              {!scanPhoto ? (
                <View style={styles.scanButtons}>
                  <Button
                    title="Chụp ảnh quét AI"
                    variant="secondary"
                    disabled={busy || scanningDamage}
                    onPress={() => void pickScanImage("camera")}
                    style={styles.flexButton}
                  />
                  <Button
                    title="Chọn ảnh từ máy"
                    variant="secondary"
                    disabled={busy || scanningDamage}
                    onPress={() => void pickScanImage("library")}
                    style={styles.flexButton}
                  />
                </View>
              ) : (
                <View style={styles.scanPreviewRow}>
                  <Image source={{ uri: scanPhoto.uri }} style={styles.scanThumb} accessibilityLabel="Ảnh đưa vào quét vết xước" />
                  <View style={styles.flexCopy}>
                    <Text numberOfLines={1} style={styles.scanFileName}>{scanPhoto.name || "Ảnh vật phẩm"}</Text>
                    {scanPhoto.size ? <Text style={styles.muted}>{Math.round(scanPhoto.size / 1024)} KB</Text> : null}
                    <View style={styles.scanMiniActions}>
                      <Pressable disabled={busy || scanningDamage} onPress={() => void pickScanImage("library")} style={styles.miniAction}>
                        <Text style={styles.miniActionText}>Đổi ảnh</Text>
                      </Pressable>
                      <Pressable disabled={busy || scanningDamage} onPress={() => void scanImageCondition(scanPhoto, true)} style={styles.miniAction}>
                        <Text style={styles.miniActionText}>Quét lại</Text>
                      </Pressable>
                      <Pressable disabled={busy || scanningDamage} onPress={clearScanPhoto} style={[styles.miniAction, styles.miniActionDanger]}>
                        <Text style={[styles.miniActionText, { color: colors.danger }]}>Xóa</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              )}

              {scanningDamage ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.muted}>Đang chạy mô hình AI quét vết xước…</Text>
                </View>
              ) : null}

              {damageInspection ? (
                <DamageInspectionReport
                  result={damageInspection}
                  updatedFieldLabel="Tình trạng thực tế lúc bàn giao"
                  showPreview={showDamagePreview}
                  onTogglePreview={() => setShowDamagePreview((prev) => !prev)}
                />
              ) : null}
            </View>

            <Input
              label="Tình trạng thực tế lúc bàn giao *"
              value={conditionNotes}
              multiline
              maxLength={2000}
              editable={!busy}
              placeholder="Ví dụ: Nguyên vẹn, màn hình không trầy xước, hoạt động bình thường…"
              error={fieldErrors.conditionNotes}
              onChangeText={(v) => setFieldValue("conditionNotes", v, setConditionNotes)}
              onBlur={() => handleFieldBlur("conditionNotes", conditionNotes)}
            />

            <View style={styles.partyFormBox}>
              <Text style={styles.subHeading}>Thông tin Bên A (Người nhặt được)</Text>
              <Input
                label="Họ và tên *"
                value={finderFullName}
                maxLength={160}
                editable={!busy}
                error={fieldErrors.finderFullName}
                onChangeText={(v) => setFieldValue("finderFullName", v, setFinderFullName)}
                onBlur={() => handleFieldBlur("finderFullName", finderFullName)}
              />
              <Input
                label="Số điện thoại *"
                value={finderPhone}
                keyboardType="phone-pad"
                maxLength={20}
                editable={!busy}
                error={fieldErrors.finderPhone}
                onChangeText={(v) => setFieldValue("finderPhone", v, setFinderPhone)}
                onBlur={() => handleFieldBlur("finderPhone", finderPhone)}
              />
              <Input
                label="Số CCCD (12 chữ số) *"
                value={finderCccd}
                keyboardType="number-pad"
                maxLength={20}
                editable={!busy}
                placeholder="048203001234"
                error={fieldErrors.finderCccd}
                onChangeText={(v) => setFieldValue("finderCccd", v, setFinderCccd)}
                onBlur={() => handleFieldBlur("finderCccd", finderCccd)}
              />
              <Text style={styles.privacyNote}>
                Số CCCD được mã hóa lưu trữ an toàn theo Nghị định 13/2023/NĐ-CP và chỉ dùng để đối chiếu giao nhận trên biên bản.
              </Text>
            </View>

            <Button
              title={finderFilled ? "Lưu cập nhật thông tin biên bản" : "Lập thông tin biên bản (chưa ký)"}
              loading={busy}
              disabled={scanningDamage}
              onPress={() => void saveDraft()}
            />
            {editingRevision ? (
              <Button title="Hủy chỉnh sửa" variant="secondary" disabled={busy || scanningDamage} onPress={() => setEditingRevision(false)} />
            ) : null}
          </View>
        )
      ) : null}

      {!loading && !isEnded && appointment.status === "ACCEPTED" && !isFinder ? (
        !finderFilled ? (
          <View style={styles.waitingBox}>
            <MaterialCommunityIcons name="clock-outline" size={19} color={colors.warning} />
            <Text style={styles.waitingText}>
              Đang chờ người nhặt lập thông tin biên bản (tên tài sản, tình trạng thực tế và thông tin Bên giao). Sau khi người nhặt lưu thông tin, bạn sẽ điền thông tin Bên nhận rồi hai bên cùng ký xác nhận.
            </Text>
          </View>
        ) : !ownerFilled || editingRevision ? (
          <View style={styles.section}>
            <View style={styles.summaryBox}>
              <Text style={styles.subHeading}>Thông tin biên bản do người nhặt lập ({minutes?.documentNumber})</Text>
              <SummaryLine label="Bên giao (Người nhặt)" value={`${minutes?.finder.fullName} · ${minutes?.finder.phone}`} />
              <SummaryLine label="CCCD Bên giao" value={minutes?.finder.cccd || minutes?.finder.cccdMasked || ""} />
              <SummaryLine label="Tên tài sản & Số lượng" value={`${minutes?.itemTitle} (${minutes?.itemQuantity} món)`} />
              <SummaryLine label="Địa điểm bàn giao" value={minutes?.handoverLocation || ""} />
              <SummaryLine label="Phụ kiện kèm theo" value={minutes?.accessories || "Không có"} />
              <SummaryLine label="Tình trạng thực tế" value={minutes?.conditionNotes || ""} />
            </View>

            <View style={styles.partyFormBox}>
              <Text style={styles.subHeading}>Bước 2: Điền thông tin Bên B (Người nhận tài sản)</Text>
              <Input
                label="Họ và tên người nhận *"
                value={ownerFullName}
                maxLength={160}
                editable={!busy}
                error={fieldErrors.ownerFullName}
                onChangeText={(v) => setFieldValue("ownerFullName", v, setOwnerFullName)}
                onBlur={() => handleFieldBlur("ownerFullName", ownerFullName)}
              />
              <Input
                label="Số điện thoại *"
                value={ownerPhone}
                keyboardType="phone-pad"
                maxLength={20}
                editable={!busy}
                error={fieldErrors.ownerPhone}
                onChangeText={(v) => setFieldValue("ownerPhone", v, setOwnerPhone)}
                onBlur={() => handleFieldBlur("ownerPhone", ownerPhone)}
              />
              <Input
                label="Số CCCD (12 chữ số) *"
                value={ownerCccd}
                keyboardType="number-pad"
                maxLength={20}
                editable={!busy}
                placeholder="048203005678"
                error={fieldErrors.ownerCccd}
                onChangeText={(v) => setFieldValue("ownerCccd", v, setOwnerCccd)}
                onBlur={() => handleFieldBlur("ownerCccd", ownerCccd)}
              />
              <Text style={styles.privacyNote}>
                Lưu thông tin Bên nhận vào biên bản trước (chưa ký). Khi cả hai bên đã điền đủ thông tin và đối chiếu thực tế xong sẽ tiến hành ký xác nhận ở bước 3.
              </Text>
            </View>

            <Button title="Lưu thông tin Bên nhận (chưa ký)" loading={busy} onPress={() => void saveDraft()} />
            {editingRevision ? (
              <Button title="Hủy chỉnh sửa" variant="secondary" disabled={busy} onPress={() => setEditingRevision(false)} />
            ) : null}

            <View style={styles.disputeBox}>
              <Input
                label="Nội dung chưa khớp? Ghi lý do để yêu cầu người nhặt chỉnh sửa"
                value={disputeNote}
                multiline
                maxLength={500}
                editable={!busy}
                placeholder="Ví dụ: Thiếu dây sạc kèm theo hoặc ghi nhận sai tình trạng…"
                error={fieldErrors.disputeNote}
                onChangeText={(v) => setFieldValue("disputeNote", v, setDisputeNote)}
                onBlur={() => {
                  if (disputeNote.trim().length > 0) handleFieldBlur("disputeNote", disputeNote);
                }}
              />
              <Button title="Nội dung chưa khớp / Yêu cầu sửa" variant="secondary" disabled={busy} onPress={() => void submitDispute()} />
            </View>
          </View>
        ) : (
          <View style={styles.section}>
            <View style={styles.summaryBox}>
              <Text style={styles.subHeading}>Biên bản bàn giao đầy đủ thông tin ({minutes?.documentNumber})</Text>
              <SummaryLine label="Bên giao (Người nhặt)" value={`${minutes?.finder.fullName} · ${minutes?.finder.phone} (CCCD: ${minutes?.finder.cccd || minutes?.finder.cccdMasked})`} />
              <SummaryLine label="Bên nhận (Người mất)" value={`${minutes?.owner.fullName} · ${minutes?.owner.phone} (CCCD: ${minutes?.owner.cccd || minutes?.owner.cccdMasked})`} />
              <SummaryLine label="Tên tài sản & Số lượng" value={`${minutes?.itemTitle} (${minutes?.itemQuantity} món)`} />
              <SummaryLine label="Địa điểm bàn giao" value={minutes?.handoverLocation || ""} />
              <SummaryLine label="Phụ kiện kèm theo" value={minutes?.accessories || "Không có"} />
              <SummaryLine label="Tình trạng thực tế" value={minutes?.conditionNotes || ""} />
              {!ownerDone ? (
                <Button title="Chỉnh sửa thông tin của tôi" variant="secondary" disabled={busy} onPress={() => setEditingRevision(true)} />
              ) : null}
            </View>

            {!ownerDone ? (
              <View style={styles.signBox}>
                <Text style={styles.subHeading}>Bước 3: Ký xác nhận đã nhận đồ</Text>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  disabled={busy}
                  onPress={() => setFieldValue("checked", !checked, setChecked)}
                  style={styles.checkRow}
                >
                  <MaterialCommunityIcons name={checked ? "checkbox-marked" : "checkbox-blank-outline"} size={22} color={checked ? colors.primary : colors.muted} />
                  <Text style={styles.checkText}>
                    Tôi đã trực tiếp kiểm tra tài sản khớp với biên bản trên, xác nhận đã nhận đủ đồ và chịu trách nhiệm về tính chính xác của số CCCD cũng như quyền sở hữu hợp pháp.
                  </Text>
                </Pressable>
                {fieldErrors.checked ? <Text style={styles.fieldError}>{fieldErrors.checked}</Text> : null}
                <Button title="Ký xác nhận đã nhận đồ" loading={busy} disabled={!checked} onPress={() => void submitConfirmation()} />
              </View>
            ) : (
              <View style={styles.waitingBox}>
                <MaterialCommunityIcons name="check-circle-outline" size={19} color={colors.success} />
                <Text style={styles.waitingText}>
                  Bạn đã ký xác nhận đã nhận đồ lúc {displayTime(minutes!.owner.confirmedAt!)}. Đang chờ người nhặt ký xác nhận đã giao đồ để hoàn tất và khóa biên bản.
                </Text>
              </View>
            )}

            <View style={styles.disputeBox}>
              <Input
                label="Nội dung chưa khớp? Ghi lý do để yêu cầu người nhặt chỉnh sửa"
                value={disputeNote}
                multiline
                maxLength={500}
                editable={!busy}
                placeholder="Ví dụ: Thiếu dây sạc kèm theo hoặc ghi nhận sai tình trạng…"
                error={fieldErrors.disputeNote}
                onChangeText={(v) => setFieldValue("disputeNote", v, setDisputeNote)}
                onBlur={() => {
                  if (disputeNote.trim().length > 0) handleFieldBlur("disputeNote", disputeNote);
                }}
              />
              <Button title="Nội dung chưa khớp / Yêu cầu sửa" variant="secondary" disabled={busy} onPress={() => void submitDispute()} />
            </View>
          </View>
        )
      ) : null}

      {showReceipt && minutes ? (
        <DirectHandoverReceiptModal
          visible={showReceipt}
          minutes={minutes}
          onClose={() => setShowReceipt(false)}
        />
      ) : null}
    </Card>
  );
}

function StepRow({ number, state, title, subtitle }: { number: number; state: "done" | "active" | "idle"; title: string; subtitle: string }) {
  const bg = state === "done" ? colors.successSoft : state === "active" ? colors.primarySoft : colors.surfaceMuted;
  const fg = state === "done" ? colors.success : state === "active" ? colors.primary : colors.muted;
  return (
    <View style={[styles.stepRow, { borderColor: state === "active" ? colors.primary : colors.border, backgroundColor: state === "done" ? "#F4FBF6" : colors.surface }]}>
      <View style={[styles.stepNum, { backgroundColor: bg }]}>
        {state === "done" ? <MaterialCommunityIcons name="check" size={14} color={fg} /> : <Text style={[styles.stepNumText, { color: fg }]}>{number}</Text>}
      </View>
      <View style={styles.flexCopy}>
        <Text style={styles.stepTitle}>{title}</Text>
        <Text style={styles.stepSub}>{subtitle}</Text>
      </View>
    </View>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryLine}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  header: { gap: spacing.sm },
  headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: spacing.xs },
  eyebrowRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: "900", letterSpacing: 0.7 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.pill },
  badgeText: { fontSize: 10, fontWeight: "900" },
  title: { color: colors.ink, fontSize: 17, fontWeight: "900" },
  steps: { gap: spacing.xs },
  stepRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.sm, borderRadius: radii.control, borderWidth: 1 },
  stepNum: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  stepNumText: { fontSize: 12, fontWeight: "900" },
  stepTitle: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  stepSub: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xs },
  muted: { color: colors.muted, fontSize: 12 },
  noticeBox: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.sm, borderRadius: radii.control, backgroundColor: colors.successSoft },
  noticeText: { flex: 1, color: colors.success, fontSize: 12, lineHeight: 18, fontWeight: "700" },
  hintBox: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.sm, borderRadius: radii.control, backgroundColor: colors.primarySoft },
  hintText: { flex: 1, color: colors.primaryDark, fontSize: 12, lineHeight: 18 },
  section: { gap: spacing.md },
  completedBanner: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.md, borderRadius: radii.control, backgroundColor: colors.successSoft },
  completedTitle: { color: colors.success, fontSize: 13, fontWeight: "900" },
  completedSub: { color: colors.ink, fontSize: 12, lineHeight: 18, marginTop: 2 },
  summaryBox: { padding: spacing.md, borderRadius: radii.control, backgroundColor: colors.surfaceMuted, gap: spacing.sm },
  subHeading: { color: colors.ink, fontSize: 14, fontWeight: "900" },
  summaryLine: { gap: 2 },
  summaryLabel: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  summaryValue: { color: colors.ink, fontSize: 13, lineHeight: 19, fontWeight: "600" },
  disputeBanner: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.md, borderRadius: radii.control, backgroundColor: colors.dangerSoft },
  disputeTitle: { color: colors.danger, fontSize: 13, fontWeight: "800" },
  disputeReason: { color: colors.danger, fontSize: 12, lineHeight: 17, marginTop: 2 },
  signBox: { padding: spacing.md, borderRadius: radii.control, borderWidth: 1, borderColor: colors.primary, backgroundColor: "#F5FAFF", gap: spacing.sm },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, paddingVertical: spacing.xs },
  checkText: { flex: 1, color: colors.ink, fontSize: 12, lineHeight: 18, fontWeight: "600" },
  fieldError: { color: colors.danger, fontSize: 12, lineHeight: 17 },
  waitingBox: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.md, borderRadius: radii.control, backgroundColor: colors.warningSoft },
  waitingText: { flex: 1, color: colors.ink, fontSize: 12, lineHeight: 18 },
  flexCopy: { flex: 1, gap: 2 },
  scanBox: { padding: spacing.md, borderRadius: radii.control, borderWidth: 1, borderColor: "#BFDBFE", backgroundColor: "#F0F7FF", gap: spacing.sm },
  scanHeader: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  scanTitle: { color: colors.ink, fontSize: 13, fontWeight: "900" },
  scanSub: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 2 },
  scanButtons: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  flexButton: { flexGrow: 1, minWidth: 130 },
  scanPreviewRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.sm, borderRadius: radii.control, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  scanThumb: { width: 64, height: 64, borderRadius: 8, backgroundColor: colors.surfaceMuted },
  scanFileName: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  scanMiniActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: 4 },
  miniAction: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.control, backgroundColor: colors.primarySoft },
  miniActionDanger: { backgroundColor: colors.dangerSoft },
  miniActionText: { color: colors.primaryDark, fontSize: 11, fontWeight: "800" },
  partyFormBox: { padding: spacing.md, borderRadius: radii.control, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: spacing.sm },
  privacyNote: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  disputeBox: { padding: spacing.md, borderRadius: radii.control, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceMuted, gap: spacing.sm },
});
