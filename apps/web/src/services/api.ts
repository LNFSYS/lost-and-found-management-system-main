import { io, type Socket } from "socket.io-client";

export type Role = "USER" | "STUDENT" | "LECTURER" | "STAFF" | "ADMIN";
export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  studentCode: string | null;
  phoneNumber: string | null;
  avatar: { hasAvatar: boolean; updatedAt: string | null };
  roles: Role[];
  status: "ACTIVE" | "DISABLED";
  createdAt: string;
  updatedAt: string;
}
export type NotificationEmailMode = "IMMEDIATE" | "DELAYED_UNREAD" | "DIGEST" | "DISABLED";
export type NotificationCategory = "CHAT" | "CLAIM" | "MATCH" | "APPOINTMENT" | "HANDOVER" | "CUSTODY" | "OVERDUE" | "FEEDBACK";
export interface NotificationChannelPreference {
  inAppEnabled: boolean;
  pushEnabled: boolean;
  emailMode: NotificationEmailMode;
}
export type NotificationChannelPreferences = Record<NotificationCategory, NotificationChannelPreference>;
export interface NotificationEmailPreferences {
  userId: string;
  chatMode: NotificationEmailMode;
  claimMode: NotificationEmailMode;
  categories: NotificationChannelPreferences;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  timezone: string;
  updatedAt: string;
}
export interface ProfileActivitySummary {
  ownerId: string;
  counts: {
    posts: number;
    openPosts: number;
    claims: number;
    completedReturns: number;
    receivedFeedback: number;
  };
  reputation: {
    totalPoints: number;
    level: "NEW" | "TRUSTED" | "RELIABLE" | "EXCELLENT";
    updatedAt: string | null;
  };
  recentEvents: Array<{
    type: "POST_CREATED" | "CLAIM_CREATED" | "RETURN_COMPLETED" | "FEEDBACK_RECEIVED" | "REPUTATION_CHANGED";
    label: string;
    occurredAt: string;
    pointsDelta?: number;
  }>;
}
export interface AdminCategory { id: string; name: string; icon: string | null; parentId: string | null; parentName: string | null; isActive: boolean; sortOrder: number; childCount: number; createdAt: string; }
export interface AdminArea { id: string; name: string; description: string | null; isActive: boolean; sortOrder: number; buildingCount: number; createdAt: string; }
export interface AdminBuilding { id: string; areaId: string; areaName: string; name: string; isActive: boolean; sortOrder: number; createdAt: string; }
export interface AdminHandoverPoint {
  id: string;
  name: string;
  address: string;
  areaId: string | null;
  areaName: string | null;
  buildingId: string | null;
  buildingName: string | null;
  openingHours: string | null;
  contactInfo: string | null;
  mapImageUrl: string | null;
  mapPositionX: number | null;
  mapPositionY: number | null;
  isActive: boolean;
  storedItems: number;
  activeAppointments: number;
  createdAt: string;
}
export interface AdminCatalog { stats: { totalPosts: number; processingPosts: number; totalUsers: number; returnedPosts: number }; categories: AdminCategory[]; areas: AdminArea[]; buildings: AdminBuilding[]; handoverPoints: AdminHandoverPoint[]; }
export type AdminAccessRole = "ADMIN" | "STAFF" | "USER";
export type AdminUserStatus = "ACTIVE" | "DISABLED";
export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  studentCode: string | null;
  phoneNumber: string | null;
  status: AdminUserStatus;
  roles: Role[];
  accessRole: AdminAccessRole;
  createdAt: string;
  updatedAt: string;
}
export interface AdminUserListResponse { total: number; page: number; pageSize: number; items: AdminUser[]; }
export interface AdminUserFilters { q?: string; role?: AdminAccessRole | ""; status?: AdminUserStatus | ""; page?: number; pageSize?: number; }
export interface CreateAdminUserPayload {
  email: string;
  password: string;
  fullName: string;
  studentCode?: string | null;
  phoneNumber?: string | null;
  audienceRole?: "STUDENT" | "LECTURER" | null;
  accessRole: AdminAccessRole;
  status: AdminUserStatus;
  reason?: string | null;
}
export type UpdateAdminUserPayload = Partial<Pick<AdminUser, "email" | "fullName" | "studentCode" | "phoneNumber" | "accessRole" | "status">> & { reason?: string | null };
export type ConfigValueType = "STRING" | "INTEGER" | "FLOAT" | "BOOLEAN" | "JSON";
export interface SystemConfig {
  id: string;
  configKey: string;
  configValue: string;
  valueType: ConfigValueType;
  description: string | null;
  isPublic: boolean;
  updatedBy: string | null;
  updatedAt: string;
}
export interface SystemConfigListResponse { total: number; page: number; pageSize: number; items: SystemConfig[]; }
export interface SystemConfigFilters { q?: string; valueType?: ConfigValueType | ""; isPublic?: boolean | ""; page?: number; pageSize?: number; }
export interface SystemConfigPayload {
  configKey?: string;
  configValue?: string;
  valueType?: ConfigValueType;
  description?: string | null;
  isPublic?: boolean;
  reason?: string | null;
}
export interface ConfigHistoryEntry {
  id: string;
  configId: string | null;
  action: string;
  configKey: string;
  oldConfigKey: string | null;
  newConfigKey: string | null;
  oldValue: string | null;
  newValue: string;
  oldValueType: string | null;
  newValueType: string | null;
  oldState: Record<string, unknown> | null;
  newState: Record<string, unknown> | null;
  changedBy: string;
  changedAt: string;
  reason: string | null;
}
export interface ConfigHistoryResponse { items: ConfigHistoryEntry[]; }
export interface PublicConfigResponse {
  items: Array<{ key: string; value: unknown; valueType: ConfigValueType; description: string | null }>;
  values: Record<string, unknown>;
}
export type AdminReportEntityType = "POST" | "USER" | "CLAIM" | "CHAT" | "HANDOVER";
export type AdminReportStatus = "PENDING" | "REVIEWED" | "DISMISSED" | "WITHDRAWN";
export type ModerationActionType = "RESOLVE_REPORT" | "WARN_USER" | "HIDE_POST" | "DELETE_POST" | "BAN_USER" | "UNBAN_USER" | "DISMISS_REPORT";
export interface AdminModerationReport {
  id: string;
  reporter: { id: string; fullName: string; email: string };
  entityType: AdminReportEntityType;
  entityId: string;
  sourceType: "POST" | "USER" | "CLAIM" | "MESSAGE" | "HANDOVER" | null;
  sourceId: string | null;
  reason: string;
  details: string | null;
  status: AdminReportStatus;
  reviewer: { id: string; fullName: string } | null;
  reviewedAt: string | null;
  createdAt: string;
  entity: { type: AdminReportEntityType; title: string | null; status: string | null; ownerName: string | null; referenceId: string | null };
}
export interface AdminModerationReportDetail extends AdminModerationReport {
  auditHistory: Array<{ id: string; actorId: string; actorName: string; action: string; note: string | null; createdAt: string }>;
}
export interface AdminReportFilters { q?: string; status?: AdminReportStatus | ""; entityType?: AdminReportEntityType | ""; page?: number; pageSize?: number; }
export interface AdminReportListResponse { total: number; page: number; pageSize: number; items: AdminModerationReport[]; }
export interface ReviewAdminReportPayload {
  actionType: ModerationActionType;
  reason: string;
}
export type ReportSourceType = "POST" | "CLAIM" | "MESSAGE" | "HANDOVER";
export type UserReportStatus = "PENDING" | "REVIEWED" | "DISMISSED" | "WITHDRAWN";
export interface UserReport {
  id: string;
  entityType: "POST" | "CLAIM" | "CHAT" | "HANDOVER";
  entityId: string;
  sourceType: ReportSourceType;
  sourceId: string;
  reason: string;
  details: string | null;
  status: UserReportStatus;
  resolution: string | null;
  reviewedAt: string | null;
  withdrawnAt: string | null;
  createdAt: string;
  target: { title: string; status: string };
}
export interface UserReportListResponse { total: number; page: number; pageSize: number; items: UserReport[] }
export interface AdminDashboardKpis {
  filters: { from: string; to: string; days: number; granularity: "day" };
  scope: { role: "ADMIN"; privateEvidenceIncluded: false };
  totals: { posts: number; claims: number; appointments: number; returns: number };
  snapshot: { openPosts: number; custodyItems: number; unresolvedReports: number };
  trends: Array<{ date: string; posts: number; claims: number; appointments: number; returns: number; custody: number; reports: number }>;
  statusBreakdown: Record<"posts" | "claims" | "appointments" | "custody" | "reports", Array<{ status: string; total: number }>>;
}
export interface AdminKpiFilters { from?: string; to?: string; }
export interface AdminStatisticsExportPayload extends AdminKpiFilters {
  format?: "CSV" | "JSON";
  sections?: Array<"overview" | "trends" | "statusBreakdown">;
}
export interface AdminStatisticsExportResponse {
  fileName: string;
  mimeType: string;
  generatedAt: string;
  rowCount: number;
  filters: { from: string; to: string; days: number };
  format: "CSV" | "JSON";
  content: string;
}
export interface RadarTopCategory {
  categoryId: string;
  categoryName: string;
  lostCount: number;
}
export interface RadarHotspot {
  buildingId: string | null;
  buildingName: string | null;
  areaName: string | null;
  incidentCount: number;
  commonCategories: string | null;
}
export interface RadarAlert {
  id: string;
  eventId: string;
  severity: "WATCH" | "WARNING" | "CRITICAL";
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED" | "DISMISSED";
  observedCount: number;
  expectedMean: number;
  zScore: number;
  windowStart: string;
  windowEnd: string;
  lastDetectedAt: string;
  createdAt: string;
  sourceReference: string | null;
  eventType: string | null;
  buildingName: string | null;
  areaName: string | null;
  categoryName: string | null;
}
export interface RadarAnalytics {
  from: string;
  to: string;
  categories: RadarTopCategory[];
  hotspots: RadarHotspot[];
  alerts: RadarAlert[];
}
export interface RadarAnalyticsFilters {
  from?: string;
  to?: string;
}
export interface RadarAcknowledgeResponse {
  success: boolean;
  id: string;
  status: string;
}
export interface ReturnFeedbackRecord {
  id: string;
  appointmentId: string;
  reviewer: { id: string; fullName: string | null };
  target: { id: string; fullName: string | null };
  rating: number;
  comment: string | null;
  isNegative: boolean;
  status: "NEW" | "REVIEWED" | "FLAGGED" | "DISMISSED";
  createdAt: string;
}
export interface ReturnFeedbackEligibility {
  appointmentId: string;
  eligible: boolean;
  reason: string | null;
  returnStatus: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "COMPLETED" | "RESCHEDULED";
  completedAt: string | null;
  dualConfirmed: boolean;
  custodyAuthorized: boolean;
  currentUserFeedback: ReturnFeedbackRecord | null;
  feedbackCount: number;
  participants: {
    claimant: { id: string; fullName: string };
    finder: { id: string; fullName: string };
  };
}
export interface SubmitReturnFeedbackResponse {
  feedback: ReturnFeedbackRecord;
  reputationEventCreated: boolean;
  idempotent: boolean;
}
export type WarehouseStatus = "PENDING_APPROVAL" | "RECEIVED" | "STORED" | "CLAIMED" | "RETURNED" | "EXPIRED" | "DISPOSED" | "DONATED" | "TRANSFERRED";
export interface WarehouseCatalog {
  categories: Array<{ id: string; name: string; parentId: string | null }>;
  areas: Array<{ id: string; name: string }>;
  buildings: Array<{ id: string; areaId: string; name: string }>;
  handoverPoints: Array<{ id: string; name: string; address: string; openingHours: string | null }>;
}
export interface DefectItem {
  classId: number;
  className: string;
  vietnameseName: string;
  confidence: number;
  bbox: [number, number, number, number];
  areaPixels: number;
}
export interface DamageAnalysisResult {
  conditionScore: number;
  grade: string;
  statusText: string;
  damagePercentage: number;
  totalDefects: number;
  defectCounts: Record<string, number>;
  defectDetails: DefectItem[];
  annotatedImage: string;
}
export type WarehouseConversationMode = "INTAKE" | "RETURN";
export interface WarehouseConversationMessage { role: "user" | "assistant"; content: string }
export type WarehouseIntakeConversationFields = {
  itemName: string | null; description: string | null; categoryId: string | null; areaId: string | null; buildingId: string | null;
  roomText: string | null; finderName: string | null; finderContact: string | null; conditionNotes: string | null; accessories: string | null; receivedQuantity: number | null; receivedAt?: string | null;
};
export type WarehouseReturnConversationFields = {
  receiverName: string | null; receiverPhone: string | null; receiverIdentity: string | null; note: string | null;
  matchedClaim: { claimId: string; recipientId: string; fullName: string; verified: boolean } | null;
};
export type WarehouseConversationExtraction =
  | { mode: "INTAKE"; fields: WarehouseIntakeConversationFields; assistantMessage: string; warnings: string[] }
  | { mode: "RETURN"; fields: WarehouseReturnConversationFields; assistantMessage: string; warnings: string[] };
