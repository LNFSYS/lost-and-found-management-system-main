import { AppError } from "../../../shared/domain/app-error.js";
import type { TransactionRunner, TransactionContext } from "../../../shared/application/transaction.js";
import type { AdminAuditRepository } from "../../admin/application/index.js";
import type { NotificationRecord, NotificationRepository, NotificationEmailQueue } from "../../notifications/application/index.js";
import {
  generateDocumentNumber,
  maskCitizenId,
  normalizeCitizenId,
  normalizeHandoverPhone,
  normalizeHandoverText,
  normalizePersonName
} from "../domain/handover-minutes-policy.js";
import type {
  Appointment,
  AppointmentRepository,
  DirectHandoverMinutesDetail,
  HandoverMinutesResponse,
  PiiCipher,
  StaffDirectHandoverFilter,
  StoredHandoverMinutes
} from "./appointment.repository.port.js";

export type AppointmentAction = "ACCEPT" | "REJECT" | "CANCEL" | "CONFIRM" | "DISPUTE" | "NO_SHOW";

export interface FinderMinutesInput {
  itemTitle?: string;
  itemQuantity?: number;
  accessories?: string | null;
  conditionNotes?: string;
  handoverContent?: string;
  handoverLocation?: string;
  finderFullName?: string;
  finderPhone?: string;
  finderCccd?: string;
  ownerFullName?: string;
  ownerPhone?: string;
  ownerCccd?: string;
  version?: number;
}

export interface ConfirmMinutesInput {
  version: number;
  requestKey: string;
  physicallyChecked?: boolean;
  // Finder fields (required when caller is finder)
  itemTitle?: string;
  itemQuantity?: number;
  accessories?: string | null;
  conditionNotes?: string;
  handoverContent?: string;
  handoverLocation?: string;
  finderFullName?: string;
  finderPhone?: string;
  finderCccd?: string;
  // Owner fields (required when caller is owner)
  ownerFullName?: string;
  ownerPhone?: string;
  ownerCccd?: string;
}

export interface AppointmentChatMessenger {
  postSystemMessage(
    input: { claimId: string; senderId: string; content: string; clientMessageId?: string },
    tx: TransactionContext
  ): Promise<{ roomId: string; message: unknown } | null>;
  publishMessage(roomId: string, message: unknown): Promise<void>;
}

