import assert from "node:assert/strict";
import test from "node:test";
import { createPiiCipher, hashToken, normalizeEmail, randomOtp, randomToken } from "./security.js";

test("normalizes email and creates non-plaintext token hashes", () => {
  assert.equal(normalizeEmail("  Test@Example.COM "), "test@example.com");
  assert.notEqual(hashToken("secret"), "secret");
  assert.equal(hashToken("secret").length, 64);
});

test("creates a six-digit OTP and high-entropy refresh token", () => {
  assert.match(randomOtp(), /^\d{6}$/);
  assert.ok(randomToken().length >= 60);
});

test("encrypts, decrypts, and hashes sensitive CCCD values without exposing plaintext", () => {
  const cipher = createPiiCipher("test-pii-secret-key");
  const encrypted = cipher.encrypt("048203001234");
  assert.notEqual(encrypted, "048203001234");
  assert.ok(!encrypted.includes("048203001234"));
  assert.equal(cipher.decrypt(encrypted), "048203001234");
  assert.equal(cipher.hash("048203001234").length, 64);
});