export interface WarehouseItem {
  id: string;
  postId: string | null;
  handoverPoint: { id: string; name: string | null; address: string | null } | null;
  itemName: string;
  description: string | null;
  category: { id: string; name: string | null } | null;
  location: {
    area: { id: string; name: string | null } | null;
    building: { id: string; name: string | null } | null;
    roomText: string | null;
  };
  finder: { userId: string | null; userName: string | null; name: string | null; contact: string | null };
  status: WarehouseStatus;
  conditionNotes: string | null;
  storageCode: string | null;
  receivedAt: string;
  returnedAt: string | null;
  retentionDeadline: string | null;
  createdBy: { id: string; fullName: string | null };
  createdAt: string;
  updatedAt: string;
  logCount: number;
  receivedQuantity?: number | null;
  accessories?: string | null;
  thumbnail?: { id: string; provenance: WarehouseImage["provenance"] } | null;
}
export interface WarehouseImage {
  id: string;
  provenance: "SOURCE_POST" | "CONTACT_PHOTO" | "INTAKE" | "RETURN";
  uploaderId: string;
  uploadedAt: string;
  capturedAt: string | null;
  postId: string | null;
  intakeKey: string | null;
  returnId: string | null;
  url: string;
}
export interface IntakeEvidencePayload {
  physicalReviewConfirmed: true;
  intakeKey: string;
  intakeImageIds: string[];
  receivedQuantity: number;
  accessories: string;
}
export interface CustodyIntakeContext {
  request: CustodyRequest;
  post: { title: string; description: string | null; categoryId: string | null; areaId: string | null; buildingId: string | null; roomText: string | null; finderUserId: string; finderName: string | null; finderContact: string | null };
  images: WarehouseImage[];
}
export interface WarehouseStorageLog {
  id: string;
  warehouseItemId: string | null;
  postId: string | null;
  handoverPoint: { id: string; name: string | null } | null;
  actor: { id: string; fullName: string | null };
  action: WarehouseStatus | "OVERDUE_MARKED" | "CONDITION_UPDATED";
  fromStatus: string | null;
  toStatus: string | null;
  conditionNotes: string | null;
  storageCode: string | null;
  note: string | null;
  createdAt: string;
}
export interface WarehouseDashboard {
  stats: { totalItems: number; activeItems: number; receivedItems: number; storedItems: number; returnedItems: number; overdueItems: number };
  handoverCounts: Array<{ handoverPointId: string; name: string; address: string; itemCount: number; storedCount: number; overdueCount: number }>;
  total: number;
  page: number;
  pageSize: number;
  items: WarehouseItem[];
}
export interface WarehouseFilters {
  overdue?: boolean;
  q?: string;
  status?: WarehouseStatus | "";
  handoverPointId?: string;
  page?: number;
  pageSize?: number;
}
export interface CreateWarehouseItemPayload extends IntakeEvidencePayload {
  postId?: string | null;
  handoverPointId: string;
  itemName: string;
  description?: string | null;
  categoryId?: string | null;
  areaId?: string | null;
  buildingId?: string | null;
  roomText?: string | null;
  finderName?: string | null;
  finderContact?: string | null;
  conditionNotes: string;
  storageCode?: string | null;
  receivedAt?: string;
}
export interface UpdateWarehouseItemPayload {
  status?: WarehouseStatus;
  conditionNotes?: string | null;
  storageCode?: string | null;
  note?: string | null;
}
export interface ReturnWarehouseItemPayload {
  claimId?: string | null;
  recipientId?: string | null;
  receiverName: string;
  receiverIdentity: string;
  receiverPhone: string;
  proofImage: string;
  note?: string | null;
}
export type CustodyRequestStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "INTAKED";
export type CustodyIntakeType = "CUSTODY_TRANSFER" | "WALK_IN";
export interface CustodyRequest {
  id: string;
  claimId: string | null;
  roomId: string | null;
  postId: string | null;
  requester: { id: string; fullName: string | null };
  handler: { id: string; fullName: string | null } | null;
  status: CustodyRequestStatus;
  intakeType: CustodyIntakeType;
  reason: string | null;
  rejectionReason: string | null;
  handoverPoint: { id: string; name: string | null; address: string | null } | null;
  confirmedHandoverAt: string | null;
  requestedIntakeAt?: string | null;
  warehouseItemId: string | null;
  createdAt: string;
  updatedAt: string;
  post: { id: string; title: string | null; thumbnailId?: string | null } | null;
  photoSource?: { lostPostId: string; title: string; imageId: string } | null;
}
export interface CustodyRequestAuditEntry {
  id: string;
  custodyRequestId: string;
  actorId: string;
  actorName: string | null;
  action: string;
  fromStatus: string | null;
  toStatus: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}
export interface CustodyRequestListResponse {
  counts: Record<CustodyRequestStatus, number>;
  total: number;
  page: number;
  pageSize: number;
  items: CustodyRequest[];
}
export interface CustodyRequestDetailResponse {
  request: CustodyRequest;
  audit: CustodyRequestAuditEntry[];
}
export interface CustodyRequestFilters {
  status?: CustodyRequestStatus | "AWAITING_INTAKE" | "ALL" | "";
  handoverPointId?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}