export function createAppointmentUseCases(options: {
  repository: AppointmentRepository;
  transaction: TransactionRunner;
  id: () => string;
  hash: (value: string) => string;
  notifications: NotificationRepository;
  emails: NotificationEmailQueue;
  piiCipher?: PiiCipher;
  adminAuditRepository?: AdminAuditRepository;
  realtimeNotifier?: { publishNotification(input: { userId: string; notification: NotificationRecord; workflow: "APPOINTMENT" | "RETURN" }): Promise<unknown> | unknown };
  chatMessenger?: AppointmentChatMessenger;
  now?: () => Date;
  reminderLeadMinutes?: number;
}) {
  const { repository: repo } = options;
  const now = options.now ?? (() => new Date());

  async function ready() {
    if (!await repo.schemaReady()) throw new AppError("unavailable", "Lịch hẹn cần migration 063_appointment_workflow.sql. Vui lòng liên hệ quản trị.");
  }

  async function minutesReady() {
    if (repo.minutesSchemaReady && !await repo.minutesSchemaReady()) {
      throw new AppError("unavailable", "Biên bản bàn giao trực tiếp cần migration 071_direct_handover_minutes.sql. Vui lòng liên hệ quản trị.");
    }
  }

  function requireCipher(): PiiCipher {
    if (!options.piiCipher) {
      throw new AppError("unavailable", "Dịch vụ mã hóa dữ liệu định danh chưa sẵn sàng");
    }
    return options.piiCipher;
  }

  function participant(a: { finderId: string; ownerId: string }, userId: string) {
    if (userId !== a.finderId && userId !== a.ownerId) throw new AppError("forbidden", "Bạn không tham gia lịch hẹn này");
  }

  async function requireStaff(userId: string) {
    if (!repo.isStaffOrAdmin || !await repo.isStaffOrAdmin(userId)) {
      throw new AppError("forbidden", "Chỉ Staff/Admin được xem khu vực theo dõi bàn giao trực tiếp");
    }
  }

  function serializeMinutes(
    stored: StoredHandoverMinutes,
    viewerRole: "FINDER" | "OWNER" | "STAFF_INSPECT"
  ): DirectHandoverMinutesDetail {
    const cipher = options.piiCipher;
    const canViewFinderCccd = viewerRole === "FINDER" || viewerRole === "STAFF_INSPECT" || (viewerRole === "OWNER" && stored.finderConfirmedAt !== null);
    const canViewOwnerCccd = Boolean(stored.ownerCccdEncrypted) && (viewerRole === "OWNER" || viewerRole === "STAFF_INSPECT" || (viewerRole === "FINDER" && stored.ownerConfirmedAt !== null));

    const decryptSafe = (encrypted: string | null) => {
      if (!encrypted || !cipher) return null;
      try {
        return cipher.decrypt(encrypted);
      } catch {
        return null;
      }
    };

    return {
      id: stored.id,
      appointmentId: stored.appointmentId,
      documentNumber: stored.documentNumber,
      status: stored.status,
      version: stored.version,
      itemTitle: stored.itemTitle,
      itemQuantity: stored.itemQuantity,
      accessories: stored.accessories,
      conditionNotes: stored.conditionNotes,
      handoverContent: stored.handoverContent,
      handoverLocation: stored.handoverLocation,
      handoverAt: stored.handoverAt,
      finder: {
        userId: stored.finderUserId,
        fullName: stored.finderFullName,
        phone: stored.finderPhone,
        cccd: canViewFinderCccd ? decryptSafe(stored.finderCccdEncrypted) : null,
        cccdMasked: stored.finderCccdMasked,
        confirmedAt: stored.finderConfirmedAt
      },
      owner: {
        userId: stored.ownerUserId,
        fullName: stored.ownerFullName,
        phone: stored.ownerPhone,
        cccd: canViewOwnerCccd ? decryptSafe(stored.ownerCccdEncrypted) : null,
        cccdMasked: stored.ownerCccdMasked,
        confirmedAt: stored.ownerConfirmedAt
      },
      disputeReason: stored.disputeReason,
      lockedAt: stored.lockedAt,
      createdAt: stored.createdAt,
      updatedAt: stored.updatedAt
    };
  }

  function validateFinderMinutesPayload(input: Partial<FinderMinutesInput>) {
    const itemTitle = normalizeHandoverText(input.itemTitle ?? "", "Tên tài sản bàn giao", 2, 255);
    const itemQuantity = input.itemQuantity ?? 1;
    if (!Number.isInteger(itemQuantity) || itemQuantity < 1 || itemQuantity > 99) {
      throw new AppError("invalid_input", "Số lượng tài sản phải từ 1 đến 99");
    }
    const accessoriesRaw = input.accessories?.trim();
    const accessories = accessoriesRaw ? normalizeHandoverText(accessoriesRaw, "Phụ kiện kèm theo", 1, 500) : null;
    const conditionNotes = normalizeHandoverText(input.conditionNotes ?? "", "Tình trạng thực tế bàn giao", 5, 2000);
    const handoverContentRaw = input.handoverContent?.trim();
    const handoverContent = handoverContentRaw
      ? normalizeHandoverText(handoverContentRaw, "Nội dung biên bản bàn giao", 1, 3000)
      : "";
    const handoverLocation = normalizeHandoverText(input.handoverLocation ?? "", "Địa điểm bàn giao", 3, 255);
    const finderFullName = normalizePersonName(input.finderFullName ?? "", "Họ và tên người nhặt");
    const finderPhone = normalizeHandoverPhone(input.finderPhone ?? "");
    const finderCccd = normalizeCitizenId(input.finderCccd ?? "");
    return {
      itemTitle,
      itemQuantity,
      accessories,
      conditionNotes,
      handoverContent,
      handoverLocation,
      finderFullName,
      finderPhone,
      finderCccd
    };
  }

  type NotificationDelivery = { userId: string; notification: NotificationRecord; workflow: "APPOINTMENT" | "RETURN" };
  async function notify(a: Appointment, action: string, tx: TransactionContext, reminder = false): Promise<NotificationDelivery[]> {
    const deliveries: NotificationDelivery[] = [];
    const type = reminder || action === "REMINDER" ? "APPOINTMENT_REMINDER"
      : action === "PROPOSED" ? "APPOINTMENT_PROPOSED"
        : action === "ACCEPT" ? "APPOINTMENT_ACCEPTED"
          : action === "REJECT" ? "APPOINTMENT_REJECTED"
            : action === "CANCEL" ? "APPOINTMENT_CANCELLED"
              : action === "NO_SHOW" ? "APPOINTMENT_NO_SHOW"
                : a.status === "COMPLETED" ? "RETURN_COMPLETED"
                  : action.endsWith("_CONFIRM") || action.endsWith("_DISPUTE") || action === "HANDOVER_MINUTES_REVISED" ? "APPOINTMENT_HANDOVER_UPDATED" : "APPOINTMENT_UPDATED";
    const title = type === "APPOINTMENT_PROPOSED" ? "Bạn có đề xuất lịch hẹn mới"
      : type === "APPOINTMENT_ACCEPTED" ? "Lịch hẹn đã được chấp nhận"
        : type === "APPOINTMENT_REJECTED" ? "Đề xuất lịch hẹn đã bị từ chối"
          : type === "APPOINTMENT_CANCELLED" ? "Lịch hẹn đã được hủy"
            : type === "APPOINTMENT_REMINDER" ? "Sắp đến lịch hẹn trả đồ"
              : type === "APPOINTMENT_NO_SHOW" ? "Đã ghi nhận việc một bên không đến hẹn"
                : type === "APPOINTMENT_HANDOVER_UPDATED" ? "Biên bản bàn giao đã được cập nhật"
                  : type === "RETURN_COMPLETED" ? "Hai bên đã ký xác nhận hoàn tất trả đồ"
                    : "Lịch hẹn trả đồ đã cập nhật";
    const body = type === "APPOINTMENT_PROPOSED" ? "Mở lịch hẹn để xem thời gian, điểm bàn giao và phản hồi đề xuất."
      : type === "APPOINTMENT_ACCEPTED" ? "Cả hai bên đã thống nhất thời gian và điểm bàn giao."
        : type === "APPOINTMENT_REJECTED" ? "Mở lịch hẹn để xem trạng thái và tiếp tục trao đổi."
          : type === "APPOINTMENT_CANCELLED" ? "Mở lịch hẹn để xem trạng thái và lý do cập nhật."
            : type === "APPOINTMENT_REMINDER" ? "Mở lịch hẹn để kiểm tra giờ và điểm gặp đã được hai bên chấp nhận."
              : type === "APPOINTMENT_NO_SHOW" ? "Trạng thái lịch hẹn đã cập nhật; việc này không xác nhận đã bàn giao vật phẩm."
                : type === "APPOINTMENT_HANDOVER_UPDATED" ? "Mở lịch hẹn để xem nội dung biên bản, đối chiếu và xác nhận bàn giao."
                  : type === "RETURN_COMPLETED" ? "Cả hai bên đã hoàn tất đối chiếu và ký xác nhận biên bản bàn giao."
                    : "Mở lịch hẹn để kiểm tra thông tin và trạng thái.";
    for (const userId of new Set([a.finderId, a.ownerId])) {
      const notification = await options.notifications.create({ userId, type,
        title, body,
        entityType: reminder ? "APPOINTMENT_REMINDER" : "APPOINTMENT", entityId: a.id,
        dedupeKey: `appointment:${a.id}:${a.version}:${action}:${userId}` }, tx);
      if (notification) {
        const eventType = type === "APPOINTMENT_HANDOVER_UPDATED" || type === "RETURN_COMPLETED" ? "HANDOVER" : "APPOINTMENT";
        await options.emails.enqueue({ notification, recipientUserId: userId, eventType }, tx);
        deliveries.push({ userId, notification, workflow: type === "RETURN_COMPLETED" ? "RETURN" : "APPOINTMENT" });
      }
    }
    return deliveries;
  }
  type ChatDelivery = { roomId: string; message: unknown } | null;
  function actorRoleLabel(a: { finderId: string }, userId: string) {
    return userId === a.finderId ? "Người nhặt" : "Người mất";
  }
  function formatAppointmentTimeVN(iso: string) {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).format(parsed);
  }
  async function postAppointmentChatUpdate(
    a: { claimId: string },
    senderId: string,
    content: string,
    clientMessageId: string,
    tx: TransactionContext
  ): Promise<ChatDelivery> {
    if (!options.chatMessenger) return null;
    return options.chatMessenger.postSystemMessage(
      { claimId: a.claimId, senderId, content, clientMessageId },
      tx
    );
  }
  async function publish(deliveries: NotificationDelivery[], chatMessage?: ChatDelivery) {
    for (const delivery of deliveries) await options.realtimeNotifier?.publishNotification(delivery);
    if (chatMessage && options.chatMessenger) {
      try {
        await options.chatMessenger.publishMessage(chatMessage.roomId, chatMessage.message);
      } catch {
        // Message is already committed to DB; socket failures must not reject the mutation.
      }
    }
  }
  async function replay(userId: string, key: string, hash: string, tx: TransactionContext) {
    const previous = await repo.replay(userId, key, tx);
    if (!previous) return null;
    if (previous.hash !== hash) throw new AppError("conflict", "Mã thao tác đã được dùng cho nội dung khác");
    const a = await repo.find(previous.appointmentId, tx);
    if (!a) throw new AppError("conflict", "Không tìm thấy kết quả thao tác trước");
    participant(a, userId);
    return a;
  }
  return {
    async list(userId: string, page = 1, claimId?: string) { await ready(); return repo.list(userId, page, claimId); },
    async get(userId: string, id: string) {
      await ready(); const a = await repo.find(id);
      if (!a) throw new AppError("not_found", "Không tìm thấy lịch hẹn");
      participant(a, userId); return a;
    },
    async create(userId: string, input: { claimId: string; proposedAt: string; handoverPointId?: string; customLocation?: string; requestKey: string }) {
      await ready();
      const location = input.customLocation?.trim();
      if (Boolean(input.handoverPointId) === (input.customLocation !== undefined) ||
        (input.customLocation !== undefined && (!location || location.length < 3 || location.length > 255 || /[\u0000-\u001f\u007f]/.test(location)))) {
        throw new AppError("invalid_input", "Chọn một điểm bàn giao hoặc nhập địa điểm riêng từ 3 đến 255 ký tự");
      }
      const date = new Date(input.proposedAt);
      // Preserve replay hashes for existing handover-point proposals.
      const hash = options.hash(JSON.stringify(location
        ? ["CREATE", input.claimId, input.proposedAt, null, location]
        : ["CREATE", input.claimId, input.proposedAt, input.handoverPointId]));
      const result = await options.transaction(async tx => {
        const context = await repo.context(input.claimId, tx);
        if (!context) throw new AppError("not_found", "Không tìm thấy cuộc trao đổi");
        participant(context, userId);
        const previous = await replay(userId, input.requestKey, hash, tx); if (previous) return { appointment: previous, deliveries: [] as NotificationDelivery[], chatMessage: null as ChatDelivery };
        if (!context.eligible || !await repo.assertSafe(context, tx)) throw new AppError("conflict", "Chưa đủ điều kiện đặt lịch hoặc vật phẩm đang do kho/tranh chấp xử lý");
        if (!Number.isFinite(date.getTime()) || date.getTime() < now().getTime() + 60_000 || date.getTime() > now().getTime() + 90 * 86_400_000)
          throw new AppError("invalid_input", "Lịch hẹn phải sau hiện tại ít nhất 1 phút và trong 90 ngày");
        if (input.handoverPointId) {
          if (!await repo.pointExists(input.handoverPointId, tx)) throw new AppError("invalid_input", "Điểm hẹn không còn hoạt động");
          if (repo.checkSlotAvailability && !await repo.checkSlotAvailability(input.handoverPointId, date, tx)) {
            throw new AppError("conflict", "Khung giờ tại điểm hẹn này đã có người đặt trước. Vui lòng chọn khung giờ khác.");
          }
        }
        if (await repo.active(input.claimId, tx)) throw new AppError("conflict", "Cuộc trao đổi đã có lịch hẹn đang hoạt động");
        const id = options.id();
        await repo.create({ id, claimId: input.claimId, handoverPointId: input.handoverPointId ?? null,
          customLocation: location ?? null, postId: context.postId, proposerId: userId, proposedAt: date }, tx);
        await repo.event({ id: options.id(), appointmentId: id, actorId: userId, action: "PROPOSED", key: input.requestKey, hash }, tx);
        const a = (await repo.find(id, tx))!;
        const chatMessage = await postAppointmentChatUpdate(
          a,
          userId,
          `📅 ${actorRoleLabel(a, userId)} đã đề xuất lịch hẹn trả đồ lúc ${formatAppointmentTimeVN(a.proposedAt)}${a.location ? ` tại ${a.location}` : ""}.`,
          `appt-proposed-${a.id}`,
          tx
        );
        return { appointment: a, deliveries: await notify(a, "PROPOSED", tx), chatMessage };
      });
      await publish(result.deliveries, result.chatMessage);
      return result.appointment;
    },
    async act(userId: string, id: string, input: { action: AppointmentAction; version: number; requestKey: string; physicallyChecked?: boolean; reason?: string }) {
      await ready();
      const reason=input.reason?.trim();
      const hash = options.hash(JSON.stringify([id, input.action, input.version, Boolean(input.physicallyChecked),reason ?? ""]));
      const initial = await repo.find(id);
      if (!initial) throw new AppError("not_found", "Không tìm thấy lịch hẹn");
      participant(initial, userId);
      const result = await options.transaction(async tx => {
        const context = await repo.context(initial.claimId, tx);
        if (!context) throw new AppError("not_found", "Không tìm thấy cuộc trao đổi");
        const previous = await replay(userId, input.requestKey, hash, tx); if (previous) return { appointment: previous, deliveries: [] as NotificationDelivery[], chatMessage: null as ChatDelivery };
        const a = (await repo.find(id, tx))!;
        if (a.version === 0) throw new AppError("conflict", "Lịch hẹn cũ chỉ có thể xem; cần quản trị đối soát trước khi chuyển đổi xác nhận");
        if (a.version !== input.version) throw new AppError("conflict", "Lịch hẹn vừa thay đổi. Vui lòng tải lại trước khi xác nhận");
        if (a.custodyAuthorized || ["COMPLETED", "REJECTED", "CANCELLED"].includes(a.status)) throw new AppError("conflict", "Lịch hẹn đã kết thúc");
        const time = now();
        if (input.action === "CANCEL" || input.action === "REJECT") {
          if (input.action === "REJECT" && (a.status !== "PENDING" || a.proposerId === userId)) throw new AppError("conflict", "Chỉ người nhận đề xuất mới được từ chối lịch chờ");
          const noHandover=a.finderResponse === "PENDING" && a.ownerResponse === "PENDING";
          const mutualDispute=a.finderResponse === "DISPUTED" && a.ownerResponse === "DISPUTED";
          if (!noHandover && !mutualDispute) throw new AppError("conflict", "Đã có xác nhận hoặc mâu thuẫn một phía; cần hai bên đối soát trước khi hủy lịch");
          if(input.action === "CANCEL" && (!reason || reason.length < 3 || reason.length > 500)) throw new AppError("invalid_input", "Lý do hủy lịch cần từ 3 đến 500 ký tự");
          a.status = input.action === "CANCEL" ? "CANCELLED" : "REJECTED";
          await repo.markMinutesCancelled?.(id, tx);
        } else {
          if (!context.eligible || !await repo.assertSafe(context, tx)) throw new AppError("conflict", "Vật phẩm đang do kho hoặc tranh chấp xử lý; không thể hoàn tất trả trực tiếp");
          if (input.action === "ACCEPT") {
            if (a.status !== "PENDING" || a.proposerId === userId || new Date(a.proposedAt).getTime() <= time.getTime()) throw new AppError("conflict", "Chỉ bên còn lại được chấp nhận lịch chưa diễn ra");
            a.status = "ACCEPTED";
          } else {
            if (a.status !== "ACCEPTED") throw new AppError("conflict", "Lịch hẹn phải ở trạng thái đã chấp nhận mới có thể ghi nhận bàn giao/không đến");
            if (input.action === "NO_SHOW") {
              if (time.getTime() < new Date(a.proposedAt).getTime() + 15 * 60_000) throw new AppError("conflict", "Chờ ít nhất 15 phút sau giờ hẹn để báo không đến");
              if (a.finderResponse !== "PENDING" || a.ownerResponse !== "PENDING") throw new AppError("conflict", "Đã có xác nhận hoặc mâu thuẫn bàn giao; cần đối soát thay vì báo không đến");
              a.noShowUserId = userId === a.finderId ? a.ownerId : a.finderId; a.status = "CANCELLED";
              await repo.markMinutesCancelled?.(id, tx);
            } else {
              if (input.action === "CONFIRM" && !input.physicallyChecked) throw new AppError("invalid_input", "Hãy xác nhận đã trực tiếp đối chiếu và bàn giao/nhận đúng vật phẩm");
              const response = input.action === "CONFIRM" ? "CONFIRMED" : "DISPUTED";
              if (userId === a.finderId) a.finderResponse = response; else a.ownerResponse = response;
              if (input.action === "DISPUTE") {
                await repo.markMinutesDisputed?.(id, reason ?? null, tx);
              }
              if (a.finderResponse === "CONFIRMED" && a.ownerResponse === "CONFIRMED") { a.status = "COMPLETED"; a.completedAt = time.toISOString(); }
            }
          }
        }
        a.version++;
        const action = input.action === "CONFIRM" || input.action === "DISPUTE" ? `${userId === a.finderId ? "FINDER" : "OWNER"}_${input.action}` : input.action;
        await repo.update(a, time, tx);
        await repo.event({ id: options.id(), appointmentId: id, actorId: userId, action, key: input.requestKey, hash, note:reason }, tx);
        if (a.status === "COMPLETED") await repo.event({ id: options.id(), appointmentId: id, actorId: userId, action: "RETURN_COMPLETED" }, tx);
        const actor = actorRoleLabel(a, userId);
        const stepContent =
          input.action === "ACCEPT"
            ? `📅 ${actor} đã chấp nhận lịch hẹn trả đồ. Hai bên có thể lập thông tin biên bản bàn giao.`
            : input.action === "REJECT"
              ? `📅 ${actor} đã từ chối đề xuất lịch hẹn trả đồ${reason ? `. Lý do: ${reason}` : "."}`
              : input.action === "CANCEL"
                ? `📅 ${actor} đã hủy lịch hẹn trả đồ${reason ? `. Lý do: ${reason}` : "."}`
                : input.action === "NO_SHOW"
                  ? `📅 ${actor} đã ghi nhận bên còn lại không đến điểm hẹn.`
                  : input.action === "DISPUTE"
                    ? `⚖️ ${actor} đã yêu cầu đối soát / chỉnh sửa biên bản${reason ? `: ${reason}` : "."}`
                    : `⚖️ ${actor} đã xác nhận ${userId === a.finderId ? "đã giao đồ" : "đã nhận đồ"}${a.status === "COMPLETED" ? ". Hoàn tất trả đồ trực tiếp!" : "."}`;
        const chatMessage = await postAppointmentChatUpdate(a, userId, stepContent, `appt-act-${id}-v${a.version}`, tx);
        return { appointment: (await repo.find(id, tx))!, deliveries: await notify(a, action, tx), chatMessage };
      });
      await publish(result.deliveries, result.chatMessage);
      return result.appointment;
    },

    async getMinutes(userId: string, appointmentId: string): Promise<HandoverMinutesResponse> {
      await ready();
      await minutesReady();
      const a = await repo.find(appointmentId);
      if (!a) throw new AppError("not_found", "Không tìm thấy lịch hẹn");
      participant(a, userId);
      const [stored, prefill] = await Promise.all([
        repo.findMinutes?.(appointmentId) ?? Promise.resolve(null),
        repo.findMinutesPrefill?.(appointmentId) ?? Promise.resolve(null)
      ]);
      const role = userId === a.finderId ? "FINDER" : "OWNER";
      return {
        appointmentId: a.id,
        appointmentStatus: a.status,
        proposedAt: a.proposedAt,
        location: a.location,
        participantRole: role,
        minutes: stored ? serializeMinutes(stored, role) : null,
        prefill: prefill ?? {
          itemTitle: a.title,
          handoverLocation: a.location ?? "",
          handoverAt: a.proposedAt,
          finderFullName: "",
          finderPhone: "",
          ownerFullName: "",
          ownerPhone: ""
        }
      };
    },

    async saveMinutesDraft(userId: string, appointmentId: string, input: FinderMinutesInput): Promise<HandoverMinutesResponse> {
      await ready();
      await minutesReady();
      const cipher = requireCipher();
      const initial = await repo.find(appointmentId);
      if (!initial) throw new AppError("not_found", "Không tìm thấy lịch hẹn");
      participant(initial, userId);

      const isFinder = initial.finderId === userId;
      const finderValidated = isFinder ? validateFinderMinutesPayload(input) : null;
      const ownerValidated = !isFinder
        ? {
            ownerFullName: normalizePersonName(input.ownerFullName ?? "", "Họ và tên người nhận"),
            ownerPhone: normalizeHandoverPhone(input.ownerPhone ?? ""),
            ownerCccd: normalizeCitizenId(input.ownerCccd ?? "")
          }
        : null;

      const draftResult = await options.transaction(async tx => {
        const context = await repo.context(initial.claimId, tx);
        if (!context) throw new AppError("not_found", "Không tìm thấy cuộc trao đổi");
        const a = (await repo.find(appointmentId, tx))!;
        if (a.version === 0) throw new AppError("conflict", "Lịch hẹn cũ chỉ có thể xem");
        if (input.version !== undefined && a.version !== input.version) {
          throw new AppError("conflict", "Lịch hẹn vừa thay đổi. Vui lòng tải lại trước khi lưu biên bản");
        }
        if (a.custodyAuthorized || a.status !== "ACCEPTED") {
          throw new AppError("conflict", "Chỉ có thể soạn biên bản khi lịch hẹn trực tiếp đã được chấp nhận");
        }
        if (!context.eligible || !await repo.assertSafe(context, tx)) {
          throw new AppError("conflict", "Vật phẩm đang do kho hoặc tranh chấp xử lý; không thể chỉnh sửa biên bản");
        }
        const existing = await repo.findMinutes?.(appointmentId, tx) ?? null;
        if (existing && (existing.status === "CONFIRMED" || existing.lockedAt)) {
          throw new AppError("conflict", "Biên bản đã được hai bên xác nhận và khóa; không thể chỉnh sửa");
        }

        const time = now();
        const wasConfirmedOrDisputed = Boolean(
          existing && (existing.status === "PENDING_OWNER" || existing.status === "DISPUTED" || a.finderResponse !== "PENDING" || a.ownerResponse !== "PENDING")
        );

        let docNumber = existing?.documentNumber ?? generateDocumentNumber(appointmentId, time);
        if (isFinder && finderValidated) {
          await repo.upsertFinderMinutes?.({
            id: existing?.id ?? options.id(),
            appointmentId,
            documentNumber: docNumber,
            status: "DRAFT",
            itemTitle: finderValidated.itemTitle,
            itemQuantity: finderValidated.itemQuantity,
            accessories: finderValidated.accessories,
            conditionNotes: finderValidated.conditionNotes,
            handoverContent: finderValidated.handoverContent,
            handoverLocation: finderValidated.handoverLocation,
            handoverAt: new Date(a.proposedAt),
            finderUserId: a.finderId,
            finderFullName: finderValidated.finderFullName,
            finderPhone: finderValidated.finderPhone,
            finderCccdEncrypted: cipher.encrypt(finderValidated.finderCccd),
            finderCccdMasked: maskCitizenId(finderValidated.finderCccd),
            finderCccdHash: cipher.hash(finderValidated.finderCccd),
            finderConfirmedAt: null,
            ownerUserId: a.ownerId,
            lockedAt: null,
            clearOwnerConfirmedAt: wasConfirmedOrDisputed
          }, tx);
        } else if (!isFinder && ownerValidated) {
          if (!existing) {
            throw new AppError("conflict", "Người nhặt cần lập thông tin biên bản trước khi bạn điền thông tin người nhận");
          }
          docNumber = existing.documentNumber;
          await repo.confirmOwnerMinutes?.({
            appointmentId,
            ownerUserId: a.ownerId,
            ownerFullName: ownerValidated.ownerFullName,
            ownerPhone: ownerValidated.ownerPhone,
            ownerCccdEncrypted: cipher.encrypt(ownerValidated.ownerCccd),
            ownerCccdMasked: maskCitizenId(ownerValidated.ownerCccd),
            ownerCccdHash: cipher.hash(ownerValidated.ownerCccd),
            ownerConfirmedAt: null,
            status: "DRAFT",
            lockedAt: null
          }, tx);
        }

        if (wasConfirmedOrDisputed) {
          a.finderResponse = "PENDING";
          a.ownerResponse = "PENDING";
          a.version++;
          await repo.update(a, time, tx);
          await repo.event({
            id: options.id(),
            appointmentId,
            actorId: userId,
            action: "HANDOVER_MINUTES_REVISED",
            note: `Đã chỉnh sửa nội dung biên bản ${docNumber} để hai bên kiểm tra và xác nhận lại`
          }, tx);
          const chatMessage = await postAppointmentChatUpdate(
            a,
            userId,
            `📝 ${actorRoleLabel(a, userId)} đã chỉnh sửa lại thông tin biên bản ${docNumber} để hai bên kiểm tra lại.`,
            `minutes-rev-${appointmentId}-${(existing?.version ?? 0) + 1}`,
            tx
          );
          return { deliveries: await notify(a, "HANDOVER_MINUTES_REVISED", tx), chatMessage };
        }
        const draftContent = isFinder
          ? `📝 Người nhặt đã ${existing ? "cập nhật" : "lập"} thông tin biên bản bàn giao ${docNumber} (chưa ký).${existing?.ownerCccdMasked ? " Cả hai bên đã đủ thông tin để ký xác nhận." : " Đang chờ người mất điền thông tin Bên nhận."}`
          : `📝 Người mất đã điền thông tin Bên nhận vào biên bản ${docNumber} (chưa ký). Hai bên có thể ký xác nhận bàn giao.`;
        const chatMessage = await postAppointmentChatUpdate(
          a,
          userId,
          draftContent,
          `minutes-draft-${isFinder ? "finder" : "owner"}-${appointmentId}-${(existing?.version ?? 0) + 1}`,
          tx
        );
        return { deliveries: [] as NotificationDelivery[], chatMessage };
      });

      await publish(draftResult.deliveries, draftResult.chatMessage);
      return this.getMinutes(userId, appointmentId);
    },

    async confirmMinutes(userId: string, appointmentId: string, input: ConfirmMinutesInput): Promise<{ appointment: Appointment; minutes: HandoverMinutesResponse }> {
      await ready();
      await minutesReady();
      const cipher = requireCipher();
      const initial = await repo.find(appointmentId);
      if (!initial) throw new AppError("not_found", "Không tìm thấy lịch hẹn");
      participant(initial, userId);

      if (!input.physicallyChecked) {
        throw new AppError("invalid_input", "Hãy xác nhận đã trực tiếp kiểm tra vật phẩm và chịu trách nhiệm về thông tin trên biên bản");
      }

      const isFinder = initial.finderId === userId;
      const preloadedExisting = await repo.findMinutes?.(appointmentId) ?? null;

      let finderPayload: ReturnType<typeof validateFinderMinutesPayload> | null = null;
      let ownerPayload: { ownerFullName: string; ownerPhone: string; ownerCccd: string } | null = null;

      if (isFinder) {
        const hasInlineFinder = Boolean(input.itemTitle || input.conditionNotes || input.handoverLocation || input.finderFullName || input.finderPhone || input.finderCccd);
        if (!hasInlineFinder && preloadedExisting) {
          finderPayload = {
            itemTitle: preloadedExisting.itemTitle,
            itemQuantity: preloadedExisting.itemQuantity,
            accessories: preloadedExisting.accessories,
            conditionNotes: preloadedExisting.conditionNotes,
            handoverContent: preloadedExisting.handoverContent,
            handoverLocation: preloadedExisting.handoverLocation,
            finderFullName: preloadedExisting.finderFullName,
            finderPhone: preloadedExisting.finderPhone,
            finderCccd: cipher.decrypt(preloadedExisting.finderCccdEncrypted)
          };
        } else {
          finderPayload = validateFinderMinutesPayload({
            itemTitle: input.itemTitle ?? preloadedExisting?.itemTitle,
            itemQuantity: input.itemQuantity ?? preloadedExisting?.itemQuantity,
            accessories: input.accessories !== undefined ? input.accessories : preloadedExisting?.accessories,
            conditionNotes: input.conditionNotes ?? preloadedExisting?.conditionNotes,
            handoverContent: input.handoverContent ?? preloadedExisting?.handoverContent,
            handoverLocation: input.handoverLocation ?? preloadedExisting?.handoverLocation,
            finderFullName: input.finderFullName ?? preloadedExisting?.finderFullName,
            finderPhone: input.finderPhone ?? preloadedExisting?.finderPhone,
            finderCccd: input.finderCccd ?? (preloadedExisting ? cipher.decrypt(preloadedExisting.finderCccdEncrypted) : undefined)
          });
        }
      } else {
        const hasInlineOwner = Boolean(input.ownerFullName || input.ownerPhone || input.ownerCccd);
        if (!hasInlineOwner && preloadedExisting?.ownerFullName && preloadedExisting?.ownerPhone && preloadedExisting?.ownerCccdEncrypted) {
          ownerPayload = {
            ownerFullName: preloadedExisting.ownerFullName,
            ownerPhone: preloadedExisting.ownerPhone,
            ownerCccd: cipher.decrypt(preloadedExisting.ownerCccdEncrypted)
          };
        } else {
          ownerPayload = {
            ownerFullName: normalizePersonName(input.ownerFullName ?? preloadedExisting?.ownerFullName ?? "", "Họ và tên người nhận"),
            ownerPhone: normalizeHandoverPhone(input.ownerPhone ?? preloadedExisting?.ownerPhone ?? ""),
            ownerCccd: normalizeCitizenId(input.ownerCccd ?? (preloadedExisting?.ownerCccdEncrypted ? cipher.decrypt(preloadedExisting.ownerCccdEncrypted) : ""))
          };
        }
      }

      const hash = options.hash(JSON.stringify([
        "CONFIRM_MINUTES",
        appointmentId,
        userId,
        input.version,
        Boolean(input.physicallyChecked),
        finderPayload ? { ...finderPayload, finderCccd: cipher.hash(finderPayload.finderCccd) } : null,
        ownerPayload ? { ...ownerPayload, ownerCccd: cipher.hash(ownerPayload.ownerCccd) } : null
      ]));

      const result = await options.transaction(async tx => {
        const context = await repo.context(initial.claimId, tx);
        if (!context) throw new AppError("not_found", "Không tìm thấy cuộc trao đổi");
        const previous = await replay(userId, input.requestKey, hash, tx);
        if (previous) {
          return { appointment: previous, deliveries: [] as NotificationDelivery[], chatMessage: null as ChatDelivery };
        }

        const a = (await repo.find(appointmentId, tx))!;
        if (a.version === 0) throw new AppError("conflict", "Lịch hẹn cũ chỉ có thể xem; cần quản trị đối soát trước khi chuyển đổi xác nhận");
        if (a.version !== input.version) throw new AppError("conflict", "Lịch hẹn vừa thay đổi. Vui lòng tải lại trước khi xác nhận");
        if (a.custodyAuthorized || ["COMPLETED", "REJECTED", "CANCELLED"].includes(a.status)) {
          throw new AppError("conflict", "Lịch hẹn đã kết thúc");
        }
        if (a.status !== "ACCEPTED") {
          throw new AppError("conflict", "Lịch hẹn phải ở trạng thái đã chấp nhận trước khi xác nhận biên bản");
        }
        if (!context.eligible || !await repo.assertSafe(context, tx)) {
          throw new AppError("conflict", "Vật phẩm đang do kho hoặc tranh chấp xử lý; không thể hoàn tất trả trực tiếp");
        }

        const time = now();
        const existing = await repo.findMinutes?.(appointmentId, tx) ?? null;
        if (existing && (existing.status === "CONFIRMED" || existing.lockedAt)) {
          throw new AppError("conflict", "Biên bản bàn giao đã hoàn tất và khóa");
        }

        let action = "FINDER_CONFIRM";
        let signChatContent = "";
        if (isFinder && finderPayload) {
          const docNumber = existing?.documentNumber ?? generateDocumentNumber(appointmentId, time);
          const ownerAlreadySigned = Boolean(existing?.ownerConfirmedAt && a.ownerResponse === "CONFIRMED");
          await repo.upsertFinderMinutes?.({
            id: existing?.id ?? options.id(),
            appointmentId,
            documentNumber: docNumber,
            status: ownerAlreadySigned ? "CONFIRMED" : "PENDING_OWNER",
            itemTitle: finderPayload.itemTitle,
            itemQuantity: finderPayload.itemQuantity,
            accessories: finderPayload.accessories,
            conditionNotes: finderPayload.conditionNotes,
            handoverContent: finderPayload.handoverContent,
            handoverLocation: finderPayload.handoverLocation,
            handoverAt: time,
            finderUserId: a.finderId,
            finderFullName: finderPayload.finderFullName,
            finderPhone: finderPayload.finderPhone,
            finderCccdEncrypted: cipher.encrypt(finderPayload.finderCccd),
            finderCccdMasked: maskCitizenId(finderPayload.finderCccd),
            finderCccdHash: cipher.hash(finderPayload.finderCccd),
            finderConfirmedAt: time,
            ownerUserId: a.ownerId,
            lockedAt: ownerAlreadySigned ? time : null
          }, tx);

          a.finderResponse = "CONFIRMED";
          if (a.ownerResponse === "DISPUTED") {
            a.ownerResponse = "PENDING";
          }
          if (ownerAlreadySigned) {
            a.status = "COMPLETED";
            a.completedAt = time.toISOString();
          }
          a.version++;
          action = "FINDER_CONFIRM";
          await repo.update(a, time, tx);
          await repo.event({
            id: options.id(),
            appointmentId,
            actorId: userId,
            action,
            key: input.requestKey,
            hash,
            note: `Người nhặt đã ký xác nhận biên bản ${docNumber}`
          }, tx);
          if (ownerAlreadySigned) {
            await repo.event({
              id: options.id(),
              appointmentId,
              actorId: userId,
              action: "RETURN_COMPLETED",
              note: `Hoàn tất trả đồ trực tiếp theo biên bản ${docNumber}`
            }, tx);
          }
          signChatContent = ownerAlreadySigned
            ? `⚖️ Người nhặt đã ký xác nhận đã giao đồ (${docNumber}). Hai bên đã ký xác nhận hoàn tất trả đồ trực tiếp!`
            : `⚖️ Người nhặt đã ký xác nhận đã giao đồ (${docNumber}). Đang chờ người mất ký xác nhận đã nhận đồ.`;
        } else if (!isFinder && ownerPayload) {
          if (!existing) {
            throw new AppError("conflict", "Người nhặt cần lập thông tin biên bản trước khi bạn ký xác nhận nhận đồ");
          }
          const finderAlreadySigned = Boolean(existing.finderConfirmedAt && a.finderResponse === "CONFIRMED");
          await repo.confirmOwnerMinutes?.({
            appointmentId,
            ownerUserId: a.ownerId,
            ownerFullName: ownerPayload.ownerFullName,
            ownerPhone: ownerPayload.ownerPhone,
            ownerCccdEncrypted: cipher.encrypt(ownerPayload.ownerCccd),
            ownerCccdMasked: maskCitizenId(ownerPayload.ownerCccd),
            ownerCccdHash: cipher.hash(ownerPayload.ownerCccd),
            ownerConfirmedAt: time,
            status: finderAlreadySigned ? "CONFIRMED" : "DRAFT",
            lockedAt: finderAlreadySigned ? time : null
          }, tx);

          a.ownerResponse = "CONFIRMED";
          if (finderAlreadySigned) {
            a.status = "COMPLETED";
            a.completedAt = time.toISOString();
          }
          a.version++;
          action = "OWNER_CONFIRM";
          await repo.update(a, time, tx);
          await repo.event({
            id: options.id(),
            appointmentId,
            actorId: userId,
            action,
            key: input.requestKey,
            hash,
            note: `Người nhận đã ký xác nhận biên bản ${existing.documentNumber}`
          }, tx);
          if (finderAlreadySigned) {
            await repo.event({
              id: options.id(),
              appointmentId,
              actorId: userId,
              action: "RETURN_COMPLETED",
              note: `Hoàn tất trả đồ trực tiếp theo biên bản ${existing.documentNumber}`
            }, tx);
          }
          signChatContent = finderAlreadySigned
            ? `⚖️ Người mất đã ký xác nhận đã nhận đồ (${existing.documentNumber}). Hai bên đã ký xác nhận hoàn tất trả đồ trực tiếp!`
            : `⚖️ Người mất đã ký xác nhận đã nhận đồ (${existing.documentNumber}). Đang chờ người nhặt ký xác nhận đã giao đồ.`;
        }

        const updated = (await repo.find(appointmentId, tx))!;
        const chatMessage = signChatContent
          ? await postAppointmentChatUpdate(updated, userId, signChatContent, `minutes-confirm-${appointmentId}-${input.requestKey}`, tx)
          : null;
        return { appointment: updated, deliveries: await notify(updated, action, tx), chatMessage };
      });

      await publish(result.deliveries, result.chatMessage);
      return {
        appointment: result.appointment,
        minutes: await this.getMinutes(userId, appointmentId)
      };
    },

    async listDirectHandoversForStaff(actorId: string, filter: StaffDirectHandoverFilter) {
      await ready();
      await minutesReady();
      await requireStaff(actorId);
      if (!repo.listDirectHandoversForStaff) {
        throw new AppError("unavailable", "Tính năng theo dõi bàn giao trực tiếp chưa sẵn sàng");
      }
      return repo.listDirectHandoversForStaff(filter);
    },

    async inspectDirectHandoverForStaff(actorId: string, appointmentId: string, reasonInput: string) {
      await ready();
      await minutesReady();
      await requireStaff(actorId);
      const reason = normalizeHandoverText(reasonInput, "Lý do truy cập hồ sơ biên bản", 10, 500);
      const record = await repo.findDirectHandoverForStaff?.(appointmentId);
      if (!record) throw new AppError("not_found", "Không tìm thấy hồ sơ bàn giao trực tiếp");

      if (options.adminAuditRepository) {
        await options.adminAuditRepository.record({
          id: options.id(),
          actorId,
          action: "STAFF_DIRECT_HANDOVER_ACCESSED",
          targetType: "DIRECT_HANDOVER",
          targetId: appointmentId,
          beforeState: null,
          afterState: {
            documentNumber: record.minutes?.documentNumber ?? null,
            appointmentStatus: record.appointment.status,
            minutesStatus: record.minutes?.status ?? null
          },
          reason
        });
      }

      return {
        appointment: record.appointment,
        minutes: record.minutes ? serializeMinutes(record.minutes, "STAFF_INSPECT") : null
      };
    },

    async queueReminders() {
      await ready(); let queued = 0; const time = now(); const deliveries: NotificationDelivery[] = [];
      for (const id of await repo.dueReminders(time,options.reminderLeadMinutes ?? 30)) {
        const first = await repo.find(id); if (!first) continue;
        const result = await options.transaction(async tx => {
          const context = await repo.context(first.claimId, tx);
          if (!context?.eligible || !await repo.assertSafe(context, tx)) return [] as NotificationDelivery[];
          const a = await repo.find(id, tx);
          if (!a || a.status !== "ACCEPTED" || a.custodyAuthorized || new Date(a.proposedAt).getTime() <= time.getTime()) return [] as NotificationDelivery[];
          if (!await repo.markReminded(id, time, tx)) return [] as NotificationDelivery[];
          const pending = await notify(a, "REMINDER", tx, true);
          await repo.event({ id: options.id(), appointmentId: id, actorId: null, action: "REMINDER_QUEUED" }, tx);
          return pending;
        });
        if (result.length) queued++;
        deliveries.push(...result);
      }
      await publish(deliveries);
      return { queued };
    }
  };
}
