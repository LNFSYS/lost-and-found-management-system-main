import { Eye, Sparkles } from "lucide-react";
import type { DamageAnalysisResult } from "../services/api";

export function formatConditionLabel(grade: string): string {
  const match = grade.match(/^Grade\s+[A-D]\+?\s*\((.*)\)$/i);
  if (match && match[1]) return match[1].trim();
  return grade.replace(/^Grade\s+[A-D]\+?\s*-?\s*/i, "").trim() || grade;
}

export function getConditionBadgeStyle(score: number) {
  if (score >= 90) return { bg: "#dcfce7", color: "#166534" };
  if (score >= 75) return { bg: "#dbeafe", color: "#1e40af" };
  if (score >= 50) return { bg: "#fef3c7", color: "#92400e" };
  return { bg: "#fee2e2", color: "#991b1b" };
}

export function cleanAutoConditionNotes(notes: string, autoNote?: string): string {
  let cleaned = notes;
  if (autoNote && cleaned.includes(autoNote)) {
    cleaned = cleaned.replace(autoNote, "");
  }
  return cleaned
    .split("\n")
    .map(line => line.trim())
    .filter(line => Boolean(line) && !line.startsWith("[AI Đánh giá:") && !line.startsWith("Tình trạng:"))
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
  onTogglePreview
}: DamageInspectionReportProps) {
  const badgeStyle = getConditionBadgeStyle(result.conditionScore);
  return (
    <section
      className="intake-card intake-damage-report"
      style={{
        padding: "14px 16px",
        borderRadius: "10px",
        border: "1px solid #cbd5e1",
        background: "#f8fafc"
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <Sparkles size={18} color="#2563eb" />
          <strong style={{ fontSize: "0.92rem", color: "#0f172a" }}>Tình trạng nhận diện:</strong>
          <span
            style={{
              padding: "3px 10px",
              borderRadius: "999px",
              fontSize: "0.82rem",
              fontWeight: 700,
              background: badgeStyle.bg,
              color: badgeStyle.color
            }}
          >
            {formatConditionLabel(result.grade)}
          </span>
        </div>
        {result.annotatedImage && (
          <button
            type="button"
            className="secondary-button"
            style={{ padding: "5px 10px", fontSize: "0.8rem", display: "inline-flex", alignItems: "center", gap: "5px" }}
            onClick={onTogglePreview}
          >
            <Eye size={14} />
            {showPreview ? "Ẩn ảnh khoanh vùng" : "Xem ảnh khoanh vùng lỗi"}
          </button>
        )}
      </div>
      <p style={{ margin: "6px 0 2px 0", fontSize: "0.85rem", color: "#334155" }}>
        {result.statusText} · Phát hiện <strong>{result.totalDefects}</strong> khuyết tật
        {result.totalDefects > 0 && ` (${Object.entries(result.defectCounts).map(([name, count]) => `${count} ${name}`).join(", ")})`}
        {`, diện tích ảnh hưởng ~${result.damagePercentage}%.`}
      </p>
      <p style={{ margin: "2px 0 0 0", fontSize: "0.78rem", color: "#64748b" }}>
        * Đã tự động cập nhật vào ô &quot;{updatedFieldLabel}&quot;. Bạn có thể kiểm tra và chỉnh sửa lại nếu cần.
      </p>
      {showPreview && result.annotatedImage && (
        <div style={{ marginTop: "10px", textAlign: "center", background: "#0f172a", borderRadius: "6px", padding: "8px" }}>
          <img
            src={result.annotatedImage}
            alt="Ảnh khoanh vùng vết xước"
            style={{ maxHeight: "280px", maxWidth: "100%", objectFit: "contain", borderRadius: "4px" }}
          />
          <p style={{ color: "#94a3b8", fontSize: "0.75rem", margin: "4px 0 0 0" }}>
            Mô hình nhận diện vết xước/lỗi và đánh dấu bằng khung viền kèm tên lỗi &amp; độ tin cậy.
          </p>
        </div>
      )}
    </section>
  );
}