export interface CreateCustodyRequestPayload {
  claimId?: string | null;
  roomId?: string | null;
  postId?: string | null;
  reason?: string | null;
  handoverPointId?: string | null;
  requestedIntakeAt: string;
  intakeType?: CustodyIntakeType;
  idempotencyKey?: string;
}
export interface AcceptCustodyRequestPayload {
  handoverPointId: string;
  confirmedHandoverAt?: string | null;
  reason?: string | null;
}
export interface RejectCustodyRequestPayload {
  reason: string;
}
export interface CancelCustodyRequestPayload {
  reason?: string | null;
}
export interface IntakeCustodyRequestPayload extends IntakeEvidencePayload, Partial<Pick<CreateWarehouseItemPayload, "itemName" | "description" | "categoryId" | "areaId" | "buildingId" | "roomText" | "finderName" | "finderContact">> {
  conditionNotes: string;
  storageCode?: string | null;
  confirmedHandoverAt?: string | null;
}
export interface PostCatalog {
  categories: Array<{ id: string; name: string; parentId: string | null }>;
  areas: Array<{ id: string; name: string }>;
  buildings: Array<{ id: string; areaId: string; name: string }>;
  handoverPoints: Array<{ id: string; name: string; address: string; openingHours: string | null }>;
}
export interface CreatePostPayload {
  type: "LOST" | "FOUND";
  title: string;
  description: string;
  categoryId: string;
  illustrationId?: string;
  illustrationDraftId?: string;
  areaId?: string | null;
  buildingId?: string | null;
  roomText?: string | null;
  customLocation?: string | null;
  contactInfo: string;
  lostFoundAt: string;
  lostFoundEndAt?: string | null;
  transitLocations?: Array<{
    areaId?: string | null;
    buildingId?: string | null;
    roomText?: string | null;
    customLocation?: string | null;
    timeEstimateText?: string | null;
  }>;
  handoverPointId?: string | null;
  visibilityMode?: "PUBLIC" | "PRIVATE_DETAILS";
  analysisSignals?: {
    visualAttributes: string[];
    visibleText: string[];
    confidence: number;
    imageEmbedding?: number[] | null;
  };
  imageEmbedding?: number[] | null;
}
export interface CreatedPost { id: string; type: "LOST" | "FOUND"; title: string; status: string; createdAt: string; }
export interface LostIllustration {
  id: string; number: number; status: "PENDING" | "READY" | "REJECTED" | "FAILED";
  title: string; description: string; categoryId: string; url: string | null;
}
export interface LostIllustrationDraft {
  available: boolean; id: string | null; used: number; maxAttempts: number; remaining: number; attempts: LostIllustration[];
  cooldown?: { until: number; message: string } | null;
}
function illustrationDraft(value: LostIllustrationDraft): LostIllustrationDraft {
  if (!value || typeof value.available !== "boolean" || !Array.isArray(value.attempts)) {
    throw new Error("Không đọc được trạng thái ảnh minh họa. Vui lòng thử tải lại.");
  }
  return value;
}
export interface ImageAnalysisResult {
  title: string;
  description: string;
  suggestedCategory: { id: string; name: string; parentId: string | null } | null;
  visualAttributes: string[];
  visibleText: string[];
  confidence: number | null;
  confidence_source?: "unavailable" | "provider";
  warnings: string[];
  assistedBy: string;
  model: string;
  imageCount: number;
  imageEmbedding?: number[] | null;
  isSensitiveDocument?: boolean;
  documentType?: string | null;
  sensitiveReason?: string | null;
}
export interface PostSummary {
  id: string;
  type: "LOST" | "FOUND";
  status: "OPEN" | "MATCHED" | "RESOLVED" | "CLOSED" | "EXPIRED" | "HIDDEN";
  visibilityMode: "PUBLIC" | "PRIVATE_DETAILS";
  title: string;
  description: string | null;
  category: { id: string; name: string | null; icon: string | null } | null;
  location: {
    area: { id: string; name: string | null } | null;
    building: { id: string; name: string | null } | null;
    roomText: string | null;
    customLocation: string | null;
  };
  handoverPoint: { id: string; name: string | null; address: string | null } | null;
  lostFoundAt: string | null;
  lostFoundEndAt?: string | null;
  transitLocations?: Array<{
    id: string;
    area: { id: string; name: string | null } | null;
    building: { id: string; name: string | null } | null;
    roomText: string | null;
    customLocation: string | null;
    timeEstimateText: string | null;
    sortOrder: number;
  }>;
  owner: { id: string; fullName: string };
  media: Array<{ id: string; url: string; mediaKind: "ITEM" | "EVIDENCE"; isAiGenerated?: boolean }>;
  canEdit: boolean;
  createdAt: string;
  matchSummary?: {
    candidateCount: number;
    suggestionCount: number;
    topScore: number | null;
    topTier: MatchTier | null;
    lastCalculatedAt: string | null;
  };
}
export type MatchTier = "WEAK" | "SUGGESTION" | "NOTIFY" | "HIGH_CONFIDENCE";
export type MatchFeedbackValue = "USEFUL" | "IRRELEVANT" | "INCORRECT";
export interface MatchFeedbackRecord {
  id: string; matchId: string; userId: string; sourcePostId: string;
  value: MatchFeedbackValue; note: string | null; correlationKey: string;
  createdAt: string; updatedAt: string;
}
export interface AiFeatureSummary {
  color: string | null;
  condition: string | null;
  ocrText: string | null;
  tags: string[];
}

export interface MatchBreakdown {
  vectorScore: number | null;
  vectorWeight: number;
  vectorContribution: number;
  contextScore: number;
  contextWeight: number;
  contextContribution: number;
  hasVector: boolean;
}

export interface AiVisualAnalysis {
  hasImageAnalysis: boolean;
  sourceSummary?: AiFeatureSummary;
  candidateSummary?: AiFeatureSummary;
  colorMatch?: {
    matched: boolean;
    sourceColor?: string;
    candidateColor?: string;
  };
  conditionMatch?: {
    sourceCondition?: string;
    candidateCondition?: string;
  };
  ocrMatch?: {
    matched: boolean;
    sourceOcr?: string;
    candidateOcr?: string;
    commonTokens: string[];
  };
}

export interface MatchExplanation {
  tier: MatchTier;
  summary: string;
  reasons: string[];
  matchedTokens: string[];
  matchedImageTags: string[];
  matchedOcrTokens: string[];
  locationReason: string;
  categoryReason: string;
  daysDiff: number | null;
  penalties: string[];
  breakdown?: MatchBreakdown;
  aiVisualAnalysis?: AiVisualAnalysis;
}
export interface PostMatchResult {
  matchId: string;
  candidate: PostSummary;
  totalScore: number;
  scoreTier: MatchTier;
  scores: {
    text: number;
    category: number;
    location: number;
    time: number;
    image: number;
    ocr: number;
  };
  explanation: MatchExplanation | null;
  matcherVersion: string;
  calculatedAt: string;
  feedback: MatchFeedbackRecord | null;
}
export interface PostMatchesResponse {
  source: PostSummary;
  matcherVersion: string;
  calculatedAt: string | null;
  thresholds: { weak: number; suggestion: number; notification: number; highConfidence: number };
  weights: { text: number; category: number; location: number; time: number; image: number; ocr: number };
  results: PostMatchResult[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  isSensitiveDocument?: boolean;
  documentType?: string;
  sensitiveReason?: string;
}

export interface SensitiveDocumentItem {
  id: string;
  userId: string;
  ownerName: string;
  ownerEmail: string;
  type: "LOST" | "FOUND";
  status: string;
  visibilityMode: string;
  title: string;
  description: string;
  documentType: string;
  roomText: string | null;
  customLocation: string | null;
  createdAt: string;
  categoryName: string | null;
  areaName: string | null;
  buildingName: string | null;
  mediaId: string | null;
  mediaUrl: string | null;
}
export type ClaimStatus = "PENDING" | "CONVERSATION_OPEN" | "NEED_MORE_INFO" | "ACCEPTED" | "REJECTED" | "CANCELLED";
export type FinderDecision = "PENDING" | "ACCEPTED" | "DECLINED";
export interface ClaimParticipant {
  claimId: string;
  userId: string;
  role: "CLAIMANT" | "FINDER";
  consentStatus: "PENDING" | "ACCEPTED" | "DECLINED";
  joinedAt: string | null;
  fullName: string;
}
export interface ClaimRecord {
  id: string;
  lostPostId: string | null;
  foundPostId: string;
  claimantId: string;
  finderId: string;
  status: ClaimStatus;
  finderDecision: FinderDecision;
  conversationDecision: "PENDING" | "OPEN_CONVERSATION" | "DECLINED";
  appointmentEligible: boolean;
  description: string | null;
  approximateLostAt: string | null;
  approximateLocation: string | null;
  rejectionReason: string | null;
  moreInfoRequest: string | null;
  acceptedAt: string | null;
  rejectedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  claimant: { id: string; fullName: string };
  finder: { id: string; fullName: string };
  posts: { lost: { id: string; title: string | null } | null; found: { id: string; title: string } };
  roomId: string | null;
  participants?: ClaimParticipant[];
  room?: { id: string } | null;
  canSend?: boolean;
  contactPhoto?: { required: boolean; approved: boolean; postId: string; questions: string[] } | null;
  item?: {
    postId: string;
    title: string;
    categoryName: string | null;
    locationLabel: string | null;
    imageUrl: string | null;
  } | null;
  conversation?: {
    lastMessage: string | null;
    lastMessageAt: string | null;
    unreadCount: number;
    custodyEscalated?: boolean;
  };
}
export interface ClaimListResponse { items: ClaimRecord[]; total: number; page: number; pageSize: number; hasMore: boolean; }
export interface ClaimRoomSummary { id: string; claimId: string; status: ClaimStatus; finder: ClaimRecord["finder"]; claimant: ClaimRecord["claimant"]; posts: ClaimRecord["posts"]; updatedAt: string; }
export interface ClaimRoomsResponse { items: ClaimRoomSummary[]; }
export interface ClaimMessage {
  id: string;
  roomId: string;
  sender: { id: string; fullName: string };
  clientMessageId: string | null;
  content: string | null;
  messageType: "TEXT" | "IMAGE" | "SYSTEM";
  mediaUrl?: string | null;
  previewUrl?: string;
  pending?: boolean;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}
export interface ClaimMessagesResponse {
  room: { id: string; claimId: string; status: ClaimStatus; participantRole: "CLAIMANT" | "FINDER"; createdAt: string };
  items: ClaimMessage[];
  hasMore: boolean;
  nextCursor: { before: string; beforeId: string } | null;
}
export interface ClaimEvidence {
  id: string;
  claimId: string;
  uploadedBy: { id: string; fullName: string };
  mediaFormat: string | null;
  mediaBytes: number | null;
  evidenceType: "OWNERSHIP_PROOF" | "ADDITIONAL_DOC" | "PHOTO";
  description: string | null;
  createdAt: string;
  url: string;
}
export interface ClaimEvidenceResponse { items: ClaimEvidence[]; }
export interface VerificationTemplatePrompt {
  key: string;
  prompt: string;
  questionType: "TEXT" | "MASKED_SERIAL" | "MULTIPLE_CHOICE" | "VISUAL_DETAIL";
  privacyLevel: "PRIVATE" | "HIGHLY_PRIVATE";
}
export interface VerificationTemplatesResponse {
  category: string;
  template: {
    id: string;
    version: number;
    minimumAnswers: number;
    prompts: VerificationTemplatePrompt[];
    customFollowUpAllowed: boolean;
  };
}
export interface ClaimVerificationState {
  claimId: string;
  status: ClaimStatus;
  appointmentEligible: boolean;
  participantRole: "CLAIMANT" | "FINDER";
  roomEscalation: { escalatedAt: string; escalatedBy: string | null; reason: string | null } | null;
  policy: {
    templateId: string;
    templateVersion: number;
    minimumAnswers: number;
    answeredCount: number;
    matchedCount?: number;
    readyForDecision: boolean;
    photoContactEligible?: boolean;
  };
  questions: Array<{
    id: string;
    prompt: string;
    questionType: VerificationTemplatePrompt["questionType"];
    privacyLevel: VerificationTemplatePrompt["privacyLevel"];
    status: "DRAFT" | "APPROVED" | "DISABLED";
    assignedAt: string;
    template: { templateId: string; templateVersion: number; promptKey: string } | null;
    answer: { answered: true; attemptCount: number; answeredAt: string; isMatch?: boolean } | null;
  }>;
  history: Array<{
    id: string;
    actorId: string;
    action: string;
    fromStatus: ClaimStatus | null;
    toStatus: ClaimStatus | null;
    metadata: Record<string, unknown> | null;
    createdAt: string;
  }>;
}
export interface ClaimHistoryResponse {
  claimId: string;
  accessScope: "PARTICIPANT" | "STAFF";
  events: Array<{
    id: string;
    action: string;
    fromStatus: ClaimStatus | null;
    toStatus: ClaimStatus | null;
    actor: "Finder" | "Claimant" | "Staff" | "System";
    metadata: { decision?: string; reason?: string; communicationOnly?: boolean } | null;
    createdAt: string;
  }>;
}
export type NotificationType =
  | "MATCH_FOUND"
  | "CLAIM_REQUEST_RECEIVED" | "CLAIM_ACCEPTED" | "CLAIM_MORE_INFO_REQUESTED" | "CLAIM_REJECTED" | "CLAIM_WITHDRAWN" | "CLAIM_ESCALATED"
  | "CHAT_MESSAGE_RECEIVED"
  | "APPOINTMENT_PROPOSED" | "APPOINTMENT_ACCEPTED" | "APPOINTMENT_REJECTED" | "APPOINTMENT_CANCELLED"
  | "APPOINTMENT_REMINDER" | "APPOINTMENT_NO_SHOW" | "APPOINTMENT_HANDOVER_UPDATED" | "RETURN_COMPLETED"
  | "CUSTODY_REQUEST_CREATED" | "CUSTODY_ACCEPTED" | "CUSTODY_REJECTED" | "CUSTODY_CANCELLED" | "CUSTODY_INTAKED"
  | "CUSTODY_RETURNED" | "CUSTODY_OVERDUE" | "CUSTODY_VERIFIED" | "CUSTODY_RESERVED"
  | "CUSTODY_RESERVATION_RELEASED" | "CUSTODY_MOVED" | "CUSTODY_STATUS_CHANGED" | "CUSTODY_LEGAL_HOLD"
  | "CUSTODY_DISPOSITION_REQUESTED" | "CUSTODY_DISPOSITION_APPROVED" | "CUSTODY_DISPOSITION_COMPLETED"
  | "WAREHOUSE_OVERDUE" | "WAREHOUSE_DUE_SOON" | "APPOINTMENT_UPDATED" | "RETURN_UPDATED" | "CUSTODY_UPDATED" | "FEEDBACK_RECEIVED";
export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  entityType: string | null;
  entityId: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}
