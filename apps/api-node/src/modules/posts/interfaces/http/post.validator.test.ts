import assert from "node:assert/strict";
import test from "node:test";
import { normalizeVietnameseText } from "../../../../shared/domain/text.js";
import { createPostSchema } from "./post.validator.js";

const uuid = "11111111-1111-4111-8111-111111111111";
const basePost = {
  title: "Mat vi sinh vien",
  description: "Vi mau den co the sinh vien ben trong",
  categoryId: uuid,
  areaId: uuid,
  contactInfo: "email@example.com",
  lostFoundAt: new Date(Date.now() - 60_000).toISOString()
};

test("post rejects future incident time", () => {
  const result = createPostSchema.safeParse({
    ...basePost,
    type: "LOST",
    lostFoundAt: new Date(Date.now() + 60_000).toISOString()
  });
  assert.equal(result.success, false);
});

test("FOUND requires a handover point or valid storage location", () => {
  const result = createPostSchema.safeParse({
    ...basePost,
    type: "FOUND",
    areaId: undefined
  });
  assert.equal(result.success, false);
});

test("PRIVATE_DETAILS applies only to FOUND posts", () => {
  const result = createPostSchema.safeParse({
    ...basePost,
    type: "LOST",
    visibilityMode: "PRIVATE_DETAILS"
  });
  assert.equal(result.success, false);
});

test("normalizes Vietnamese search text without encoding-sensitive literals", () => {
  assert.equal(normalizeVietnameseText("Điện thoại đánh rơi"), "dien thoai danh roi");
});

test("post validates that lostFoundEndAt is after lostFoundAt", () => {
  const now = Date.now();
  // Valid range: 3 hours ago to 1 hour ago
  const valid = createPostSchema.safeParse({
    ...basePost,
    type: "LOST",
    lostFoundAt: new Date(now - 3 * 3600_000).toISOString(),
    lostFoundEndAt: new Date(now - 1 * 3600_000).toISOString()
  });
  assert.equal(valid.success, true);

  // Invalid range: end is before start
  const invalid = createPostSchema.safeParse({
    ...basePost,
    type: "LOST",
    lostFoundAt: new Date(now - 1 * 3600_000).toISOString(),
    lostFoundEndAt: new Date(now - 3 * 3600_000).toISOString()
  });
  assert.equal(invalid.success, false);
});

test("post accepts transit locations for LOST item route", () => {
  const result = createPostSchema.safeParse({
    ...basePost,
    type: "LOST",
    areaId: undefined, // No single areaId, using transitLocations instead
    transitLocations: [
      { areaId: uuid, roomText: "Phòng 312", timeEstimateText: "7:00 - 8:30" },
      { areaId: uuid, roomText: "Phòng 311", timeEstimateText: "8:45 - 9:45" },
      { customLocation: "Căn tin", timeEstimateText: "9:50 - 10:30" }
    ]
  });
  assert.equal(result.success, true);
});
