import { test } from "node:test";
import assert from "node:assert/strict";
import { createGeminiWarehouseConversationAnalyzer } from "./gemini-warehouse-conversation-analyzer.js";

for (const receivedAt of ["2026-12-05T08:00:00+07:00", null]) {
  test(`intake preserves extracted reception time: ${receivedAt}`, async () => {
    const analyzer = createGeminiWarehouseConversationAnalyzer({
      apiKey: "test", model: "test", timeoutMs: 1000,
      request: async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        assert.match(body.contents[0].parts[0].text, /Asia\/Ho_Chi_Minh/);
        assert.ok(body.generationConfig.responseJsonSchema.properties.fields.required.includes("receivedAt"));
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({
          fields: { itemName: null, description: null, categoryName: null, areaName: null,
            buildingName: null, roomText: null, finderName: null, finderContact: null,
            conditionNotes: null, accessories: null, receivedQuantity: null, receivedAt },
          accepted: true, rejectionReason: null, assistantMessage: "Please review", warnings: []
        }) }] } }] }), { status: 200 });
      }
    });
    const result = await analyzer.analyze({ mode: "INTAKE", messages: [{ role: "user", content: "hom nay luc 8h sang" }],
      catalog: { categories: [], areas: [], buildings: [], handoverPoints: [] }, claims: [] });
    assert.equal(result.mode, "INTAKE");
    if (result.mode === "INTAKE") assert.equal(result.fields.receivedAt, receivedAt);
  });
}