export interface NotificationListResponse { items: AppNotification[]; unreadTotal: number; }
export interface PostListResponse { total: number; page: number; pageSize: number; items: PostSummary[]; }
export interface PostListFilters {
  q?: string;
  type?: "LOST" | "FOUND";
  status?: PostSummary["status"];
  categoryId?: string;
  areaId?: string;
  buildingId?: string;
  page?: number;
  pageSize?: number;
  sort?: "newest" | "oldest" | "incident_newest" | "incident_oldest";
}
export type AdminCategoryPayload = { name?: string; icon?: string | null; parentId?: string | null; isActive?: boolean; sortOrder?: number };
export type AdminAreaPayload = { name?: string; description?: string | null; isActive?: boolean; sortOrder?: number };
export type AdminBuildingPayload = { name?: string; areaId?: string; isActive?: boolean; sortOrder?: number };
export type AdminHandoverPointPayload = {
  name?: string;
  address?: string;
  areaId?: string | null;
  buildingId?: string | null;
  openingHours?: string | null;
  contactInfo?: string | null;
  mapImageUrl?: string | null;
  mapPositionX?: number | null;
  mapPositionY?: number | null;
  isActive?: boolean;
};
interface SessionResponse { user: CurrentUser; accessToken: string; accessTokenExpiresIn: string; }

const defaultApiUrl = typeof window !== "undefined" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1"
  ? `${window.location.origin}/api`
  : "http://localhost:3001/api";
const API_URL = import.meta.env.VITE_API_URL ?? defaultApiUrl;
let accessToken: string | null = null;
let refreshInFlight: Promise<SessionResponse | null> | null = null;
let sessionGeneration = 0;
let refreshController: AbortController | null = null;
let refreshFailure: ApiError | null = null;

export interface WorkflowRealtimeNotification {
  eventId: string;
  workflow: "CLAIM" | "CHAT" | "APPOINTMENT" | "RETURN" | "CUSTODY";
  roomId: string | null;
  notification: AppNotification;
}

export interface RealtimeHandlers {
  roomId?: string;
  onConnected?: () => void;
  onNotification?: (event: WorkflowRealtimeNotification) => void;
}

export interface ClaimChatSocketHandlers {
  roomId?: string;
  onConnected?: () => void;
  onReconnected?: () => void;
  onMessage?: (message: ClaimMessage) => void;
  onSocket?: (socket: Socket | null) => void;
}

function subscribeRealtime(handlers: RealtimeHandlers) {
  const controller = new AbortController();
  const generation = sessionGeneration;
  const roomQuery = handlers.roomId ? `?roomId=${encodeURIComponent(handlers.roomId)}` : "";

  function wait(milliseconds: number) {
    return new Promise<void>(resolve => {
      if (controller.signal.aborted) return resolve();
      const timer = window.setTimeout(done, milliseconds);
      function done() {
        window.clearTimeout(timer);
        controller.signal.removeEventListener("abort", done);
        resolve();
      }
      controller.signal.addEventListener("abort", done, { once: true });
    });
  }

  function dispatch(frame: string) {
    let event = "message";
    const data: string[] = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return;
    let value: unknown;
    try { value = JSON.parse(data.join("\n")); } catch { return; }
    if (event === "realtime.connected") handlers.onConnected?.();
    if (event === "workflow.notification" && value && typeof value === "object") {
      handlers.onNotification?.(value as WorkflowRealtimeNotification);
    }
  }

  async function consume(response: Response) {
    if (!response.body) throw new Error("Realtime stream body is unavailable");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        for (;;) {
          const boundary = /\r?\n\r?\n/.exec(buffer);
          if (!boundary || boundary.index === undefined) break;
          dispatch(buffer.slice(0, boundary.index));
          buffer = buffer.slice(boundary.index + boundary[0].length);
        }
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    if (!controller.signal.aborted) throw new Error("Realtime stream ended");
  }

  void (async () => {
    let retryDelay = 500;
    while (!controller.signal.aborted && generation === sessionGeneration) {
      try {
        if (!accessToken && !await refreshSession()) return;
        if (controller.signal.aborted || generation !== sessionGeneration) return;
        const headers = new Headers({ Accept: "text/event-stream" });
        if (accessToken) headers.set("authorization", `Bearer ${accessToken}`);
        const response = await fetch(`${API_URL}/realtime${roomQuery}`, {
          headers,
          credentials: "include",
          cache: "no-store",
          signal: controller.signal
        });
        if (response.status === 401) {
          if (!await refreshSession()) return;
          continue;
        }
        if (response.status === 403 || response.status === 404) return;
        if (!response.ok) throw new Error(`Realtime request failed (${response.status})`);
        retryDelay = 500;
        await consume(response);
      } catch (error) {
        if (controller.signal.aborted || generation !== sessionGeneration || (error instanceof Error && error.name === "AbortError")) return;
        await wait(retryDelay);
        retryDelay = Math.min(10_000, retryDelay * 2);
      }
    }
  })();

  return () => controller.abort();
}

function subscribeClaimChatSocket(handlers: ClaimChatSocketHandlers) {
  const generation = sessionGeneration;
  let stopped = false;
  let activeSocket: Socket | null = null;
  let retryTimer: number | null = null;
  let finishWait: (() => void) | null = null;
  let cancelConnection: (() => void) | null = null;
  let retryDelay = 500;
  let wasConnected = false;
  type CloseCode = "UNAUTHENTICATED" | "FORBIDDEN" | "INVALID_REQUEST" | "CONNECTION_LOST";

  function wait(milliseconds: number) {
    return new Promise<void>(resolve => {
      if (stopped) return resolve();
      finishWait = resolve;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        finishWait = null;
        resolve();
      }, milliseconds);
    });
  }

  function connectOnce() {
    return new Promise<{ code: CloseCode; connected: boolean }>(resolve => {
      const endpoint = new URL(`${API_URL.replace(/\/+$/, "")}/realtime/chat-socket`, window.location.href);
      const socket = io(endpoint.origin, {
        path: endpoint.pathname,
        auth: { accessToken, roomId: handlers.roomId ?? "global" },
        withCredentials: true,
        autoConnect: false,
        forceNew: true,
        reconnection: false,
        timeout: 15_000
      });
      activeSocket = socket;
      let connected = false;
      let ready = false;
      let authenticationFailure: CloseCode | null = null;
      let settled = false;
      const current = () => !stopped && !settled && generation === sessionGeneration;
      const readyTimeout = window.setTimeout(() => finish("CONNECTION_LOST"), 15_000);
      const finish = (code: CloseCode) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(readyTimeout);
        if (cancelConnection === cancel) cancelConnection = null;
        if (activeSocket === socket) activeSocket = null;
        handlers.onSocket?.(null);
        socket.removeAllListeners();
        socket.disconnect();
        resolve({ code, connected });
      };
      const cancel = () => finish("CONNECTION_LOST");
      cancelConnection = cancel;

      socket.on("connect", () => {
        if (!current()) { finish("CONNECTION_LOST"); return; }
        connected = true;
      });
      socket.on("ready", (payload: unknown) => {
        if (!current() || ready || !payload || typeof payload !== "object" || (payload as Record<string, unknown>).roomId !== handlers.roomId) return;
        ready = true;
        window.clearTimeout(readyTimeout);
        retryDelay = 500;
        handlers.onSocket?.(socket);
        if (wasConnected) handlers.onReconnected?.();
        else handlers.onConnected?.();
        wasConnected = true;
      });
      socket.on("auth_error", (payload: unknown) => {
        if (!payload || typeof payload !== "object") return;
        const code = (payload as Record<string, unknown>).code;
        if (code === "UNAUTHENTICATED" || code === "FORBIDDEN" || code === "INVALID_REQUEST") finish(code);
      });
      socket.on("chat.message", (payload: unknown) => {
        if (!current() || !ready || !payload || typeof payload !== "object") return;
        const event = payload as Record<string, unknown>;
        if (event.roomId === handlers.roomId && event.message && typeof event.message === "object") {
          handlers.onMessage?.(event.message as ClaimMessage);
        }
      });
      socket.on("connect_error", error => {
        const code = (error as Error & { data?: { code?: unknown } }).data?.code;
        if (code === "UNAUTHENTICATED" || code === "FORBIDDEN" || code === "INVALID_REQUEST") authenticationFailure = code;
        finish(authenticationFailure ?? "CONNECTION_LOST");
      });
      socket.on("disconnect", () => finish(authenticationFailure ?? "CONNECTION_LOST"));

      if (stopped || generation !== sessionGeneration || !accessToken) {
        finish("UNAUTHENTICATED");
        return;
      }
      socket.connect();
    });
  }

  void (async () => {
    while (!stopped && generation === sessionGeneration) {
      if (!accessToken) {
        const session = await refreshSession().catch(() => null);
        if (!session) return;
      }
      const result = await connectOnce();
      if (stopped || generation !== sessionGeneration) return;
      if (result.code === "FORBIDDEN" || result.code === "INVALID_REQUEST") return;
      if (result.code === "UNAUTHENTICATED") {
        const session = await refreshSession().catch(() => null);
        if (!session) return;
      }
      await wait(retryDelay);
      retryDelay = Math.min(10_000, retryDelay * 2);
    }
  })();

  return () => {
    stopped = true;
    handlers.onSocket?.(null);
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    retryTimer = null;
    finishWait?.();
    finishWait = null;
    cancelConnection?.();
    try { activeSocket?.disconnect(); } catch { /* The socket is already closed. */ }
    activeSocket = null;
  };
}

