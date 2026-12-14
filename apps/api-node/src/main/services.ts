import { createVisionImageModerator } from "../modules/posts/infrastructure/vision-image-moderator.js";
import { createDeepSeekImageAnalyzer } from "../modules/posts/infrastructure/deepseek-image-analyzer.js";
import { createAdminCatalogUseCases } from "../modules/admin/application/admin-catalog.use-cases.js";
import { createAppointmentUseCases } from "../modules/appointments/application/appointment.use-cases.js";
import { createActivityUseCases } from "../modules/activity/application/activity.use-cases.js";
import { createAdminReportingUseCases } from "../modules/admin/application/admin-reporting.use-cases.js";
import { createAdminUserUseCases } from "../modules/admin/application/admin-user.use-cases.js";
import { createAuthUseCases } from "../modules/auth/application/auth.use-cases.js";
import { createAuthSecurity } from "../modules/auth/infrastructure/auth-security.js";
import { createCloudinaryAvatarStorage } from "../modules/auth/infrastructure/cloudinary-avatar-storage.js";
import { createEmailDelivery } from "../modules/auth/infrastructure/email.service.js";
import { createClaimUseCases } from "../modules/claims/application/claim.use-cases.js";
import { createContactPhotoUseCases } from "../modules/claims/application/contact-photo.use-cases.js";
import { createMatchingUseCases } from "../modules/matching/application/matching.use-cases.js";
import { createNotificationUseCases } from "../modules/notifications/application/notification.use-cases.js";
import { createNotificationEmailQueue } from "../modules/notifications/application/notification-email.queue.js";
import { createNotificationEmailWorker } from "../modules/notifications/application/notification-email.worker.js";
import { createNotificationPushWorker } from "../modules/notifications/application/notification-push.worker.js";
import { createSmtpNotificationEmailDelivery } from "../modules/notifications/infrastructure/notification-email.smtp.js";
import { createWebPushDelivery } from "../modules/notifications/infrastructure/web-push.delivery.js";
import { createImageAnalysisUseCases } from "../modules/posts/application/image-analysis.use-cases.js";
import { createIllustrationUseCases } from "../modules/posts/application/illustration.use-cases.js";
import { createCloudflareIllustrationModel } from "../modules/posts/infrastructure/cloudflare-illustration-model.js";
import { createPostUseCases } from "../modules/posts/application/post.use-cases.js";
import { createGeminiImageAnalyzer } from "../modules/posts/infrastructure/gemini-image-analyzer.js";
import { createLocalAiImageAnalyzer } from "../modules/posts/infrastructure/local-ai-image-analyzer.js";
import { createRealtimeUseCases } from "../modules/realtime/application/realtime.use-cases.js";
import { createChatSocketUseCases } from "../modules/realtime/application/chat-socket.use-cases.js";
import { createCallSocketUseCases } from "../modules/realtime/application/call-socket.use-cases.js";
import { createReturnFeedbackUseCases } from "../modules/returns/application/return-feedback.use-cases.js";
import { createReportUseCases } from "../modules/reports/application/report.use-cases.js";
import { createSystemConfigUseCases } from "../modules/system-config/application/system-config.use-cases.js";
import { createWarehouseUseCases } from "../modules/warehouse/application/warehouse.use-cases.js";
import { createWarehouseConversationUseCases } from "../modules/warehouse/application/warehouse-conversation.use-cases.js";
import { createGeminiWarehouseConversationAnalyzer } from "../modules/warehouse/infrastructure/gemini-warehouse-conversation-analyzer.js";
import { createCustodyRequestUseCases } from "../modules/warehouse/application/custody-request.use-cases.js";
import { createRadarUseCases } from "../modules/radar/application/index.js";
import { damageInspectionService } from "../modules/damage-inspection/infrastructure/onnx-damage-inspection.service.js";
import { env } from "../shared/infrastructure/config/env.js";
import { createCloudinaryPrivateMediaStorage } from "../shared/infrastructure/cloudinary-private-media-storage.js";
import { createPrivateMediaStorage } from "../shared/infrastructure/private-media-storage.js";
import { createPiiCipher, id } from "../shared/infrastructure/security.js";
import type { Persistence } from "./persistence.js";

