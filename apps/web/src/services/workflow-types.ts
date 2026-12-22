export type HandoverMinutesStatus = "DRAFT" | "PENDING_OWNER" | "CONFIRMED" | "DISPUTED" | "CANCELLED";

export interface HandoverMinutesSummary {
  id: string;
  documentNumber: string;
  status: HandoverMinutesStatus;
  version: number;
  finderConfirmedAt: string | null;
  ownerConfirmedAt: string | null;
  finderCccdMasked: string;
  ownerCccdMasked: string | null;
  lockedAt: string | null;
}

export interface DirectHandoverMinutesDetail {
  id: string;
  appointmentId: string;
  documentNumber: string;
  status: HandoverMinutesStatus;
  version: number;
  itemTitle: string;
  itemQuantity: number;
  accessories: string | null;
  conditionNotes: string;
  handoverContent: string;
  handoverLocation: string;
  handoverAt: string;
  finder: {
    userId: string;
    fullName: string;
    phone: string;
    cccd: string | null;
    cccdMasked: string;
    confirmedAt: string | null;
  };
  owner: {
    userId: string;
    fullName: string | null;
    phone: string | null;
    cccd: string | null;
    cccdMasked: string | null;
    confirmedAt: string | null;
  };
  disputeReason: string | null;
  lockedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HandoverMinutesResponse {
  appointmentId: string;
  appointmentStatus: Appointment["status"];
  proposedAt: string;
  location: string | null;
  participantRole: "FINDER" | "OWNER";
  minutes: DirectHandoverMinutesDetail | null;
  prefill: {
    itemTitle: string;
    handoverLocation: string;
    handoverAt: string;
    finderFullName: string;
    finderPhone: string;
    ownerFullName: string;
    ownerPhone: string;
  };
}

export interface StaffDirectHandoverCounts {
  total: number;
  awaiting: number;
  pendingOwner: number;
  completed: number;
  disputed: number;
}

export interface StaffDirectHandoverListItem {
  appointmentId: string;
  claimId: string;
  postId: string;
  itemTitle: string;
  appointmentStatus: Appointment["status"];
  proposedAt: string;
  location: string | null;
  finderName: string;
  ownerName: string;
  finderResponse: "PENDING" | "CONFIRMED" | "DISPUTED";
  ownerResponse: "PENDING" | "CONFIRMED" | "DISPUTED";
  completedAt: string | null;
  minutes: {
    id: string;
    documentNumber: string;
    status: HandoverMinutesStatus;
    finderCccdMasked: string;
    ownerCccdMasked: string | null;
    finderConfirmedAt: string | null;
    ownerConfirmedAt: string | null;
    disputeReason: string | null;
    lockedAt: string | null;
    updatedAt: string;
  } | null;
}

export interface StaffDirectHandoverListResponse {
  results: StaffDirectHandoverListItem[];
  total: number;
  counts: StaffDirectHandoverCounts;
}

export interface StaffDirectHandoverInspectResponse {
  appointment: Appointment;
  minutes: DirectHandoverMinutesDetail | null;
}

export interface Appointment {
  id:string;claimId:string;postId:string;title:string;proposerId:string;finderId:string;ownerId:string;
  status:"PENDING"|"ACCEPTED"|"REJECTED"|"CANCELLED"|"COMPLETED"|"RESCHEDULED";
  proposedAt:string;handoverPointId:string|null;location:string|null;version:number;
  itemImageUrl?:string|null;
  finderResponse:"PENDING"|"CONFIRMED"|"DISPUTED";ownerResponse:"PENDING"|"CONFIRMED"|"DISPUTED";
  noShowUserId:string|null;custodyAuthorized:boolean;completedAt:string|null;
  handoverMinutes?: HandoverMinutesSummary | null;
  events:Array<{id:string;action:string;actorId:string|null;createdAt:string;note?:string|null}>;
}
export type AppointmentAction="ACCEPT"|"REJECT"|"CANCEL"|"CONFIRM"|"DISPUTE"|"NO_SHOW";
export interface ActivityEvent {id:string;source:string;action:string;targetType:string;targetId:string;actorId:string|null;createdAt:string;fromStatus:string|null;toStatus:string|null}
export interface AuditFilter {query?:string;source?:string;actorId?:string;targetId?:string;from?:string;to?:string;page?:number}
export interface JourneyImage {id:string;kind:"POST"|"CLAIM"|"INTAKE"|"RETURN";url:string;createdAt:string}
export interface JourneyMatchSuggestion {postId:string;title:string;type:"LOST"|"FOUND";status:"OPEN"|"MATCHED";score:number}
export interface JourneyEvent extends ActivityEvent {images?:JourneyImage[];matchingSuggestions?:JourneyMatchSuggestion[];conversationWith?:string|null;appointment?:{proposedAt:string}}
export interface Journey {title:string;status:string;results:JourneyEvent[];total:number;page:number;asOf:string;hasMore:boolean;
  summary?:{custodian:"FINDER"|"STAFF"|"OWNER"|"UNKNOWN";locationClass:"FINDER_HELD"|"WAREHOUSE"|"RETURNED"|"OTHER_DISPOSITION"|"UNKNOWN";receivedAt:string|null;returnedAt:string|null;custodyHours:number|null;feedbackEligible:boolean}}
export const appointmentStatus:Record<Appointment["status"],string>={PENDING:"Chờ phản hồi",ACCEPTED:"Đã chấp nhận",REJECTED:"Đã từ chối",CANCELLED:"Đã hủy",COMPLETED:"Đã trả đồ",RESCHEDULED:"Đã đổi lịch"};
export const responseLabel={PENDING:"Chưa xác nhận",CONFIRMED:"Đã xác nhận",DISPUTED:"Cần đối soát"};
export const minutesStatusLabel: Record<HandoverMinutesStatus, string> = {
  DRAFT: "Bản nháp biên bản",
  PENDING_OWNER: "Chờ người mất ký xác nhận",
  CONFIRMED: "Đã xác nhận 2 phía",
  DISPUTED: "Cần đối soát lại",
  CANCELLED: "Đã hủy"
};
export const sourceLabel:Record<string,string>={POST:"Bài đăng",MATCHING:"Đối chiếu",CLAIM:"Xác minh",CHAT:"Trao đổi",CUSTODY:"Bàn giao cho kho",WAREHOUSE:"Kho tài sản",RETURN:"Trả đồ",FEEDBACK:"Đánh giá",APPOINTMENT:"Lịch hẹn"};
export const stateLabel:Record<string,string>={OPEN:"Đang mở",MATCHED:"Có gợi ý",RESOLVED:"Đã hoàn trả",CLOSED:"Đã đóng",EXPIRED:"Hết hạn",HIDDEN:"Đã ẩn",PENDING:"Đang chờ",ACCEPTED:"Đã chấp nhận",REJECTED:"Đã từ chối",CANCELLED:"Đã hủy",COMPLETED:"Đã trả đồ",CONVERSATION_OPEN:"Đang trao đổi",NEED_MORE_INFO:"Cần thêm thông tin",RECEIVED:"Đã tiếp nhận",STORED:"Đã lưu kho",CLAIMED:"Đang chờ trả",INTAKED:"Đã nhập kho",RETURNED:"Đã trả",DONATED:"Đã quyên tặng",DISPOSED:"Đã xử lý",TRANSFERRED:"Đã chuyển giao"};
export const eventLabel:Record<string,string>={POST_CREATED:"Đăng bài",MATCHING_AVAILABLE:"Có gợi ý đối chiếu",CLAIM_CREATED:"Bắt đầu yêu cầu đối chiếu",CONVERSATION_OPENED:"Mở cuộc trao đổi",PHOTO_SHARED:"Chia sẻ ảnh trong cuộc trao đổi",
  PROPOSED:"Đề xuất lịch hẹn",ACCEPT:"Chấp nhận lịch hẹn",REJECT:"Từ chối lịch hẹn",CANCEL:"Hủy lịch hẹn",FINDER_CONFIRM:"Finder xác nhận đã giao & ký biên bản",OWNER_CONFIRM:"Người mất xác nhận đã nhận & ký biên bản",
  HANDOVER_MINUTES_REVISED:"Chỉnh sửa nội dung biên bản bàn giao",
  FINDER_DISPUTE:"Finder yêu cầu đối soát",OWNER_DISPUTE:"Người mất yêu cầu đối soát",NO_SHOW:"Báo bên còn lại không đến",RETURN_COMPLETED:"Hoàn tất trả đồ",REMINDER_QUEUED:"Đã tạo nhắc lịch",FEEDBACK_RECORDED:"Ghi nhận đánh giá",
  RECEIVED:"Tiếp nhận vào kho",STORED:"Lưu kho",RETURNED:"Trả từ kho",CUSTODY_RETURN_COMPLETED:"Hoàn tất trả từ kho",VERIFICATION_ACCEPTED:"Đồng ý gặp để đối chiếu",STAFF_CLAIM_VERIFIED:"Staff xác minh tại quầy",LEGACY_RETURN_RECORDED:"Hồ sơ cũ ghi nhận trả đồ, chưa đủ bằng chứng xác nhận",
  MESSAGE_SENT:"Gửi tin nhắn",QUESTION_SENT:"Gửi câu hỏi đối chiếu",ANSWER_SUBMITTED:"Gửi câu trả lời đối chiếu",PRIVATE_EVIDENCE_UPLOADED:"Bổ sung bằng chứng xác minh",
  MORE_INFO_REQUESTED:"Yêu cầu bổ sung thông tin",VERIFICATION_DECLINED:"Từ chối yêu cầu đối chiếu",VERIFICATION_DECISION_CORRECTED:"Điều chỉnh quyết định xác minh",FINDER_DECLINED:"Finder từ chối yêu cầu",CLAIM_WITHDRAWN:"Rút yêu cầu đối chiếu",
  CUSTODY_ESCALATED:"Chuyển sang bàn giao cho kho",CREATED:"Tạo yêu cầu bàn giao cho kho",ACCEPTED:"Chấp nhận yêu cầu bàn giao",INTAKED:"Hoàn tất nhập kho",REJECTED:"Từ chối yêu cầu bàn giao",CANCELLED:"Hủy yêu cầu bàn giao",
  CONDITION_UPDATED:"Cập nhật tình trạng vật phẩm trong kho",CLAIMED:"Giữ vật phẩm để trả",DONATED:"Quyên tặng vật phẩm",DISPOSED:"Xử lý vật phẩm",TRANSFERRED:"Chuyển giao vật phẩm",STAFF_CUSTODY_VERIFIED:"Staff xác minh để trả từ kho"};
export function displayTime(value:string){return new Date(value).toLocaleString("vi-VN",{hour:"2-digit",minute:"2-digit",day:"2-digit",month:"2-digit",year:"numeric"});}
