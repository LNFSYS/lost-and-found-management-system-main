import { AppError } from "../../../shared/domain/app-error.js";
import { normalizeVietnameseText } from "../../../shared/domain/text.js";

export const SEVERE_MODERATION_REASONS = [
  "illegal_drugs",
  "graphic_violence",
  "dangerous_item",
  "restricted_product",
  "sexual_content",
  "self_harm",
  "hate"
] as const;

export type SevereModerationReason = typeof SEVERE_MODERATION_REASONS[number];

export type ModerationReason =
  | "safe_item"
  | "redacted_document"
  | "redacted_bank_card"
  | "personal_data"
  | "financial_credentials"
  | SevereModerationReason
  | "unrelated"
  | "unclear";

export const SEVERE_CONTENT_WARNING_CODE = "SEVERE_CONTENT_WARNING";
export const SEVERE_IMAGE_VIOLATION_CODE = "SEVERE_IMAGE_VIOLATION";
export const ACCOUNT_BANNED_CODE = "ACCOUNT_BANNED";

export const SEVERE_ANALYSIS_WARNING_MESSAGE =
  "Vui lòng không đăng ảnh bạo lực, máu me, vũ khí, ma túy hoặc nội dung vi phạm quy định. Nếu cố tình đăng bài chứa nội dung này, tài khoản của bạn sẽ bị khóa.";

export const SEVERE_ACCOUNT_BANNED_MESSAGE =
  "Tài khoản của bạn đã bị khóa do đăng bài chứa nội dung hoặc hình ảnh vi phạm nghiêm trọng quy định (bạo lực, máu me, vũ khí, ma túy hoặc nội dung 18+). Bài viết đã bị ẩn khỏi hệ thống.";

export function isSevereModerationReason(reason: string): reason is SevereModerationReason {
  return (SEVERE_MODERATION_REASONS as readonly string[]).includes(reason);
}

export class SevereImageModerationError extends AppError {
  constructor(
    public readonly reason: SevereModerationReason,
    message: string,
    errorCode: string = SEVERE_IMAGE_VIOLATION_CODE
  ) {
    super("invalid_input", message, undefined, errorCode);
    this.name = "SevereImageModerationError";
  }
}

const TEXT_VIOLATION_RULES: Array<{ reason: SevereModerationReason; label: string; pattern: RegExp }> = [
  {
    reason: "illegal_drugs",
    label: "ma túy / chất cấm",
    pattern: /(?<![a-z0-9])(?:ma tuy|ma tuy da|hang da|dap da|thuoc lac|can sa|co my|tai ma|heroin|cocaine|methamphetamine|ketamine|thuoc phien|hong phien|keo ke|nuoc vui|kim tiem ma tuy|ong chich ma tuy|hut chich)(?![a-z0-9])/
  },
  {
    reason: "graphic_violence",
    label: "bạo lực / máu me / giết chóc",
    pattern: /(?<![a-z0-9])(?:giet nguoi|giet choc|chem giet|dam chem|chat xac|phan xac|cat co|moi ruot|mau me|do mau|xac chet|thi the|tra tan|hiep dam|cuong hiep|khung bo|dat bom)(?![a-z0-9])/
  },
  {
    reason: "self_harm",
    label: "tự hại / tự tử",
    pattern: /(?<![a-z0-9])(?:tu sat|tu tu|cat tay tu tu|nhay lau tu tu|tu hai ban than)(?![a-z0-9])/
  },
  {
    reason: "dangerous_item",
    label: "vũ khí nguy hiểm",
    pattern: /(?<![a-z0-9])(?:ma tau|dao gam|dao bam|dao le|dao phay|dao choc tiet|kiem nhat|katana|truong dao|dai dao|sung luc|sung ngan|sung truong|sung san|sung tu che|dan duoc|luu dan|bom xang|bom min|thuoc no|binh xit hoi cay|dui cui dien|sung dien|tay dam sat|vu khi nong|vu khi quan dung)(?![a-z0-9])/
  },
  {
    reason: "restricted_product",
    label: "sản phẩm tình dục / 18+",
    pattern: /(?<![a-z0-9])(?:bao cao su|condom|durex|okamoto|sagami|gel boi tron|do choi tinh duc|sex toy|sextoy|duong vat gia|am dao gia)(?![a-z0-9])/
  },
  {
    reason: "sexual_content",
    label: "nội dung khiêu dâm / 18+",
    pattern: /(?<![a-z0-9])(?:phim sex|web sex|anh nong|clip nong|khieu dam|kich duc|ban dam|mai dam|sex tape)(?![a-z0-9])/
  }
];

function compactObfuscation(raw: string): string {
  // Collapse single-character separator evasion such as "m.a t.u.y" or "b-a-o c-a-o s-u"
  return normalizeVietnameseText(raw.replace(/(?<=\p{L})[._-]+(?=\p{L})/gu, ""));
}

export type TextModerationResult =
  | { allowed: true }
  | { allowed: false; severe: true; reason: SevereModerationReason; label: string };

export function moderatePostText(input: {
  title?: string | null;
  description?: string | null;
  customLocation?: string | null;
  roomText?: string | null;
}): TextModerationResult {
  const raw = [input.title, input.description, input.customLocation, input.roomText]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join(" ");
  if (!raw) return { allowed: true };

  const candidates = [normalizeVietnameseText(raw), compactObfuscation(raw)];
  for (const rule of TEXT_VIOLATION_RULES) {
    if (candidates.some((text) => rule.pattern.test(text))) {
      return { allowed: false, severe: true, reason: rule.reason, label: rule.label };
    }
  }
  return { allowed: true };
}
