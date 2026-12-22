import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { colors, radii, spacing } from "@/constants/theme";
import type { DamageAnalysisResult } from "@/services/api";

export function formatConditionLabel(grade: string): string {
  const match = grade.match(/^Grade\s+[A-D]\+?\s*\((.*)\)$/i);
  if (match && match[1]) return match[1].trim();
  return grade.replace(/^Grade\s+[A-D]\+?\s*-?\s*/i, "").trim() || grade;
}

export function getConditionBadgeStyle(score: number): { backgroundColor: string; color: string } {
  if (score >= 90) return { backgroundColor: "#DCFCE7", color: "#166534" };
  if (score >= 75) return { backgroundColor: "#DBEAFE", color: "#1E40AF" };
  if (score >= 50) return { backgroundColor: "#FEF3C7", color: "#92400E" };
  return { backgroundColor: "#FEE2E2", color: "#991B1B" };
}

export function cleanAutoConditionNotes(notes: string, autoNote?: string): string {
  let cleaned = notes;
  if (autoNote && cleaned.includes(autoNote)) {
    cleaned = cleaned.replace(autoNote, "");
  }
  return cleaned
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => Boolean(line) && !line.startsWith("[AI Đánh giá:") && !line.startsWith("Tình trạng:"))
    .join("\n")
    .trim();
}

export function buildDamageConditionNote(result: DamageAnalysisResult): string {
  const conditionLabel = formatConditionLabel(result.grade);
  const defectSummary = Object.entries(result.defectCounts)
    .map(([name, count]) => `${count} ${name}`)
    .join(", ");
  return result.totalDefects > 0
    ? `Tình trạng: ${conditionLabel}. ${result.statusText} Phát hiện ${result.totalDefects} khuyết tật (${defectSummary}), diện tích ảnh hưởng ~${result.damagePercentage}%.`
    : `Tình trạng: ${conditionLabel}. ${result.statusText} Bề mặt liền lạc, không phát hiện vết xước/lỗi đáng kể.`;
}

interface DamageInspectionReportProps {
  result: DamageAnalysisResult;
  updatedFieldLabel: string;
  showPreview: boolean;
  onTogglePreview: () => void;
}

export function DamageInspectionReport({
  result,
  updatedFieldLabel,
  showPreview,
  onTogglePreview,
}: DamageInspectionReportProps) {
  const badgeStyle = getConditionBadgeStyle(result.conditionScore);
  const defectSummary = Object.entries(result.defectCounts)
    .map(([name, count]) => `${count} ${name}`)
    .join(", ");

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <MaterialCommunityIcons name="creation" size={17} color={colors.primary} />
          <Text style={styles.title}>Tình trạng nhận diện:</Text>
          <View style={[styles.badge, { backgroundColor: badgeStyle.backgroundColor }]}>
            <Text style={[styles.badgeText, { color: badgeStyle.color }]}>{formatConditionLabel(result.grade)}</Text>
          </View>
        </View>
        {result.annotatedImage ? (
          <Pressable
            accessibilityRole="button"
            onPress={onTogglePreview}
            style={styles.toggleBtn}
          >
            <MaterialCommunityIcons name={showPreview ? "eye-off-outline" : "eye-outline"} size={15} color={colors.primary} />
            <Text style={styles.toggleBtnText}>{showPreview ? "Ẩn ảnh khoanh vùng" : "Xem ảnh khoanh vùng lỗi"}</Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.summary}>
        {result.statusText} · Phát hiện <Text style={styles.bold}>{result.totalDefects}</Text> khuyết tật
        {result.totalDefects > 0 && defectSummary ? ` (${defectSummary})` : ""}
        {`, diện tích ảnh hưởng ~${result.damagePercentage}%.`}
      </Text>

      <Text style={styles.hint}>
        * Đã tự động cập nhật vào ô &quot;{updatedFieldLabel}&quot;. Bạn có thể kiểm tra và chỉnh sửa lại nếu cần.
      </Text>

      {showPreview && result.annotatedImage ? (
        <View style={styles.previewBox}>
          <Image
            source={{ uri: result.annotatedImage }}
            style={styles.previewImage}
            resizeMode="contain"
            accessibilityLabel="Ảnh khoanh vùng vết xước"
          />
          <Text style={styles.previewCaption}>
            Mô hình nhận diện vết xước/lỗi và đánh dấu bằng khung viền kèm tên lỗi &amp; độ tin cậy.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
    gap: spacing.xs,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  title: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0F172A",
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "800",
  },
  toggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.primary,
  },
  summary: {
    fontSize: 12,
    lineHeight: 18,
    color: "#334155",
  },
  bold: {
    fontWeight: "800",
  },
  hint: {
    fontSize: 11,
    lineHeight: 16,
    color: "#64748B",
  },
  previewBox: {
    marginTop: spacing.xs,
    padding: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: "#0F172A",
    alignItems: "center",
    gap: 6,
  },
  previewImage: {
    width: "100%",
    height: 220,
    borderRadius: 4,
  },
  previewCaption: {
    fontSize: 11,
    lineHeight: 16,
    color: "#94A3B8",
    textAlign: "center",
  },
});
