import { AppError } from "../../../shared/domain/app-error.js";

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const HTML_ANGLE_RE = /[<>]/;

export function normalizeCitizenId(raw: string): string {
  const cleaned = raw.replace(/[\s.-]+/g, "").trim();
  if (!/^\d{12}$/.test(cleaned)) {
    throw new AppError("invalid_input", "Số CCCD phải gồm đúng 12 chữ số");
  }
  return cleaned;
}

export function maskCitizenId(cccd: string): string {
  const digits = cccd.replace(/\D/g, "");
  const tail = digits.slice(-4).padStart(4, "*");
  return `********${tail}`;
}

export function normalizeHandoverPhone(raw: string): string {
  const cleaned = raw.trim();
  if (CONTROL_CHARS_RE.test(cleaned) || HTML_ANGLE_RE.test(cleaned) || !/^[0-9+\s().-]{9,20}$/.test(cleaned)) {
    throw new AppError("invalid_input", "Số điện thoại phải có từ 9 đến 20 ký tự hợp lệ");
  }
  return cleaned;
}

export function normalizePersonName(raw: string, label = "Họ và tên"): string {
  const cleaned = raw.trim();
  if (cleaned.length < 2 || cleaned.length > 160 || CONTROL_CHARS_RE.test(cleaned) || HTML_ANGLE_RE.test(cleaned)) {
    throw new AppError("invalid_input", `${label} phải có từ 2 đến 160 ký tự và không chứa ký tự đặc biệt`);
  }
  return cleaned;
}

export function normalizeHandoverText(raw: string, label: string, min: number, max: number): string {
  const cleaned = raw.trim();
  if (cleaned.length < min || cleaned.length > max || HTML_ANGLE_RE.test(cleaned)) {
    throw new AppError("invalid_input", `${label} phải có từ ${min} đến ${max} ký tự và không chứa ký tự HTML`);
  }
  return cleaned;
}

export function generateDocumentNumber(appointmentId: string, date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const suffix = appointmentId.replaceAll("-", "").slice(0, 6).toUpperCase();
  return `BBTT-${y}${m}${d}-${suffix}`;
}