function isMutation(init: RequestInit) {
  const method = (init.method ?? "GET").toUpperCase();
  return !["GET", "HEAD"].includes(method);
}

function normalizeUser(user: CurrentUser): CurrentUser {
  const legacyUser = user as CurrentUser & { avatar?: CurrentUser["avatar"] | null };
  return {
    ...legacyUser,
    avatar: legacyUser.avatar ?? { hasAvatar: false, updatedAt: null }
  };
}

function normalizeSession(session: SessionResponse): SessionResponse {
  return { ...session, user: normalizeUser(session.user) };
}

export class ApiError extends Error {
  readonly retryAt: number;
  constructor(
    message: string,
    public readonly status: number,
    public readonly fieldErrors: Record<string, string[]> = {},
    retryAfterMs = 0,
    public readonly apiCode?: string
  ) {
    super(message);
    this.name = "ApiError";
    this.retryAt = Date.now() + Math.max(0, retryAfterMs);
  }
}

function retryAfterMs(value: string | null) {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const deadline = Date.parse(value);
  return Number.isFinite(deadline) ? Math.max(0, deadline - Date.now()) : 0;
}

function invalidateSession() {
  sessionGeneration++;
  refreshController?.abort();
  refreshController = null;
  refreshInFlight = null;
  refreshFailure = null;
  accessToken = null;
}

async function raw<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const generation = sessionGeneration;
  if (typeof navigator !== "undefined" && !navigator.onLine && isMutation(init)) {
    throw new Error("Bạn đang offline. Thao tác này chưa được gửi và cần kết nối mạng để thực hiện.");
  }
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (accessToken) headers.set("authorization", `Bearer ${accessToken}`);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers, credentials: "include" });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("Không có kết nối mạng. Thao tác chưa được ghi nhận. Vui lòng thử lại khi có mạng.");
  }
  if (typeof window !== "undefined" && response.headers.get("x-lnfs-cache") === "stale") {
    window.dispatchEvent(new CustomEvent("lnfs:stale-data", { detail: { path } }));
  }
  if (response.status === 401 && retry && path !== "/auth/refresh") {
    if (generation !== sessionGeneration) throw new Error("Phiên đăng nhập đã thay đổi. Yêu cầu cũ không được gửi lại.");
    const session = await refreshSession();
    if (generation !== sessionGeneration) throw new Error("Phiên đăng nhập đã thay đổi. Yêu cầu cũ không được gửi lại.");
    if (session) return raw<T>(path, init, false);
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { code?: string; message?: string; errors?: Record<string, unknown> };
    const apiCode = typeof payload.code === "string" ? payload.code : undefined;
    const fieldErrors: Record<string, string[]> = {};
    if (payload.errors && typeof payload.errors === "object") {
      for (const [field, messages] of Object.entries(payload.errors)) {
        if (Array.isArray(messages)) fieldErrors[field] = messages.filter((message): message is string => typeof message === "string");
      }
    }
    if (response.status === 403 && apiCode === "ACCOUNT_BANNED" && typeof window !== "undefined") {
      invalidateSession();
      window.dispatchEvent(new CustomEvent("lnfs:account-banned", { detail: { message: payload.message } }));
    }
    throw new ApiError(payload.message ?? "Yêu cầu không thành công", response.status, fieldErrors, retryAfterMs(response.headers.get("retry-after")), apiCode);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export async function refreshSession() {
  if (refreshFailure && refreshFailure.retryAt > Date.now()) throw refreshFailure;
  if (!refreshInFlight) {
    const generation = sessionGeneration;
    const controller = new AbortController();
    refreshController = controller;
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    const request: Promise<SessionResponse | null> = raw<SessionResponse>("/auth/refresh", { method: "POST", signal: controller.signal }, false)
      .then((session) => {
        if (generation !== sessionGeneration) return null;
        const normalized = normalizeSession(session);
        accessToken = normalized.accessToken;
        refreshFailure = null;
        return normalized;
      })
      .catch((reason: unknown) => {
        if (generation !== sessionGeneration) return null;
        if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403)) {
          accessToken = null;
          refreshFailure = null;
          window.dispatchEvent(new Event("lnfs:session-ended"));
          return null;
        }
        const delay = reason instanceof ApiError ? Math.max(2000, reason.retryAt - Date.now()) : 2000;
        refreshFailure = new ApiError(reason instanceof Error && reason.name !== "AbortError" ? reason.message : "Chưa thể khôi phục phiên. Vui lòng thử lại.", reason instanceof ApiError ? reason.status : 503, {}, delay);
        throw refreshFailure;
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (refreshInFlight === request) { refreshInFlight = null; refreshController = null; }
      });
    refreshInFlight = request;
  }
  return refreshInFlight;
}

function storeSession(session: SessionResponse, generation: number) {
  if (generation !== sessionGeneration) throw new Error("Yêu cầu đăng nhập đã được thay thế.");
  const normalized = normalizeSession(session);
  accessToken = normalized.accessToken;
  return normalized.user;
}

function queryString(filters: object) {
  const query = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== "") query.set(key, String(value));
  });
  const value = query.toString();
  return value ? `?${value}` : "";
}

/** A conversation is persisted only after at least one message exists. */
async function findConversationByPost(postId: string) {
  let page = 1;
  do {
    const result = await raw<ClaimListResponse>(`/claims?page=${page}&pageSize=50`);
    const match = result.items.find((claim) => {
      const samePost = claim.item?.postId === postId || claim.posts.found.id === postId || claim.posts.lost?.id === postId;
      const hasMessage = Boolean(claim.conversation?.lastMessageAt || claim.conversation?.lastMessage);
      return samePost && hasMessage;
    });
    if (match) return match;
    if (!result.hasMore) return null;
    page += 1;
  } while (page <= 100);
  return null;
}

