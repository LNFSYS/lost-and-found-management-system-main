import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { createPostRoutes } from "./post.routes.js";
import { createPostController } from "./post.controller.js";
import { createAuthMiddleware } from "../../../../shared/interfaces/http/auth.middleware.js";
import { errorHandler } from "../../../../shared/interfaces/http/error-handler.js";
import type { AccessTokenPayload } from "../../../../shared/domain/auth.js";

test("management list permits Staff/Admin and hidden status without widening the public list", async () => {
  let calls = 0;
  const controller = createPostController({ postService: { listBoard: async (filters: any) => { calls++; assert.equal(filters.status, "HIDDEN"); return { items: [] }; } } as any, geminiImageService: {} as any, illustrations: {} as any });
  const auth = createAuthMiddleware({ authService: { validateAccessSession: async () => true }, verifyAccessToken: token => jwt.verify(token, "test-secret") as AccessTokenPayload });
  const app = express();
  app.use("/posts", createPostRoutes({ postController: controller, auth }));
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1"); await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/posts`;
  try {
    assert.equal((await fetch(base + "/management?status=HIDDEN")).status, 401);
    for (const role of ["USER", "STAFF", "ADMIN"]) {
      const authorization = `Bearer ${jwt.sign({ sub: "viewer", roles: [role], sessionVersion: 0 }, "test-secret", { expiresIn: "1h" })}`;
      const result = await fetch(base + "/management?status=HIDDEN", { headers: { authorization } });
      assert.equal(result.status, role === "USER" ? 403 : 200);
      if (role !== "USER") assert.equal(result.headers.get("cache-control"), "private, no-store");
    }
    assert.equal(calls, 2);
    assert.equal((await fetch(base + "?status=HIDDEN")).status, 422);
    assert.equal(calls, 2);
  } finally { server.close(); server.closeAllConnections(); await once(server, "close"); }
});
