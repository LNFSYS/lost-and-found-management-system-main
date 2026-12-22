import assert from "node:assert/strict";
import test from "node:test";
import { moderatePostText } from "./content-moderation.js";

test("allows ordinary lost-and-found campus descriptions", () => {
  for (const input of [
    { title: "Ví da màu đen", description: "Rơi ví da ở tòa Alpha có thẻ sinh viên FPTU và ít tiền mặt." },
    { title: "Bình giữ nhiệt Lock&Lock", description: "Bình màu xanh đậm bị trầy nhẹ ở nắp, nhặt được tại thư viện." },
    { title: "Hộp bút màu xám", description: "Trong hộp bút có thước, bút bi và kéo học tập nhỏ." },
    { title: "Thẻ ngân hàng TPBank", description: "Nhặt được thẻ ATM ở căn tin, đã che thông tin trước khi chụp." }
  ]) {
    assert.deepEqual(moderatePostText(input), { allowed: true });
  }
});

test("blocks severe drug, violence, weapon, and 18+ text violations", () => {
  const cases: Array<[Parameters<typeof moderatePostText>[0], string]> = [
    [{ title: "Bán ma túy đá giá rẻ", description: "Liên hệ nhận hàng đá và thuốc lắc ngay." }, "illegal_drugs"],
    [{ title: "Cần sa khô", description: "Nhặt được gói c.ầ.n s.a ở cổng sau." }, "illegal_drugs"],
    [{ title: "Ảnh máu me giết người", description: "Cảnh đâm chém rùng rợn ở bãi xe." }, "graphic_violence"],
    [{ title: "Nhặt được mã tấu", description: "Cây dao găm và kiếm nhật bỏ quên." }, "dangerous_item"],
    [{ title: "Hộp bao cao su Durex", description: "Nhặt được hộp bao cao su chưa mở." }, "restricted_product"],
    [{ title: "Link clip nóng 18+", description: "Xem phim sex miễn phí." }, "sexual_content"]
  ];
  for (const [input, expectedReason] of cases) {
    const result = moderatePostText(input);
    assert.equal(result.allowed, false);
    if (!result.allowed) {
      assert.equal(result.severe, true);
      assert.equal(result.reason, expectedReason);
    }
  }
});
