import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { env } from "../../../../shared/infrastructure/config/env.js";
import { createAuthMiddleware } from "../../../../shared/interfaces/http/auth.middleware.js";
import { errorHandler } from "../../../../shared/interfaces/http/error-handler.js";
import type { AccessTokenPayload, Role } from "../../../../shared/domain/auth.js";
import { createAppointmentRoutes } from "./appointment.routes.js";
import { createStaffDirectHandoverRoutes } from "./staff-direct-handover.routes.js";
import type { createAppointmentUseCases } from "../../application/appointment.use-cases.js";

function makeAccessToken(roles: Role[] = ["USER"]) {
  return jwt.sign({ sub: "user-test", email: "user@example.com", roles, sessionVersion: 0 }, env.jwtAccessSecret, { expiresIn: "1h" });
}

test("appointment shortcut routes validate body with Zod schemas", async () => {
  let capturedActInput: any = null;

  const mockService = {
    async get(_userId: string, _id: string) {
      return { id: "11111111-1111-4111-8111-111111111111", version: 1 };
    },
    async act(userId: string, appointmentId: string, payload: any) {
      capturedActInput = { userId, appointmentId, payload };
      return { id: appointmentId, status: "ACCEPTED", version: payload.version + 1 };
    }
  } as unknown as ReturnType<typeof createAppointmentUseCases>;

  const auth = createAuthMiddleware({
    authService: { validateAccessSession: async () => true },
    verifyAccessToken: (token) => jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload
  });

  const routes = createAppointmentRoutes(mockService, auth);
  const app = express();
  app.use(express.json());
  app.use("/api/appointments", routes);
  app.use(errorHandler);

  const server = app.listen(0);
  await once(server, "listening");
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api/appointments`;
  const appointmentId = "11111111-1111-4111-8111-111111111111";

  try {
    const token = makeAccessToken(["USER"]);

    // 1. Invalid/unknown property in /accept body -> 422 Unprocessable Entity
    const invalidAcceptRes = await fetch(`${baseUrl}/${appointmentId}/accept`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ unknownProperty: "attack", version: 1 })
    });
    assert.equal(invalidAcceptRes.status, 422);

    // 2. Valid empty body in /accept -> 200 OK
    const validAcceptRes = await fetch(`${baseUrl}/${appointmentId}/accept`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({})
    });
    assert.equal(validAcceptRes.status, 200);
    assert.equal(capturedActInput.payload.action, "ACCEPT");
    assert.equal(capturedActInput.payload.version, 1);

    // 3. Valid /reject with reason
    const validRejectRes = await fetch(`${baseUrl}/${appointmentId}/reject`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ reason: "Bận việc đột xuất", version: 2 })
    });
    assert.equal(validRejectRes.status, 200);
    assert.equal(capturedActInput.payload.action, "REJECT");
    assert.equal(capturedActInput.payload.reason, "Bận việc đột xuất");
    assert.equal(capturedActInput.payload.version, 2);

    // 4. Invalid extra field in /cancel -> 422
    const invalidCancelRes = await fetch(`${baseUrl}/${appointmentId}/cancel`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ maliciousField: true })
    });
    assert.equal(invalidCancelRes.status, 422);

    // 5. Valid /confirm-handover
    const validConfirmRes = await fetch(`${baseUrl}/${appointmentId}/confirm-handover`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ physicallyChecked: true })
    });
    assert.equal(validConfirmRes.status, 200);
    assert.equal(capturedActInput.payload.action, "CONFIRM");
    assert.equal(capturedActInput.payload.physicallyChecked, true);
  } finally {
    server.close();
  }
});

test("direct handover minutes routes and staff direct-handover routes enforce schemas and roles", async () => {
  let capturedConfirm: any = null;
  let capturedInspect: any = null;

  const mockService = {
    async getMinutes() {
      return { appointmentId: "11111111-1111-4111-8111-111111111111", minutes: null };
    },
    async saveMinutesDraft(_userId: string, appointmentId: string, body: any) {
      return { appointmentId, minutes: { id: "m1", documentNumber: "BBTT-TEST", ...body } };
    },
    async confirmMinutes(userId: string, appointmentId: string, body: any) {
      capturedConfirm = { userId, appointmentId, body };
      return { appointment: { id: appointmentId, status: "ACCEPTED", version: body.version + 1 }, minutes: { appointmentId, minutes: null } };
    },
    async listDirectHandoversForStaff() {
      return { results: [], total: 0, counts: { total: 0, awaiting: 0, pendingOwner: 0, completed: 0, disputed: 0 } };
    },
    async inspectDirectHandoverForStaff(actorId: string, appointmentId: string, reason: string) {
      capturedInspect = { actorId, appointmentId, reason };
      return { appointment: { id: appointmentId }, minutes: null };
    }
  } as unknown as ReturnType<typeof createAppointmentUseCases>;

  const auth = createAuthMiddleware({
    authService: { validateAccessSession: async () => true },
    verifyAccessToken: (token) => jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload
  });

  const app = express();
  app.use(express.json());
  app.use("/api/appointments", createAppointmentRoutes(mockService, auth));
  app.use("/api/staff", createStaffDirectHandoverRoutes(mockService, auth));
  app.use(errorHandler);

  const server = app.listen(0);
  await once(server, "listening");
  const port = (server.address() as AddressInfo).port;
  const appointmentId = "11111111-1111-4111-8111-111111111111";

  try {
    const userToken = makeAccessToken(["USER"]);
    const staffToken = makeAccessToken(["STAFF"]);

    const draftRes = await fetch(`http://127.0.0.1:${port}/api/appointments/${appointmentId}/minutes`, {
      method: "PUT",
      headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        itemTitle: "Tai nghe AirPods",
        itemQuantity: 1,
        conditionNotes: "Nguyên hộp sạc, trầy nhẹ",
        handoverContent: "Bàn giao trực tiếp tại sảnh Alpha lúc 10h.",
        handoverLocation: "Sảnh Alpha",
        finderFullName: "Nguyễn Văn A",
        finderPhone: "0905111222",
        finderCccd: "048203001234"
      })
    });
    assert.equal(draftRes.status, 200);

    const confirmRes = await fetch(`http://127.0.0.1:${port}/api/appointments/${appointmentId}/minutes/confirm`, {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        version: 1,
        requestKey: "22222222-2222-4222-8222-222222222222",
        physicallyChecked: true,
        ownerFullName: "Trần Thị B",
        ownerPhone: "0905333444",
        ownerCccd: "048203005678"
      })
    });
    assert.equal(confirmRes.status, 200);
    assert.equal(capturedConfirm.body.ownerCccd, "048203005678");

    // Normal USER cannot access Staff direct handovers
    const userStaffRes = await fetch(`http://127.0.0.1:${port}/api/staff/direct-handovers`, {
      headers: { authorization: `Bearer ${userToken}` }
    });
    assert.equal(userStaffRes.status, 403);

    // STAFF can list & inspect with valid reason
    const staffListRes = await fetch(`http://127.0.0.1:${port}/api/staff/direct-handovers`, {
      headers: { authorization: `Bearer ${staffToken}` }
    });
    assert.equal(staffListRes.status, 200);

    const badInspectRes = await fetch(`http://127.0.0.1:${port}/api/staff/direct-handovers/${appointmentId}/inspect`, {
      method: "POST",
      headers: { authorization: `Bearer ${staffToken}`, "content-type": "application/json" },
      body: JSON.stringify({ reason: "ngắn" })
    });
    assert.equal(badInspectRes.status, 422);

    const inspectRes = await fetch(`http://127.0.0.1:${port}/api/staff/direct-handovers/${appointmentId}/inspect`, {
      method: "POST",
      headers: { authorization: `Bearer ${staffToken}`, "content-type": "application/json" },
      body: JSON.stringify({ reason: "Đối soát khiếu nại trực tiếp tại quầy DVSV" })
    });
    assert.equal(inspectRes.status, 200);
    assert.equal(capturedInspect.appointmentId, appointmentId);
  } finally {
    server.close();
  }
});
