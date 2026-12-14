import express, { Router } from "express";
import jwt from "jsonwebtoken";
import { createAppointmentRoutes } from "../modules/appointments/interfaces/http/appointment.routes.js";
import { createStaffDirectHandoverRoutes } from "../modules/appointments/interfaces/http/staff-direct-handover.routes.js";
import { createActivityRoutes } from "../modules/activity/interfaces/http/activity.routes.js";
import { createAdminCatalogController } from "../modules/admin/interfaces/http/admin-catalog.controller.js";
import { createAdminReportingController } from "../modules/admin/interfaces/http/admin-reporting.controller.js";
import { createAdminUserController } from "../modules/admin/interfaces/http/admin-user.controller.js";
import { createAdminRoutes } from "../modules/admin/interfaces/http/admin.routes.js";
import { createHandoverRoutes } from "../modules/admin/interfaces/http/handover.routes.js";
import { createAuthController } from "../modules/auth/interfaces/http/auth.controller.js";
import { createAuthRoutes } from "../modules/auth/interfaces/http/auth.routes.js";
import { createClaimController } from "../modules/claims/interfaces/http/claim.controller.js";
import { createClaimRoutes } from "../modules/claims/interfaces/http/claim.routes.js";
import { createNotificationController } from "../modules/notifications/interfaces/http/notification.controller.js";
import { createNotificationRoutes } from "../modules/notifications/interfaces/http/notification.routes.js";
import { createPostController } from "../modules/posts/interfaces/http/post.controller.js";
import { createPostRoutes } from "../modules/posts/interfaces/http/post.routes.js";
import { createRealtimeController } from "../modules/realtime/interfaces/http/realtime.controller.js";
import { createRealtimeRoutes } from "../modules/realtime/interfaces/http/realtime.routes.js";
import { createReturnFeedbackController } from "../modules/returns/interfaces/http/return-feedback.controller.js";
import { createReturnRoutes } from "../modules/returns/interfaces/http/return.routes.js";
import { createReportController } from "../modules/reports/interfaces/http/report.controller.js";
import { createReportRoutes } from "../modules/reports/interfaces/http/report.routes.js";
import { createAdminConfigRoutes } from "../modules/system-config/interfaces/http/admin-config.routes.js";
import { createConfigRoutes } from "../modules/system-config/interfaces/http/config.routes.js";
import { createSystemConfigController } from "../modules/system-config/interfaces/http/system-config.controller.js";
import { createStaffRoutes } from "../modules/warehouse/interfaces/http/staff.routes.js";
import { createWarehouseController } from "../modules/warehouse/interfaces/http/warehouse.controller.js";
import { createCustodyRequestController } from "../modules/warehouse/interfaces/http/custody-request.controller.js";
import { createRadarController } from "../modules/radar/interfaces/http/radar.controller.js";
import { createRadarRoutes } from "../modules/radar/interfaces/http/radar.routes.js";
import { createDamageInspectionController } from "../modules/damage-inspection/interfaces/http/damage-inspection.controller.js";
import { createDamageInspectionRoutes } from "../modules/damage-inspection/interfaces/http/damage-inspection.routes.js";
import { damageInspectionService as defaultDamageInspectionService } from "../modules/damage-inspection/infrastructure/onnx-damage-inspection.service.js";
import type { AccessTokenPayload } from "../shared/domain/auth.js";
import { env } from "../shared/infrastructure/config/env.js";
import { refreshCookieOptions } from "../shared/interfaces/http/auth-cookie.js";
import { createAuthMiddleware } from "../shared/interfaces/http/auth.middleware.js";
import type { ApplicationServices } from "./services.js";

export function createHttpRoutes(services: ApplicationServices) {
  const auth = createAuthMiddleware({ authService: services.authService, verifyAccessToken: (token) => jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload });
  const adminCatalogController = createAdminCatalogController({ adminCatalogService: services.adminCatalogService });
  const adminReportingController = createAdminReportingController({ adminReportingService: services.adminReportingService });
  const adminUserController = createAdminUserController({ adminUserService: services.adminUserService });
  const authController = createAuthController({ authService: services.authService, refreshCookieOptions: (expiresAt) => refreshCookieOptions(env.cookieSecure, expiresAt), accessTokenExpiresIn: env.jwtAccessExpiresIn });
  const claimController = createClaimController({ claimService: services.claimService });
  const notificationController = createNotificationController({ notificationService: services.notificationService });
  const postController = createPostController({ postService: services.postService, geminiImageService: services.geminiImageService, illustrations: services.illustrations });
  const realtimeController = createRealtimeController({ realtimeService: services.realtimeService });
  const returnFeedbackController = createReturnFeedbackController({ returnFeedbackService: services.returnFeedbackService });
  const reportController = createReportController({ reportService: services.reportService });
  const systemConfigController = createSystemConfigController({ systemConfigService: services.systemConfigService });
  const warehouseController = createWarehouseController({ warehouseService: services.warehouseService, warehouseConversationService: services.warehouseConversationService });
  const custodyRequestController = createCustodyRequestController({ custodyRequestService: services.custodyRequestService });
  const radarController = services.radarService ? createRadarController({ radarService: services.radarService }) : null;
  const damageInspectionController = createDamageInspectionController({ service: services.damageInspectionService ?? defaultDamageInspectionService });
  return {
    appointmentRoutes: createAppointmentRoutes(services.appointmentService,auth),
    staffDirectHandoverRoutes: createStaffDirectHandoverRoutes(services.appointmentService, auth),
    activityRoutes: createActivityRoutes(services.activityService,auth),
    adminRoutes: createAdminRoutes({ adminCatalogController, adminReportingController, adminUserController, auth }),
    handoverRoutes: createHandoverRoutes({ adminCatalogController }),
    authRoutes: createAuthRoutes({ authController, auth }),
    claimRoutes: createClaimRoutes({ claimController, auth }),
    notificationRoutes: createNotificationRoutes({ notificationController, auth }),
    postRoutes: createPostRoutes({ postController, auth }),
    realtimeRoutes: createRealtimeRoutes({ realtimeController, auth }),
    returnRoutes: createReturnRoutes({ returnFeedbackController, auth }),
    reportRoutes: createReportRoutes({ controller: reportController, auth }),
    adminConfigRoutes: createAdminConfigRoutes({ systemConfigController, auth }),
    configRoutes: createConfigRoutes({ systemConfigController }),
    staffRoutes: createStaffRoutes({ warehouseController, custodyRequestController, auth }),
    radarRoutes: radarController ? createRadarRoutes({ radarController, auth }) : Router(),
    damageInspectionRoutes: createDamageInspectionRoutes({ controller: damageInspectionController, auth }),
  };
}
