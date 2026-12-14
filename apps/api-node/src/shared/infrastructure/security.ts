import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";

export function id() {
  return randomUUID();
}

export function hashToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function randomOtp() {
  return randomInt(100000, 1_000_000).toString();
}

export function randomToken() {
  return randomBytes(48).toString("base64url");
}

export function createPiiCipher(secret: string) {
  const key = createHash("sha256").update(`lnfs-pii-v1:${secret}`).digest();
  return {
    encrypt(plain: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
    },
    decrypt(payload: string): string {
      const [version, ivB64, tagB64, dataB64] = payload.split(":");
      if (version !== "v1" || !ivB64 || !tagB64 || !dataB64) {
        throw new Error("Invalid encrypted PII payload");
      }
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
      decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
      return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64url")), decipher.final()]).toString("utf8");
    },
    hash(plain: string): string {
      return createHmac("sha256", key).update(plain).digest("hex");
    }
  };
}

export { normalizeEmail } from "../domain/text.js";
