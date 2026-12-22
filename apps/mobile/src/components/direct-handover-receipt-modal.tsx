import { useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { SafeAreaView } from "react-native-safe-area-context";

import { ErrorBanner } from "@/components/ui/error-banner";
import { colors, radii, spacing } from "@/constants/theme";
import type { DirectHandoverMinutesDetail } from "@/services/api";

interface DirectHandoverReceiptModalProps {
  visible: boolean;
  minutes: DirectHandoverMinutesDetail;
  onClose: () => void;
}

function extractCity(location?: string | null): string {
  if (!location) return "Đà Nẵng";
  if (/hồ chí minh|tp\.?hcm|quận 9|thủ đức/i.test(location)) return "TP. Hồ Chí Minh";
  if (/quy nhơn/i.test(location)) return "Quy Nhơn";
  if (/cần thơ/i.test(location)) return "Cần Thơ";
  return "Đà Nẵng";
}

function formatAdministrativeDate(dateInput?: string | Date | null, location = "Đà Nẵng") {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return `${location}, ngày ... tháng ... năm ...`;
  const day = d.getDate().toString().padStart(2, "0");
  const month = (d.getMonth() + 1).toString().padStart(2, "0");
  const year = d.getFullYear();
  return `${location}, ngày ${day} tháng ${month} năm ${year}`;
}

function formatAdministrativeTime(dateInput?: string | Date | null) {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return ".... giờ .... phút, ngày ..../..../........";
  const hours = d.getHours().toString().padStart(2, "0");
  const minutes = d.getMinutes().toString().padStart(2, "0");
  const day = d.getDate().toString().padStart(2, "0");
  const month = (d.getMonth() + 1).toString().padStart(2, "0");
  const year = d.getFullYear();
  return `${hours} giờ ${minutes} phút, ngày ${day} tháng ${month} năm ${year}`;
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildPrintableHtml(minutes: DirectHandoverMinutesDetail) {
  const city = extractCity(minutes.handoverLocation);
  const effectiveDate = minutes.owner.confirmedAt || minutes.finder.confirmedAt || minutes.handoverAt;
  const locationLine = formatAdministrativeDate(effectiveDate, city);
  const timeFormatted = formatAdministrativeTime(effectiveDate);
  const finderDisplayCccd = minutes.finder.cccd || minutes.finder.cccdMasked;
  const ownerDisplayCccd = minutes.owner.cccd || minutes.owner.cccdMasked || "............................................................";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Biên bản bàn giao ${escapeHtml(minutes.documentNumber)}</title>
  <style>
    body { font-family: "Times New Roman", serif; color: #111827; max-width: 780px; margin: 24px auto; padding: 24px; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; gap: 16px; text-align: center; margin-bottom: 20px; }
    .title { text-align: center; margin: 18px 0; }
    .title h1 { font-size: 18px; margin: 0 0 4px; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0 18px; }
    td { border: 1px solid #cbd5e1; padding: 8px 10px; vertical-align: top; }
    td.label { width: 34%; font-weight: bold; background: #f8fafc; }
    .sigs { display: flex; justify-content: space-between; margin-top: 28px; text-align: center; }
    .sig { width: 46%; }
    .sig-space { min-height: 54px; display: flex; align-items: center; justify-content: center; color: #15803d; font-style: italic; font-size: 13px; }
  </style>
</head>
<body>
  <div class="header">
    <div><strong>TRƯỜNG ĐẠI HỌC FPT</strong><br/>CỔNG THÔNG TIN THẤT LẠC - TÌM KIẾM<br/><small>Số: ${escapeHtml(minutes.documentNumber)}</small></div>
    <div><strong>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</strong><br/><em>Độc lập - Tự do - Hạnh phúc</em><br/><small>${escapeHtml(locationLine)}</small></div>
  </div>
  <div class="title">
    <h1>BIÊN BẢN BÀN GIAO TÀI SẢN TRỰC TIẾP</h1>
    <em>(V/v: Bàn giao, hoàn trả trực tiếp tài sản thất lạc giữa người nhặt và chủ sở hữu)</em>
  </div>
  <p>Hôm nay, vào hồi ${escapeHtml(timeFormatted)}, tại ${escapeHtml(minutes.handoverLocation)}, chúng tôi gồm có:</p>
  <h3>I. CÁC BÊN THAM GIA BÀN GIAO</h3>
  <p><strong>1. BÊN GIAO TÀI SẢN (BÊN A - NGƯỜI NHẶT ĐƯỢC):</strong><br/>
  - Họ và tên: ${escapeHtml(minutes.finder.fullName)} · SĐT: ${escapeHtml(minutes.finder.phone)}<br/>
  - Số CCCD / CMND: ${escapeHtml(finderDisplayCccd)}</p>
  <p><strong>2. BÊN NHẬN TÀI SẢN (BÊN B - NGƯỜI NHẬN):</strong><br/>
  - Họ và tên: ${escapeHtml(minutes.owner.fullName || "................................")} · SĐT: ${escapeHtml(minutes.owner.phone || "................................")}<br/>
  - Số CCCD / CMND: ${escapeHtml(ownerDisplayCccd)}</p>
  <h3>II. THÔNG TIN CHI TIẾT TÀI SẢN BÀN GIAO</h3>
  <table>
    <tr><td class="label">Số biên bản</td><td>${escapeHtml(minutes.documentNumber)}</td></tr>
    <tr><td class="label">Mã hồ sơ lịch hẹn</td><td>${escapeHtml(minutes.appointmentId)}</td></tr>
    <tr><td class="label">Tên tài sản</td><td><strong>${escapeHtml(minutes.itemTitle)}</strong></td></tr>
    <tr><td class="label">Số lượng bàn giao</td><td>${minutes.itemQuantity} món</td></tr>
    <tr><td class="label">Phụ kiện kèm theo</td><td>${escapeHtml(minutes.accessories || "Không có phụ kiện kèm theo")}</td></tr>
    <tr><td class="label">Tình trạng ngoại quan</td><td>${escapeHtml(minutes.conditionNotes)}</td></tr>
    <tr><td class="label">Địa điểm bàn giao</td><td>${escapeHtml(minutes.handoverLocation)}</td></tr>
    ${minutes.status === "DISPUTED" && minutes.disputeReason ? `<tr><td class="label">Ghi chú đối soát</td><td>${escapeHtml(minutes.disputeReason)}</td></tr>` : ""}
  </table>
  <h3>III. ĐIỀU KHOẢN CAM KẾT VÀ XÁC NHẬN</h3>
  <p><strong>1. Xác nhận giao nhận đủ tài sản:</strong> Bên B xác nhận đã kiểm tra kỹ lưỡng và nhận lại đúng, đủ toàn bộ tài sản nêu trên cùng phụ kiện kèm theo đúng với tình trạng nguyên vẹn được ghi nhận tại thời điểm bàn giao.</p>
  <p><strong>2. Trách nhiệm pháp lý &amp; thông tin CCCD:</strong> Hai bên cam kết chịu hoàn toàn trách nhiệm trước pháp luật về tính chính xác của thông tin cá nhân, số CCCD đã cung cấp và quyền sở hữu hợp pháp đối với tài sản.</p>
  <p><strong>3. Cam kết không khiếu nại:</strong> Hai bên tự chịu trách nhiệm về giao nhận trực tiếp và cam kết không khiếu nại đối với Cổng thông tin Thất lạc - Tìm kiếm, Phòng Dịch vụ Sinh viên và Trường Đại học FPT sau khi hoàn tất biên bản.</p>
  <div class="sigs">
    <div class="sig"><strong>NGƯỜI GIAO TÀI SẢN</strong><br/><small>(Ký và ghi rõ họ tên)</small><div class="sig-space">${minutes.finder.confirmedAt ? `Đã xác nhận điện tử lúc ${escapeHtml(formatAdministrativeTime(minutes.finder.confirmedAt))}` : ""}</div><strong>${escapeHtml(minutes.finder.fullName)}</strong></div>
    <div class="sig"><strong>NGƯỜI NHẬN TÀI SẢN</strong><br/><small>(Ký và ghi rõ họ tên)</small><div class="sig-space">${minutes.owner.confirmedAt ? `Đã xác nhận điện tử lúc ${escapeHtml(formatAdministrativeTime(minutes.owner.confirmedAt))}` : ""}</div><strong>${escapeHtml(minutes.owner.fullName || "................................")}</strong></div>
  </div>
</body>
</html>`;
}

export function DirectHandoverReceiptModal({ visible, minutes, onClose }: DirectHandoverReceiptModalProps) {
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  const city = extractCity(minutes.handoverLocation);
  const effectiveDate = minutes.owner.confirmedAt || minutes.finder.confirmedAt || minutes.handoverAt;
  const locationLine = formatAdministrativeDate(effectiveDate, city);
  const timeFormatted = formatAdministrativeTime(effectiveDate);
  const finderDisplayCccd = minutes.finder.cccd || minutes.finder.cccdMasked;
  const ownerDisplayCccd = minutes.owner.cccd || minutes.owner.cccdMasked || "................................";

  const handleExportOrPrint = async () => {
    setShareError(null);
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && typeof window.print === "function") {
        window.print();
      }
      return;
    }
    setSharing(true);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error("Thiết bị chưa hỗ trợ chia sẻ tệp.");
      }
      const safeDoc = minutes.documentNumber.replace(/[^\w.-]+/g, "_") || "bien-ban-ban-giao";
      const file = new File(Paths.cache, `${safeDoc}.html`);
      file.create({ overwrite: true });
      await file.write(buildPrintableHtml(minutes));
      await Sharing.shareAsync(file.uri, {
        mimeType: "text/html",
        dialogTitle: `Biên bản ${minutes.documentNumber}`,
      });
    } catch (error) {
      setShareError(error instanceof Error ? error.message : "Không thể xuất biên bản.");
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right", "bottom"]}>
        <View style={styles.toolbar}>
          <View style={styles.toolbarLeft}>
            <MaterialCommunityIcons name="file-document-outline" size={20} color={colors.primary} />
            <View style={styles.toolbarText}>
              <Text numberOfLines={1} style={styles.toolbarTitle}>Biên bản bàn giao A4</Text>
              <Text style={styles.toolbarSub}>{minutes.documentNumber}</Text>
            </View>
          </View>
          <View style={styles.toolbarActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleExportOrPrint()}
              disabled={sharing}
              style={styles.shareButton}
            >
              <MaterialCommunityIcons name={Platform.OS === "web" ? "printer-outline" : "share-variant-outline"} size={17} color={colors.surface} />
              <Text style={styles.shareButtonText}>{Platform.OS === "web" ? "In" : sharing ? "Đang xuất…" : "Chia sẻ"}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Đóng biên bản" onPress={onClose} style={styles.closeButton}>
              <MaterialCommunityIcons name="close" size={20} color={colors.ink} />
            </Pressable>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          {shareError ? <ErrorBanner message={shareError} /> : null}
          <View style={styles.paper}>
            <View style={styles.docHeader}>
              <View style={styles.docHeaderCol}>
                <Text style={styles.orgTitle}>TRƯỜNG ĐẠI HỌC FPT</Text>
                <Text style={styles.deptTitle}>CỔNG THÔNG TIN THẤT LẠC - TÌM KIẾM</Text>
                <View style={styles.divider} />
                <Text style={styles.docNum}>Số: {minutes.documentNumber}</Text>
              </View>
              <View style={styles.docHeaderCol}>
                <Text style={styles.nationalTitle}>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</Text>
                <Text style={styles.nationalMotto}>Độc lập - Tự do - Hạnh phúc</Text>
                <View style={styles.divider} />
                <Text style={styles.dateLocation}>{locationLine}</Text>
              </View>
            </View>

            <View style={styles.titleBlock}>
              <Text style={styles.docTitle}>BIÊN BẢN BÀN GIAO TÀI SẢN TRỰC TIẾP</Text>
              <Text style={styles.docSubtitle}>(V/v: Bàn giao, hoàn trả trực tiếp tài sản thất lạc giữa người nhặt và chủ sở hữu)</Text>
            </View>

            <Text style={styles.paragraph}>
              Hôm nay, vào hồi {timeFormatted}, tại {minutes.handoverLocation}, chúng tôi gồm có:
            </Text>

            <Text style={styles.sectionTitle}>I. CÁC BÊN THAM GIA BÀN GIAO</Text>
            <View style={styles.partyBox}>
              <Text style={styles.partyTitle}>1. ĐẠI DIỆN BÊN GIAO TÀI SẢN (BÊN A - NGƯỜI NHẶT ĐƯỢC):</Text>
              <Text style={styles.partyLine}>• Họ và tên: <Text style={styles.bold}>{minutes.finder.fullName}</Text></Text>
              <Text style={styles.partyLine}>• Số ĐT: <Text style={styles.bold}>{minutes.finder.phone}</Text></Text>
              <Text style={styles.partyLine}>• Số CCCD / CMND: <Text style={styles.bold}>{finderDisplayCccd}</Text></Text>
            </View>

            <View style={styles.partyBox}>
              <Text style={styles.partyTitle}>2. ĐẠI DIỆN BÊN NHẬN TÀI SẢN (BÊN B - NGƯỜI NHẬN):</Text>
              <Text style={styles.partyLine}>• Họ và tên: <Text style={styles.bold}>{minutes.owner.fullName || "................................"}</Text></Text>
              <Text style={styles.partyLine}>• Số ĐT: <Text style={styles.bold}>{minutes.owner.phone || "................................"}</Text></Text>
              <Text style={styles.partyLine}>• Số CCCD / CMND: <Text style={styles.bold}>{ownerDisplayCccd}</Text></Text>
            </View>

            <Text style={styles.sectionTitle}>II. THÔNG TIN CHI TIẾT TÀI SẢN BÀN GIAO</Text>
            <View style={styles.table}>
              <ReceiptRow label="Số biên bản" value={minutes.documentNumber} mono />
              <ReceiptRow label="Mã hồ sơ lịch hẹn" value={minutes.appointmentId} mono />
              <ReceiptRow label="Tên tài sản" value={minutes.itemTitle} bold />
              <ReceiptRow label="Số lượng bàn giao" value={`${minutes.itemQuantity} món`} />
              <ReceiptRow label="Phụ kiện kèm theo" value={minutes.accessories || "Không có phụ kiện kèm theo"} />
              <ReceiptRow label="Tình trạng ngoại quan" value={minutes.conditionNotes} />
              <ReceiptRow label="Địa điểm bàn giao" value={minutes.handoverLocation} />
              {minutes.status === "DISPUTED" && minutes.disputeReason ? (
                <ReceiptRow label="Ghi chú đối soát" value={minutes.disputeReason} />
              ) : null}
            </View>

            <Text style={styles.sectionTitle}>III. ĐIỀU KHOẢN CAM KẾT VÀ XÁC NHẬN</Text>
            <View style={styles.terms}>
              <Text style={styles.termParagraph}>Hai bên đã cùng nhau kiểm tra, đối chiếu thực tế và thống nhất bàn giao tài sản với các nội dung cam kết sau đây:</Text>
              <Text style={styles.termParagraph}><Text style={styles.bold}>1. Xác nhận giao nhận đủ tài sản:</Text> Bên B (Người nhận) xác nhận đã kiểm tra kỹ lưỡng, đối chiếu thông tin và nhận lại đúng, đủ toàn bộ tài sản nêu trên cùng phụ kiện kèm theo đúng với tình trạng nguyên vẹn được ghi nhận tại thời điểm bàn giao, không phát sinh hư hỏng hay thiếu hụt nào.</Text>
              <Text style={styles.termParagraph}><Text style={styles.bold}>2. Trách nhiệm pháp lý &amp; thông tin CCCD:</Text> Hai bên cam kết chịu hoàn toàn trách nhiệm trước pháp luật về tính chính xác, trung thực của các thông tin cá nhân, số CCCD đã cung cấp và quyền sở hữu hợp pháp đối với tài sản được bàn giao. Dữ liệu CCCD được mã hóa, lưu trữ an toàn phục vụ đối soát theo quy định.</Text>
              <Text style={styles.termParagraph}><Text style={styles.bold}>3. Cam kết không khiếu nại:</Text> Hai bên cam đoan tự chịu trách nhiệm về giao nhận trực tiếp và không có bất kỳ khiếu nại, khiếu kiện nào đối với Cổng thông tin Thất lạc - Tìm kiếm, Phòng Dịch vụ Sinh viên và Trường Đại học FPT sau khi đã xác nhận hoàn tất biên bản.</Text>
              <Text style={styles.termParagraph}>Biên bản được lập thành 02 (hai) bản có giá trị đối chiếu như nhau và được lưu trữ điện tử trên hệ thống. Biên bản có hiệu lực kể từ thời điểm hai bên xác nhận.</Text>
            </View>

            <View style={styles.signatures}>
              <View style={styles.signatureCol}>
                <Text style={styles.sigRole}>NGƯỜI GIAO TÀI SẢN</Text>
                <Text style={styles.sigGuide}>(Ký và ghi rõ họ tên)</Text>
                <View style={styles.sigStamp}>
                  {minutes.finder.confirmedAt ? (
                    <Text style={styles.sigStampText}>Đã xác nhận điện tử lúc {formatAdministrativeTime(minutes.finder.confirmedAt)}</Text>
                  ) : null}
                </View>
                <Text style={styles.sigName}>{minutes.finder.fullName}</Text>
              </View>
              <View style={styles.signatureCol}>
                <Text style={styles.sigRole}>NGƯỜI NHẬN TÀI SẢN</Text>
                <Text style={styles.sigGuide}>(Ký và ghi rõ họ tên)</Text>
                <View style={styles.sigStamp}>
                  {minutes.owner.confirmedAt ? (
                    <Text style={styles.sigStampText}>Đã xác nhận điện tử lúc {formatAdministrativeTime(minutes.owner.confirmedAt)}</Text>
                  ) : null}
                </View>
                <Text style={styles.sigName}>{minutes.owner.fullName || "................................"}</Text>
              </View>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function ReceiptRow({ label, value, bold = false, mono = false }: { label: string; value: string; bold?: boolean; mono?: boolean }) {
  return (
    <View style={styles.tableRow}>
      <Text style={styles.tableLabel}>{label}</Text>
      <Text style={[styles.tableValue, bold && styles.bold, mono && styles.mono]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#E2E8F0" },
  toolbar: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.sm,
  },
  toolbarLeft: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  toolbarText: { flex: 1 },
  toolbarTitle: { color: colors.ink, fontSize: 15, fontWeight: "800" },
  toolbarSub: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  toolbarActions: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  shareButton: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  shareButtonText: { color: colors.surface, fontSize: 12, fontWeight: "800" },
  closeButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: radii.control, backgroundColor: colors.surfaceMuted },
  scrollContent: { padding: spacing.md, gap: spacing.md, maxWidth: 780, alignSelf: "center", width: "100%" },
  paper: {
    backgroundColor: colors.surface,
    padding: spacing.lg,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    gap: spacing.md,
  },
  docHeader: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: spacing.md },
  docHeaderCol: { flex: 1, minWidth: 180, alignItems: "center", gap: 2 },
  orgTitle: { fontSize: 12, fontWeight: "900", color: "#0F172A", textAlign: "center" },
  deptTitle: { fontSize: 11, fontWeight: "800", color: "#1E293B", textAlign: "center" },
  nationalTitle: { fontSize: 11, fontWeight: "900", color: "#0F172A", textAlign: "center" },
  nationalMotto: { fontSize: 11, fontWeight: "700", fontStyle: "italic", color: "#1E293B", textAlign: "center" },
  divider: { width: 72, height: 1, backgroundColor: "#64748B", marginVertical: 4 },
  docNum: { fontSize: 11, color: "#334155", fontWeight: "700" },
  dateLocation: { fontSize: 11, color: "#334155", fontStyle: "italic", textAlign: "center" },
  titleBlock: { alignItems: "center", gap: 4, marginVertical: spacing.xs },
  docTitle: { fontSize: 16, fontWeight: "900", color: "#0F172A", textAlign: "center" },
  docSubtitle: { fontSize: 12, fontStyle: "italic", color: "#475569", textAlign: "center" },
  paragraph: { fontSize: 13, lineHeight: 20, color: "#1E293B" },
  sectionTitle: { fontSize: 13, fontWeight: "900", color: "#0F172A", marginTop: spacing.xs },
  partyBox: { padding: spacing.sm, borderRadius: 8, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#E2E8F0", gap: 3 },
  partyTitle: { fontSize: 12, fontWeight: "800", color: "#0F172A", marginBottom: 2 },
  partyLine: { fontSize: 12, lineHeight: 18, color: "#334155" },
  table: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 6, overflow: "hidden" },
  tableRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#E2E8F0", padding: spacing.sm, gap: spacing.sm },
  tableLabel: { width: 120, fontSize: 12, fontWeight: "700", color: "#334155" },
  tableValue: { flex: 1, fontSize: 12, lineHeight: 18, color: "#0F172A" },
  bold: { fontWeight: "800" },
  mono: { fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }), fontSize: 11 },
  terms: { gap: spacing.xs },
  termParagraph: { fontSize: 12, lineHeight: 18, color: "#1E293B" },
  signatures: { flexDirection: "row", gap: spacing.md, marginTop: spacing.sm, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: "#E2E8F0" },
  signatureCol: { flex: 1, alignItems: "center", gap: 3 },
  sigRole: { fontSize: 12, fontWeight: "900", color: "#0F172A", textAlign: "center" },
  sigGuide: { fontSize: 11, fontStyle: "italic", color: "#64748B" },
  sigStamp: { minHeight: 54, justifyContent: "center", alignItems: "center", paddingVertical: spacing.xs },
  sigStampText: { fontSize: 11, fontStyle: "italic", color: "#15803D", textAlign: "center" },
  sigName: { fontSize: 12, fontWeight: "800", color: "#0F172A", textAlign: "center" },
});