export function createServices(persistence: Persistence, config: typeof env = env) {
  const {
    transaction, mediaUploads, adminAuditRepository, adminCatalogRepository, adminReportingRepository,
    adminUserRepository, authRepository, claimRepository, matchingRepository,
    notificationRepository, notificationEmailRepository, postRepository, returnFeedbackRepository, reportRepository,
    systemConfigRepository, userRepository, warehouseRepository, custodyRequestRepository
  } = persistence;
  const security = createAuthSecurity(config);
  const avatarStorage = createCloudinaryAvatarStorage({ config: config.cloudinary });
  const emailService = createEmailDelivery(config);
  const postLocalMediaStorage = createPrivateMediaStorage({
    uploadDir: config.uploadDir,
    namespace: "post-media",
    invalidPathMessage: "Đường dẫn ảnh không hợp lệ",
    notFoundMessage: "Ảnh không hợp lệ"
  });
  const claimLocalMediaStorage = createPrivateMediaStorage({
    uploadDir: config.uploadDir,
    namespace: "claim-evidence",
    invalidPathMessage: "\u0110\u01b0\u1eddng d\u1eabn evidence kh\u00f4ng h\u1ee3p l\u1ec7",
    notFoundMessage: "Kh\u00f4ng t\u00ecm th\u1ea5y evidence"
  });
  const postMediaStorage = createCloudinaryPrivateMediaStorage({
    config: config.cloudinary,
    namespace: "post-media",
    fallback: postLocalMediaStorage
  });
  const claimMediaStorage = createCloudinaryPrivateMediaStorage({
    config: config.cloudinary,
    namespace: "claim-evidence",
    fallback: claimLocalMediaStorage
  });
  const notificationEmailQueue = createNotificationEmailQueue({
    repository: notificationEmailRepository, id, chatDelayMinutes: config.notificationEmail.chatDelayMinutes,
    digestDelayMinutes: config.notificationEmail.digestDelayMinutes
  });
  const notificationEmailWorker = createNotificationEmailWorker({
    repository: notificationEmailRepository,
    emailDelivery: createSmtpNotificationEmailDelivery({ smtp: config.smtp }),
    id, frontendUrl: config.frontendUrl, logger: console
  });
  const notificationPushConfigured = Boolean(config.notificationPush.publicKey && config.notificationPush.privateKey && config.notificationPush.subject);
  const notificationPushWorker = notificationPushConfigured ? createNotificationPushWorker({
    repository: notificationEmailRepository,
    delivery: createWebPushDelivery({ publicKey: config.notificationPush.publicKey!, privateKey: config.notificationPush.privateKey!, subject: config.notificationPush.subject! }),
    id, logger: console
  }) : null;
  const notificationService = createNotificationUseCases({ notificationRepository, notificationEmailRepository, notificationEmailQueue,
    pushPublicKey: notificationPushConfigured ? config.notificationPush.publicKey : null });
  const systemConfigService = createSystemConfigUseCases({
    repository: systemConfigRepository, auditRepository: adminAuditRepository, transaction, idFactory: id
  });
  const adminUserService = createAdminUserUseCases({
    repository: adminUserRepository, auditRepository: adminAuditRepository,
    transaction, idFactory: id, hashPassword: security.hashPassword
  });
  const adminReportingService = createAdminReportingUseCases({
    repository: adminReportingRepository, auditRepository: adminAuditRepository,
    transaction, idFactory: id, clock: () => new Date()
  });
  const adminCatalogService = createAdminCatalogUseCases({ adminCatalogRepository, auditRepository: adminAuditRepository, id });
  const authService = createAuthUseCases({
    authRepository, userRepository, avatarStorage, security,
    policy: config, emailService, withTransaction: transaction, logger: console, uploads: mediaUploads
  });
  const realtimeService = createRealtimeUseCases({ claimRepository, notifications: notificationRepository, id,
    validateSession: session => authService.validateAccessSession(session) });
  const chatSocketService = createChatSocketUseCases();
  const callSocketService = createCallSocketUseCases();
  const piiCipher = createPiiCipher(config.piiEncryptionKey);
  const appointmentService = createAppointmentUseCases({ repository:persistence.appointmentRepository,transaction,id,
    hash:security.hashToken,notifications:notificationRepository,emails:notificationEmailQueue,
    piiCipher, adminAuditRepository,
    realtimeNotifier: realtimeService,
    chatMessenger: {
      async postSystemMessage({ claimId, senderId, content, clientMessageId }, tx) {
        const room = await claimRepository.findRoomByClaim(claimId, tx);
        if (!room) return null;
        const message = await claimRepository.createMessage({
          roomId: room.id,
          senderId,
          content,
          messageType: "SYSTEM",
          clientMessageId
        }, tx);
        return message ? { roomId: room.id, message } : null;
      },
      async publishMessage(roomId, message) {
        await chatSocketService.publishMessage({
          roomId,
          message: message as Parameters<typeof chatSocketService.publishMessage>[0]["message"]
        });
      }
    },
    reminderLeadMinutes:config.appointmentReminderMinutes });
  const custodyDelivery = { notificationRepository, notificationEmailQueue,
    publishCustodyNotification: async (userId: string, notification: import("../modules/notifications/application/index.js").NotificationRecord) => {
      await realtimeService.publishNotification({ userId, notification, workflow: "CUSTODY" });
    }
  };
  const proofStorage = createCloudinaryPrivateMediaStorage({
    config: config.cloudinary, namespace: "warehouse-proof", allowLocalWrites: config.nodeEnv !== "production",
    fallback: createPrivateMediaStorage({ uploadDir: config.uploadDir, namespace: "warehouse-proof", invalidPathMessage: "Invalid proof path", notFoundMessage: "Proof not found" })
  });
  const activityService = createActivityUseCases({ repository:persistence.activityRepository,audit:adminAuditRepository,transaction,id,
    media: { post:postMediaStorage,claim:claimMediaStorage,warehouse:proofStorage } });
  const warehouseService = createWarehouseUseCases({ warehouseRepository, custodyRequestRepository, proofStorage, sourceMediaStorage: postMediaStorage, contactMediaStorage: claimMediaStorage, ...custodyDelivery, withTransaction: transaction, id, uploads: mediaUploads, logger: console, adminAuditRepository });
  const warehouseConversationService = createWarehouseConversationUseCases({ warehouseRepository, analyzer: createGeminiWarehouseConversationAnalyzer(config.gemini) });
  const custodyRequestService = createCustodyRequestUseCases({ custodyRequestRepository, warehouseRepository, ...custodyDelivery, withTransaction: transaction, id, scheduleRepository: systemConfigRepository });
  const returnFeedbackService = createReturnFeedbackUseCases({
    repository: returnFeedbackRepository, adminAuditRepository, runInTransaction: transaction, id,
    notifications: notificationRepository, emails: notificationEmailQueue,
    realtimeNotifier: realtimeService
  });
  const reportService = createReportUseCases({
    repository: reportRepository, transaction, id, hashPayload: security.hashToken
  });
  const matchingService = createMatchingUseCases({ matchingRepository, postRepository, idFactory: id,
    delivery: { transaction, notifications: notificationRepository, emails: notificationEmailQueue } });
  const illustrationModel = createCloudflareIllustrationModel({ token: config.lostIllustration.cfToken,
    accountId: config.lostIllustration.cfAccountId, steps: config.lostIllustration.cfSteps,
    enabled: config.lostIllustration.enabled,
    timeoutMs: config.lostIllustration.timeoutMs, textModel: config.lostIllustration.textModel,
    visionModel: config.lostIllustration.visionModel });
  const illustrations = createIllustrationUseCases({ repository: persistence.illustrationRepository, posts: postRepository,
    model: illustrationModel, storage: postMediaStorage,
    transaction, id, hash: security.hashToken });
  const localImageAnalyzer = createLocalAiImageAnalyzer({
    serviceUrl: process.env.LNFS_AI_SERVICE_URL || "http://127.0.0.1:5000",
    fallback: config.gemini.apiKey ? createGeminiImageAnalyzer(config.gemini) : undefined
  });
  const imageModerator = config.imageModeration.enabled
    ? createVisionImageModerator({
        ...config.deepseek,
        timeoutMs: config.imageModeration.timeoutMs,
        geminiFallback: config.gemini.apiKey ? config.gemini : undefined
      })
    : undefined;
  const moderationEnforcement = {
    async banUserForSevereViolation(
      input: { userId: string; postId: string; reason: string; details: string },
      connection: import("../shared/application/transaction.js").TransactionContext
    ) {
      const activeAdminCount = await adminReportingRepository.lockActiveAdmins(connection);
      const userTarget = await adminReportingRepository.findUserTarget(input.userId, connection, true);
      if (!userTarget) return { banned: false };
      if (userTarget.isAdmin && userTarget.status === "ACTIVE" && activeAdminCount <= 1) {
        return { banned: false };
      }
      await adminReportingRepository.setUserStatus(input.userId, "DISABLED", connection);
      await adminReportingRepository.revokeRefreshTokens(input.userId, connection);
      await adminReportingRepository.createModerationAction({
        id: id(),
        adminId: input.userId,
        reportId: null,
        actionType: "BAN_USER",
        targetType: "USER",
        targetId: input.userId,
        note: input.details
      }, connection);
      await adminAuditRepository.record({
        id: id(),
        actorId: input.userId,
        action: "AUTO_BAN_SEVERE_POST_VIOLATION",
        targetType: "USER",
        targetId: input.userId,
        beforeState: { status: userTarget.status },
        afterState: { status: "DISABLED", postId: input.postId, postStatus: "HIDDEN", reason: input.reason },
        reason: input.details
      }, connection);
      return { banned: true };
    }
  };
  const postService = createPostUseCases({
    postRepository, matchingRepository, matchingService,
    withTransaction: transaction, id, mediaStorage: postMediaStorage, logger: console, uploads: mediaUploads, illustrations,
    imageAnalyzer: localImageAnalyzer,
    imageModerator,
    moderationEnforcement
  });
  const claimService = createClaimUseCases({
    contactPhotos: createContactPhotoUseCases({ repository: persistence.contactPhotoRepository, claims: claimRepository, matching: matchingRepository,
      imageAnalysis: createImageAnalysisUseCases({ postRepository, analyzer: createGeminiImageAnalyzer(config.gemini) }),
      authorizeTarget: postId => postService.getPost(postId), mediaStorage: claimMediaStorage, transaction, id, uploads: mediaUploads, logger: console }),
    claimRepository, matchingRepository, notificationRepository, custodyRequestRepository, warehouseRepository, notificationEmailQueue,
    realtimeNotifier: realtimeService,
    chatSocketNotifier: chatSocketService,
    scheduleRepository: systemConfigRepository,
    withTransaction: transaction, id, mediaStorage: claimMediaStorage,
    hashIdempotencyPayload: security.hashToken, logger: console, uploads: mediaUploads
  });
  const draftProvider = process.env.LNFS_IMAGE_ANALYSIS_PROVIDER || "gemini";
  if (!["gemini", "deepseek"].includes(draftProvider)) throw new Error("Unsupported LNFS_IMAGE_ANALYSIS_PROVIDER");
  const deepseekDraftAnalyzer = createDeepSeekImageAnalyzer(config.deepseek);
  const geminiDraftAnalyzer = createGeminiImageAnalyzer(config.gemini);
  const geminiImageService = createImageAnalysisUseCases({
    moderator: imageModerator,
    postRepository,
    analyzer: draftProvider === "deepseek" ? deepseekDraftAnalyzer : geminiDraftAnalyzer,
    analyzers: { gemini: geminiDraftAnalyzer, deepseek: deepseekDraftAnalyzer }
  });
  const radarService = createRadarUseCases({ radarRepository: persistence.radarRepository, idFactory: id });
  return {
    appointmentService, activityService,
    notificationService, notificationEmailWorker, notificationPushWorker, systemConfigService, adminUserService, adminReportingService,
    adminCatalogService, warehouseService, warehouseConversationService, custodyRequestService, returnFeedbackService, matchingService,
    postService, claimService, realtimeService, chatSocketService, callSocketService, reportService, authService, geminiImageService, illustrations,
    radarService, damageInspectionService
  };
}
type CreatedApplicationServices = ReturnType<typeof createServices>;
export type ApplicationServices = Omit<CreatedApplicationServices, "warehouseConversationService" | "callSocketService" | "damageInspectionService"> & {
  warehouseConversationService?: CreatedApplicationServices["warehouseConversationService"];
  callSocketService?: CreatedApplicationServices["callSocketService"];
  radarService?: CreatedApplicationServices["radarService"];
  damageInspectionService?: CreatedApplicationServices["damageInspectionService"];
};