async function mediaBlob(path: string, retry = true, errorMessage = "Không thể tải ảnh"): Promise<Blob> {
  const generation = sessionGeneration;
  const headers = new Headers();
  if (accessToken) headers.set("authorization", `Bearer ${accessToken}`);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path.replace(/^\/api/, "")}`, { headers, credentials: "include" });
  } catch {
    throw new Error(errorMessage);
  }
  if (response.status === 401 && retry && generation === sessionGeneration) {
    const session = await refreshSession();
    if (session && generation === sessionGeneration) return mediaBlob(path, false, errorMessage);
  }
  if (!response.ok) throw new Error(errorMessage);
  return response.blob();
}

export const api = {
  subscribeRealtime: (handlers: RealtimeHandlers) => subscribeRealtime(handlers),
  subscribeClaimChatSocket: (handlers: ClaimChatSocketHandlers) => subscribeClaimChatSocket(handlers),
  listAppointments: (filters:{claimId?:string;page?:number}={},signal?:AbortSignal) => raw<{results:import("./workflow-types").Appointment[];total:number}>(`/appointments${queryString(filters)}`,{signal}),
  getAppointment: (id:string,signal?:AbortSignal) => raw<import("./workflow-types").Appointment>(`/appointments/${id}`,{signal}),
  createAppointment: (payload:{claimId:string;proposedAt:string;handoverPointId?:string;customLocation?:string;requestKey:string}) => raw<import("./workflow-types").Appointment>("/appointments",{method:"POST",body:JSON.stringify(payload)}),
  actOnAppointment: (id:string,payload:{action:import("./workflow-types").AppointmentAction;version:number;requestKey:string;physicallyChecked?:boolean;reason?:string}) => raw<import("./workflow-types").Appointment>(`/appointments/${id}/actions`,{method:"POST",body:JSON.stringify(payload)}),
  getAppointmentMinutes: (id: string, signal?: AbortSignal) => raw<import("./workflow-types").HandoverMinutesResponse>(`/appointments/${id}/minutes`, { signal }),
  saveAppointmentMinutesDraft: (id: string, payload: {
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
  }) => raw<import("./workflow-types").HandoverMinutesResponse>(`/appointments/${id}/minutes`, { method: "PUT", body: JSON.stringify(payload) }),
  confirmAppointmentMinutes: (id: string, payload: {
    version: number;
    requestKey: string;
    physicallyChecked: boolean;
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
  }) => raw<{ appointment: import("./workflow-types").Appointment; minutes: import("./workflow-types").HandoverMinutesResponse }>(`/appointments/${id}/minutes/confirm`, { method: "POST", body: JSON.stringify(payload) }),
  listStaffDirectHandovers: (filters: { status?: string; q?: string; page?: number; pageSize?: number } = {}) =>
    raw<import("./workflow-types").StaffDirectHandoverListResponse>(`/staff/direct-handovers${queryString(filters)}`),
  inspectStaffDirectHandover: (appointmentId: string, reason: string) =>
    raw<import("./workflow-types").StaffDirectHandoverInspectResponse>(`/staff/direct-handovers/${appointmentId}/inspect`, { method: "POST", body: JSON.stringify({ reason }) }),
  getItemJourney: (id:string,filters:{page?:number;asOf?:string}={},signal?:AbortSignal) => raw<import("./workflow-types").Journey>(`/posts/${id}/journey${queryString(filters)}`,{signal}),
  listAudit: (filters:import("./workflow-types").AuditFilter={},signal?:AbortSignal) => raw<{results:import("./workflow-types").ActivityEvent[];total:number}>(`/admin/audit${queryString(filters)}`,{signal}),
  exportAudit: (filters:import("./workflow-types").AuditFilter,format:"csv"|"json") => mediaBlob(`/admin/audit/export${queryString({...filters,format})}`,true,"Không thể xuất nhật ký. Hãy kiểm tra quyền và giới hạn 5.000 sự kiện."),
  requestRegistrationOtp: (email: string) => raw<{ delivered: boolean; expiresInMinutes: number }>("/auth/register/request-otp", { method: "POST", body: JSON.stringify({ email }) }),
  register: async (payload: { email: string; otp: string; password: string; fullName: string; audienceRole: "STUDENT" | "LECTURER"; studentCode?: string; phoneNumber?: string }) => {
    invalidateSession();
    const generation = sessionGeneration;
    return storeSession(await raw<SessionResponse>("/auth/register", { method: "POST", body: JSON.stringify(payload) }, false), generation);
  },
  login: async (email: string, password: string) => {
    invalidateSession();
    const generation = sessionGeneration;
    return storeSession(await raw<SessionResponse>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }, false), generation);
  },
  logout: async () => {
    invalidateSession();
    const generation = sessionGeneration;
    try {
      await raw<void>("/auth/logout", { method: "POST" }, false);
    } finally {
      if (generation === sessionGeneration) accessToken = null;
    }
  },
  forgotPassword: (email: string) => raw<{ delivered: boolean; message: string }>("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) }),
  resetPassword: (email: string, token: string, newPassword: string) => raw<{ reset: boolean }>("/auth/reset-password", { method: "POST", body: JSON.stringify({ email, token, newPassword }) }),
  me: () => raw<{ user: CurrentUser }>("/auth/me").then((payload) => normalizeUser(payload.user)),
  updateProfile: (payload: Partial<Pick<CurrentUser, "fullName" | "studentCode" | "phoneNumber">>) => raw<{ user: CurrentUser }>("/auth/profile", { method: "PATCH", body: JSON.stringify(payload) }).then((result) => normalizeUser(result.user)),
  uploadProfileAvatar: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return raw<{ user: CurrentUser }>("/auth/profile/avatar", { method: "PATCH", body: form }).then((result) => normalizeUser(result.user));
  },
  getProfileAvatar: () => mediaBlob("/auth/profile/avatar", true, "Không thể tải ảnh đại diện"),
  getActivitySummary: () => raw<ProfileActivitySummary>("/auth/activity"),
  getPostCatalog: () => raw<PostCatalog>("/posts/catalog"),
  getLostIllustrationDraft: (signal?: AbortSignal) => raw<LostIllustrationDraft>("/posts/illustrations/draft", { cache: "no-store", signal }).then(illustrationDraft),
  clearLostIllustrationDraft: () => raw<void>("/posts/illustrations/draft", { method: "DELETE" }),
  generateLostIllustration: (payload: { type: "LOST"; title: string; description: string; categoryId: string; requestId: string }) =>
    raw<{ attempt: LostIllustration; draft: LostIllustrationDraft }>("/posts/illustrations", { method: "POST", cache: "no-store", body: JSON.stringify(payload) })
      .then(result => ({ ...result, draft: illustrationDraft(result.draft) })),
  listPosts: (filters: PostListFilters = {}) => raw<PostListResponse>(`/posts${queryString(filters)}`),
  listManagedPosts: (filters: PostListFilters = {}) => raw<PostListResponse>(`/posts/management${queryString(filters)}`),
  moderateAdminPost: (id: string, payload: { actionType: "HIDE_POST" | "DELETE_POST"; reason: string }) => raw<void>(`/admin/posts/${id}/moderation`, { method: "PATCH", body: JSON.stringify(payload) }),
  listMyPosts: (filters: PostListFilters = {}) => raw<PostListResponse>(`/posts/mine${queryString(filters)}`),
  getPost: (postId: string) => raw<PostSummary>(`/posts/${postId}`),
  closePost: (postId: string) => raw<PostSummary>(`/posts/${postId}/close`, { method: "POST" }),
  deletePost: (postId: string) => raw<void>(`/posts/${postId}`, { method: "DELETE" }),
  getPostMedia: (path: string) => mediaBlob(path),
  createPost: (payload: CreatePostPayload) => raw<CreatedPost>("/posts", { method: "POST", body: JSON.stringify(payload) }),
  submitPostWithMedia: (payload: CreatePostPayload, files: File[]) => {
    const form = new FormData();
    form.append("payload", JSON.stringify(payload));
    files.forEach((file) => form.append("files", file));
    return raw<CreatedPost>("/posts/submit", { method: "POST", body: form });
  },
  analyzePostImage: (type: "LOST" | "FOUND", files: File[], provider?: "gemini" | "deepseek", signal?: AbortSignal) => {
    const form = new FormData();
    form.append("type", type);
    if (provider) form.append("provider", provider);
    files.forEach((file) => form.append("files", file));
    return raw<ImageAnalysisResult>("/posts/analyze-image", { method: "POST", body: form, signal });
  },
  uploadPostMedia: (postId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    form.append("mediaKind", "ITEM");
    return raw(`/posts/${postId}/media`, { method: "POST", body: form });
  },
  getPostMatches: (postId: string, page = 1, pageSize = 20) => raw<PostMatchesResponse>(`/posts/${postId}/matches${queryString({ page, pageSize })}`),
  recalculatePostMatches: (postId: string, page = 1, pageSize = 20) => raw<PostMatchesResponse>(`/posts/${postId}/matches/recalculate${queryString({ page, pageSize })}`, { method: "POST" }),
  submitMatchFeedback: (postId: string, matchId: string, payload: { value: MatchFeedbackValue; note?: string | null; correlationKey: string }) => raw<MatchFeedbackRecord>(`/posts/${postId}/matches/${matchId}/feedback`, { method: "POST", body: JSON.stringify(payload) }),
  dismissMatch: (postId: string, matchId: string, payload: { reason?: string | null; correlationKey: string }) => raw<{ id: string; correlationKey: string; reason: string | null; createdAt: string }>(`/posts/${postId}/matches/${matchId}/dismiss`, { method: "POST", body: JSON.stringify(payload) }),
  listCompletedReturns: (page = 1) => raw<{ items: Array<{ id: string; postTitle: string; completedAt: string; rating: number | null }>; page: number; hasMore: boolean }>(`/returns/completed?page=${page}`),
  getReturnFeedbackEligibility: (appointmentId: string) => raw<ReturnFeedbackEligibility>(`/returns/${appointmentId}/feedback/eligibility`),
  submitReturnFeedback: (appointmentId: string, payload: { rating: number; comment?: string | null; idempotencyKey: string }) => raw<SubmitReturnFeedbackResponse>(`/returns/${appointmentId}/feedback`, { method: "POST", body: JSON.stringify(payload) }),
  listClaims: (query?: { page?: number; pageSize?: number }) => {
    const params = new URLSearchParams();
    if (query?.page) params.set("page", String(query.page));
    if (query?.pageSize) params.set("pageSize", String(query.pageSize));
    const suffix = params.toString() ? `?${params.toString()}` : "";
    return raw<ClaimListResponse>(`/claims${suffix}`);
  },
  findConversationByPost,
  getClaim: (claimId: string, signal?: AbortSignal) => raw<ClaimRecord>(`/claims/${claimId}`, { signal }),
  getClaimHistory: (claimId: string, signal?: AbortSignal) => raw<ClaimHistoryResponse>(`/claims/${claimId}/history`, { signal }),
  createClaim: (payload: ({ postId: string } | { lostPostId: string; foundPostId: string }) & { description?: string; requestKey?: string; contactCheckId?: string; sourceFoundPostId?: string }) => {
    const requestKey = payload.requestKey ?? crypto.randomUUID();
    return raw<ClaimRecord & { idempotent: boolean }>("/claims", { method: "POST", headers: { "Idempotency-Key": requestKey }, body: JSON.stringify({ ...payload, requestKey: undefined }) });
  },
  createDirectMessage: (postId: string, content: string, clientMessageId: string = crypto.randomUUID(), sourceFoundPostId?: string, contactCheckId?: string) =>
    raw<{ claim: ClaimRecord; message: ClaimMessage }>("/claims/direct-messages", { method: "POST", headers: { "Idempotency-Key": clientMessageId }, body: JSON.stringify({ postId, content, sourceFoundPostId, contactCheckId }) }),
  checkLostContactPhoto: (postId: string, file: File) => {
    const form = new FormData(); form.append("postId",postId); form.append("file",file);
    return raw<{ checkId: string | null; approved: boolean; score: number; expiresAt: string | null; questions?: string[] }>("/claims/contact-photo-checks", { method: "POST", body: form });
  },
  attachContactPhoto: (claimId: string, contactCheckId: string) => raw<ClaimRecord>(`/claims/${claimId}/contact-photo`, { method: "POST", body: JSON.stringify({ contactCheckId }) }),
  decideClaim: (claimId: string, decision: "ACCEPT" | "DECLINE" | "REQUEST_MORE_INFO", note: string, idempotencyKey: string = crypto.randomUUID()) => raw<ClaimRecord>(`/claims/${claimId}/decision`, { method: "POST", headers: { "Idempotency-Key": idempotencyKey }, body: JSON.stringify({ decision, note }) }),
  withdrawClaim: (claimId: string, idempotencyKey: string = crypto.randomUUID()) => raw<ClaimRecord>(`/claims/${claimId}/withdraw`, { method: "POST", headers: { "Idempotency-Key": idempotencyKey } }),
  listClaimRooms: () => raw<ClaimRoomsResponse>("/claims/rooms"),
  getClaimRoom: (claimId: string) => raw<{ id: string; claimId: string; status: ClaimStatus; participantRole: "CLAIMANT" | "FINDER"; createdAt: string }>(`/claims/${claimId}/room`),
  listClaimMessages: (claimId: string, query?: { before?: string; beforeId?: string; limit?: number }, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (query?.before) params.set("before", query.before);
    if (query?.beforeId) params.set("beforeId", query.beforeId);
    if (query?.limit) params.set("limit", String(query.limit));
    const suffix = params.toString() ? `?${params.toString()}` : "";
    return raw<ClaimMessagesResponse>(`/claims/${claimId}/messages${suffix}`, { signal });
  },
  sendClaimMessage: (claimId: string, content: string, clientMessageId: string = crypto.randomUUID()) => raw<ClaimMessage>(`/claims/${claimId}/messages`, { method: "POST", headers: { "Idempotency-Key": clientMessageId }, body: JSON.stringify({ content }) }),
  sendClaimImage: (claimId: string, file: File, content: string, clientMessageId: string) => {
    const form = new FormData(); form.append("file", file); form.append("content", content);
    return raw<ClaimMessage>(`/claims/${claimId}/messages/images`, { method: "POST", headers: { "Idempotency-Key": clientMessageId }, body: form });
  },
  listClaimEvidence: (claimId: string, signal?: AbortSignal) => raw<ClaimEvidenceResponse>(`/claims/${claimId}/evidence`, { signal }),
  uploadClaimEvidence: (claimId: string, file: File, description?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (description) form.append("description", description);
    return raw<ClaimEvidence>(`/claims/${claimId}/evidence`, { method: "POST", body: form });
  },
  getClaimEvidenceMedia: (path: string) => mediaBlob(path),
  getClaimVerificationTemplates: (claimId: string, signal?: AbortSignal) => raw<VerificationTemplatesResponse>(`/claims/${claimId}/verification/templates`, { signal }),
  getClaimVerification: (claimId: string, signal?: AbortSignal) => raw<ClaimVerificationState>(`/claims/${claimId}/verification`, { signal }),
  sendClaimVerificationQuestion: (claimId: string, payload: {
    templateId: string;
    templateVersion: number;
    promptKey: string;
    prompt: string;
    idempotencyKey: string;
  }) => raw<ClaimVerificationState>(`/claims/${claimId}/verification/questions`, {
    method: "POST", headers: { "Idempotency-Key": payload.idempotencyKey }, body: JSON.stringify({ ...payload, idempotencyKey: undefined })
  }),
  answerClaimVerificationQuestion: (claimId: string, questionId: string, answer: string, idempotencyKey: string) => raw<ClaimVerificationState>(`/claims/${claimId}/verification/questions/${questionId}/answer`, {
    method: "POST", headers: { "Idempotency-Key": idempotencyKey }, body: JSON.stringify({ answer })
  }),
  decideClaimVerification: (claimId: string, payload: {
    decision: "VERIFY_FOR_MEETUP" | "REQUEST_MORE_INFO" | "DECLINE" | "ESCALATE_TO_CUSTODY";
    reason: string;
    handoverPointId?: string;
    requestedIntakeAt?: string;
    correctsEventId?: string;
    idempotencyKey: string;
  }) => raw<{ claim: ClaimRecord; verification: ClaimVerificationState; message: ClaimMessage | null }>(`/claims/${claimId}/verification/decision`, {
    method: "POST", headers: { "Idempotency-Key": payload.idempotencyKey }, body: JSON.stringify({ ...payload, idempotencyKey: undefined })
  }),
  listNotifications: (limit = 20) => raw<NotificationListResponse>(`/notifications?limit=${Math.min(50, Math.max(1, Math.trunc(limit)))}`),
  markNotificationRead: (notificationId: string) => raw<{ read: boolean }>(`/notifications/${notificationId}/read`, { method: "POST" }),
  markAllNotificationsRead: () => raw<{ read: boolean; count: number }>("/notifications/read-all", { method: "POST" }),
  getNotificationEmailPreferences: () => raw<{ preferences: NotificationEmailPreferences }>("/notifications/preferences").then((result) => result.preferences),
  updateNotificationEmailPreferences: (payload: Omit<NotificationEmailPreferences, "userId" | "updatedAt">) => raw<{ preferences: NotificationEmailPreferences }>("/notifications/preferences", { method: "PUT", body: JSON.stringify(payload) }).then((result) => result.preferences),
  getPushNotificationStatus: () => raw<{ enabled: boolean; publicKey: string | null }>("/notifications/push/status"),
  registerPushSubscription: (payload: { endpoint: string; p256dh: string; auth: string }) => raw<{ registered: boolean }>("/notifications/push/subscriptions", { method: "POST", body: JSON.stringify(payload) }),
  removePushSubscription: (endpoint: string) => raw<{ removed: boolean }>("/notifications/push/subscriptions", { method: "DELETE", body: JSON.stringify({ endpoint }) }),
  getAdminCatalog: () => raw<AdminCatalog>("/admin/catalog"),
  createAdminCategory: (payload: Required<Pick<AdminCategoryPayload, "name">> & AdminCategoryPayload) => raw<AdminCategory>("/admin/categories", { method: "POST", body: JSON.stringify(payload) }),
  updateAdminCategory: (id: string, payload: AdminCategoryPayload) => raw<AdminCategory>(`/admin/categories/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteAdminCategory: (id: string) => raw<void>(`/admin/categories/${id}`, { method: "DELETE" }),
  createAdminArea: (payload: Required<Pick<AdminAreaPayload, "name">> & AdminAreaPayload) => raw<AdminArea>("/admin/areas", { method: "POST", body: JSON.stringify(payload) }),
  updateAdminArea: (id: string, payload: AdminAreaPayload) => raw<AdminArea>(`/admin/areas/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteAdminArea: (id: string) => raw<void>(`/admin/areas/${id}`, { method: "DELETE" }),
  createAdminBuilding: (payload: Required<Pick<AdminBuildingPayload, "name" | "areaId">> & AdminBuildingPayload) => raw<AdminBuilding>("/admin/buildings", { method: "POST", body: JSON.stringify(payload) }),
  updateAdminBuilding: (id: string, payload: AdminBuildingPayload) => raw<AdminBuilding>(`/admin/buildings/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteAdminBuilding: (id: string) => raw<void>(`/admin/buildings/${id}`, { method: "DELETE" }),
  listPublicHandoverPoints: () => raw<{ handoverPoints: Array<Omit<AdminHandoverPoint, "activeAppointments" | "createdAt">> }>("/handover-points"),
  createAdminHandoverPoint: (payload: Required<Pick<AdminHandoverPointPayload, "name" | "address">> & AdminHandoverPointPayload) => raw<AdminHandoverPoint>("/admin/handover-points", { method: "POST", body: JSON.stringify(payload) }),
  updateAdminHandoverPoint: (id: string, payload: AdminHandoverPointPayload) => raw<AdminHandoverPoint>(`/admin/handover-points/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  uploadAdminHandoverMap: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return raw<AdminHandoverPoint>(`/admin/handover-points/${id}/map-image`, { method: "POST", body: form });
  },
  deleteAdminHandoverPoint: (id: string) => raw<void>(`/admin/handover-points/${id}`, { method: "DELETE" }),
  listAdminUsers: (filters: AdminUserFilters = {}) => raw<AdminUserListResponse>(`/admin/users${queryString(filters)}`),
  getAdminUser: (id: string) => raw<AdminUser>(`/admin/users/${id}`),
  createAdminUser: (payload: CreateAdminUserPayload) => raw<AdminUser>("/admin/users", { method: "POST", body: JSON.stringify(payload) }),
  updateAdminUser: (id: string, payload: UpdateAdminUserPayload) => raw<AdminUser>(`/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  changeAdminUserRole: (id: string, accessRole: AdminAccessRole, reason?: string) => raw<AdminUser>(`/admin/users/${id}/role`, { method: "PATCH", body: JSON.stringify({ accessRole, reason }) }),
  changeAdminUserStatus: (id: string, status: AdminUserStatus, reason?: string) => raw<AdminUser>(`/admin/users/${id}/status`, { method: "PATCH", body: JSON.stringify({ status, reason }) }),
  deleteAdminUser: (id: string) => raw<void>(`/admin/users/${id}`, { method: "DELETE" }),
  listAdminReports: (filters: AdminReportFilters = {}) => raw<AdminReportListResponse>(`/admin/reports${queryString(filters)}`),
  getAdminReport: (id: string) => raw<AdminModerationReportDetail>(`/admin/reports/${id}`),
  reviewAdminReport: (id: string, payload: ReviewAdminReportPayload) => raw<AdminModerationReport>(`/admin/reports/${id}/review`, { method: "PATCH", body: JSON.stringify(payload) }),
  submitReport: (payload: { targetType: ReportSourceType; targetId: string; reason: string; details?: string; idempotencyKey: string }) => raw<UserReport>("/reports", { method: "POST", body: JSON.stringify(payload) }),
  listMyReports: (filters: { status?: UserReportStatus | ""; page?: number; pageSize?: number } = {}) => raw<UserReportListResponse>(`/reports/mine${queryString(filters)}`),
  getMyReport: (id: string) => raw<UserReport>(`/reports/mine/${id}`),
  withdrawMyReport: (id: string) => raw<UserReport>(`/reports/mine/${id}/withdraw`, { method: "POST" }),
  getAdminDashboardKpis: (filters: AdminKpiFilters = {}) => raw<AdminDashboardKpis>(`/admin/dashboard/kpis${queryString(filters)}`),
  exportAdminStatistics: (payload: AdminStatisticsExportPayload) => raw<AdminStatisticsExportResponse>("/admin/statistics/export", { method: "POST", body: JSON.stringify(payload) }),
  getRadarAnalytics: (filtersOrFrom?: RadarAnalyticsFilters | string, to?: string) => {
    const filters: RadarAnalyticsFilters =
      typeof filtersOrFrom === "string"
        ? { from: filtersOrFrom, to }
        : (filtersOrFrom ?? {});
    return raw<RadarAnalytics>(`/radar/analytics${queryString(filters)}`);
  },
  acknowledgeRadarAlert: (id: string) =>
    raw<RadarAcknowledgeResponse>(`/radar/alerts/${id}/acknowledge`, { method: "POST" }),
  listSystemConfigs: (filters: SystemConfigFilters = {}) => raw<SystemConfigListResponse>(`/admin/configs${queryString(filters)}`),
  getSystemConfig: (id: string) => raw<SystemConfig>(`/admin/configs/${id}`),
  createSystemConfig: (payload: Required<Pick<SystemConfigPayload, "configKey" | "configValue" | "valueType">> & SystemConfigPayload) => raw<SystemConfig>("/admin/configs", { method: "POST", body: JSON.stringify(payload) }),
  updateSystemConfig: (id: string, payload: SystemConfigPayload) => raw<SystemConfig>(`/admin/configs/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  getSystemConfigHistory: (id: string, limit = 20) => raw<ConfigHistoryResponse>(`/admin/configs/${id}/history?limit=${limit}`),
  deleteSystemConfig: (id: string) => raw<void>(`/admin/configs/${id}`, { method: "DELETE" }),
  getPublicConfig: () => raw<PublicConfigResponse>("/config/public"),
  getWarehouseCatalog: () => raw<WarehouseCatalog>("/staff/warehouse-items/catalog"),
    extractWarehouseConversation: (payload: { mode: WarehouseConversationMode; intakeKind?: "WALK_IN" | "CUSTODY_REQUEST"; warehouseItemId?: string; messages: WarehouseConversationMessage[] }, images: File[] = []) => {
      if (images.length) {
        const form = new FormData();
        form.append("payload", JSON.stringify(payload));
        images.forEach(image => form.append("images", image));
        return raw<WarehouseConversationExtraction>("/staff/warehouse-conversations/extract", { method: "POST", body: form });
      }
      return raw<WarehouseConversationExtraction>("/staff/warehouse-conversations/extract", { method: "POST", body: JSON.stringify(payload) });
    },
  getDispositionContext: (id: string) => raw<{
    status: WarehouseStatus; eligible: boolean; reasons: string[]; legalHold: boolean; retentionDeadline: string | null;
    orders: Array<{ id: string; requesterId: string; requesterName: string; approverName: string | null; target: "DISPOSED" | "DONATED" | "TRANSFERRED"; reason: string; status: string; createdAt: string; approvedAt: string | null; executedAt: string | null }>;
    proofs: Array<{ id: string }>; logs: WarehouseStorageLog[];
  }>(`/staff/warehouse-items/${id}/disposition`),
  setWarehouseLegalHold: (id: string, held: boolean, reason: string) => raw<void>(`/staff/warehouse-items/${id}/legal-hold`, { method: "POST", body: JSON.stringify({ held, reason }) }),
  requestDisposition: (id: string, target: string, reason: string) => raw<{ approvalId: string }>(`/staff/warehouse-items/${id}/disposition`, { method: "POST", body: JSON.stringify({ target, reason }) }),
  approveDisposition: (id: string) => raw<void>(`/staff/warehouse-approvals/${id}/approve`, { method: "POST" }),
  executeDisposition: (id: string, proofIds: string[]) => raw<void>(`/staff/warehouse-approvals/${id}/execute`, { method: "POST", body: JSON.stringify({ proofIds }) }),
  listWarehouseItems: (filters: WarehouseFilters = {}) => raw<WarehouseDashboard>(`/staff/warehouse-items${queryString(filters)}`),
  listSensitiveDocuments: (q?: string) => raw<{ success: boolean; items: SensitiveDocumentItem[] }>(`/staff/sensitive-documents${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  createWarehouseItem: (payload: CreateWarehouseItemPayload) => raw<WarehouseItem>("/staff/warehouse-items", { method: "POST", body: JSON.stringify(payload) }),
  updateWarehouseItem: (id: string, payload: UpdateWarehouseItemPayload) => raw<WarehouseItem>(`/staff/warehouse-items/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  returnWarehouseItem: (id: string, payload: ReturnWarehouseItemPayload) => raw<WarehouseItem>(`/staff/warehouse-items/${id}/return`, { method: "POST", body: JSON.stringify(payload) }),
  uploadWarehouseProof: (file: File, itemId: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("itemId", itemId);
    return raw<{ id: string; url: string }>("/staff/warehouse-items/upload-proof", { method: "POST", body: form });
  },
  getWarehouseProof: (id: string) => mediaBlob(`/staff/warehouse-proofs/${id}`),
  getWarehouseImage: (id: string, provenance: WarehouseImage["provenance"]) => mediaBlob(`/staff/warehouse-images/${id}?provenance=${provenance}`),
  getWarehouseImages: (id: string) => raw<{ images: WarehouseImage[] }>(`/staff/warehouse-items/${id}/images`),
  getCustodyIntakeContext: (id: string) => raw<CustodyIntakeContext>(`/staff/custody-requests/${id}/intake-context`),
  uploadIntakeImage: (file: File, intakeKey: string, custodyRequestId?: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("intakeKey", intakeKey);
    if (custodyRequestId) form.append("custodyRequestId", custodyRequestId);
    return raw<{ id: string; url: string }>("/staff/warehouse-intake-images", { method: "POST", body: form });
  },
  deleteIntakeImage: (id: string, intakeKey: string) => raw<{ removed: boolean }>(`/staff/warehouse-intake-images/${id}`, { method: "DELETE", body: JSON.stringify({ intakeKey }) }),
  getWarehouseReturnRecipients: (id: string) => raw<{ recipients: Array<{ claimId: string; recipientId: string; fullName: string }> }>(`/staff/warehouse-items/${id}/return-recipients`),
  getWarehouseReturnClaimReviews: (id: string) => raw<{ claims: Array<{ claimId: string; recipientId: string; fullName: string; description: string | null; status: string; verified: boolean }> }>(`/staff/warehouse-items/${id}/return-claim-reviews`),
  verifyWarehouseClaim: (id: string, payload: { claimId: string; recipientId: string; verified: boolean; reason: string }) => raw<{ claims: Array<{ claimId: string; recipientId: string; fullName: string; description: string | null; status: string; verified: boolean }> }>(`/staff/warehouse-items/${id}/verify-claim`, { method: "POST", body: JSON.stringify(payload) }),
  getWarehouseLogs: (id: string) => raw<{ logs: WarehouseStorageLog[] }>(`/staff/warehouse-items/${id}/logs`).then((payload) => payload.logs),
  // Custody requests
  listCustodyRequests: (filters: CustodyRequestFilters = {}) => raw<CustodyRequestListResponse>(`/staff/custody-requests${queryString(filters)}`),
  getCustodyRequest: (id: string) => raw<CustodyRequestDetailResponse>(`/staff/custody-requests/${id}`),
  getMyCustodyRequestByPost: (postId: string) => raw<{ request: CustodyRequest | null; warehouseItem?: { id: string; status: WarehouseStatus } | null }>(`/staff/custody-requests/mine/post/${postId}`),
  createCustodyRequest: (payload: CreateCustodyRequestPayload) => raw<{ request: CustodyRequest; idempotent: boolean }>("/staff/custody-requests", { method: "POST", body: JSON.stringify(payload) }),
  acceptCustodyRequest: (id: string, payload: AcceptCustodyRequestPayload) => raw<CustodyRequest>(`/staff/custody-requests/${id}/accept`, { method: "PATCH", body: JSON.stringify(payload) }),
  rejectCustodyRequest: (id: string, payload: RejectCustodyRequestPayload) => raw<CustodyRequest>(`/staff/custody-requests/${id}/reject`, { method: "PATCH", body: JSON.stringify(payload) }),
  cancelCustodyRequest: (id: string, payload: CancelCustodyRequestPayload) => raw<CustodyRequest>(`/staff/custody-requests/${id}/cancel`, { method: "PATCH", body: JSON.stringify(payload) }),
  confirmCustodyIntake: (id: string, payload: IntakeCustodyRequestPayload) => raw<CustodyRequest>(`/staff/custody-requests/${id}/intake`, { method: "POST", body: JSON.stringify(payload) }),
  analyzeDamageInspection: async (file: File) => {
    let fileToSend = file;
    if (file.type === "image/webp" || file.name.toLowerCase().endsWith(".webp")) {
      try {
        fileToSend = await new Promise<File>((resolve) => {
          const img = new Image();
          const url = URL.createObjectURL(file);
          img.onload = () => {
            URL.revokeObjectURL(url);
            const canvas = document.createElement("canvas");
            canvas.width = img.naturalWidth || img.width;
            canvas.height = img.naturalHeight || img.height;
            const ctx = canvas.getContext("2d");
            ctx?.drawImage(img, 0, 0);
            canvas.toBlob((blob) => {
              if (blob) {
                resolve(new File([blob], file.name.replace(/\.[^.]+$/, ".png"), { type: "image/png" }));
              } else {
                resolve(file);
              }
            }, "image/png");
          };
          img.onerror = () => {
            URL.revokeObjectURL(url);
            resolve(file);
          };
          img.src = url;
        });
      } catch {
        fileToSend = file;
      }
    }
    const form = new FormData();
    form.append("file", fileToSend);
    return raw<DamageAnalysisResult>("/damage-inspection/analyze", { method: "POST", body: form });
  },
  getDamageInspectionStatus: () => raw<{ status: string; runtime: string }>("/damage-inspection/status")
};
