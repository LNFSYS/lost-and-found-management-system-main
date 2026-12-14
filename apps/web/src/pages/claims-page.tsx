import { AlertTriangle, ArrowLeft, ChevronDown, ChevronUp, Clock3, FileCheck2, FileWarning, Image, Info, LockKeyhole, MessageCircle, MoreVertical, Phone, PhoneOff, Plus, RefreshCw, Search, Send, ShieldCheck, Video, VideoOff, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { Socket } from "socket.io-client";
import { ClaimEvidencePanel } from "../components/claim-evidence-panel";
import { ClaimItemPanel } from "../components/claim-item-panel";
import { ClaimVerificationPanel } from "../components/claim-verification-panel";
import { ClaimVerificationQuestionModal } from "../components/claim-verification-question-modal";
import { LostContactPhotoGate } from "../components/lost-contact-photo-gate";
import { ClaimChatImage } from "../components/claim-chat-image";
import { useAuth } from "../context/auth-context";
import { useCall } from "../context/call-context";
import "../components/call-overlay.css";
import {
  api, type ClaimEvidence, type ClaimMessage, type ClaimRecord, type ClaimStatus, type PostSummary, type VerificationTemplatesResponse,
  type ClaimVerificationState
} from "../services/api";

const statusLabels: Record<ClaimStatus, string> = {
  PENDING: "Chờ Finder",
  CONVERSATION_OPEN: "Đang trao đổi riêng",
  NEED_MORE_INFO: "Cần thêm thông tin",
  ACCEPTED: "Đủ điều kiện gặp mặt",
  REJECTED: "Đã từ chối",
  CANCELLED: "Đã đóng"
};

type ConversationFilter = "ALL" | "UNREAD" | "ACTIVE";
type MessageCursor = { before: string; beforeId: string };

function formatTime(value: string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function mergeMessages(current: ClaimMessage[], incoming: ClaimMessage[]) {
  const messages = new Map(current.map((message) => [message.id, message]));
  let changed = false;
  incoming.forEach((message) => {
    if (message.clientMessageId && messages.delete(`optimistic:${message.clientMessageId}`)) changed = true;
    const existing = messages.get(message.id);
    if (!existing || JSON.stringify(existing) !== JSON.stringify(message)) {
      messages.set(message.id, message);
      changed = true;
    }
  });
  if (!changed) return current;
  return [...messages.values()].sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
}

function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth <= 768 || (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 768px)").matches);
}

function claimTitle(claim: ClaimRecord) {
  return claim.item?.title ?? claim.posts.found.title;
}

function counterpartName(claim: ClaimRecord, userId?: string) {
  return claim.finderId === userId ? claim.claimant.fullName : claim.finder.fullName;
}

function conversationStatus(claim: ClaimRecord) {
  if (claim.conversation?.custodyEscalated) return { label: "Custody", tone: "custody" };
  if (claim.status === "ACCEPTED") return { label: "Đã đề xuất gặp mặt", tone: "eligible" };
  if (claim.status === "NEED_MORE_INFO") return { label: "Cần thêm thông tin", tone: "verification" };
  if (claim.status === "REJECTED") return { label: "Đã bị từ chối", tone: "declined" };
  if (claim.status === "CANCELLED") return { label: "Closed", tone: "closed" };
  return { label: "Verification", tone: "verification" };
}

function ClaimList({ claims, selectedId, userId, onSelect }: { claims: ClaimRecord[]; selectedId?: string; userId?: string; onSelect: (id: string) => void }) {
  if (!claims.length) return <div className="claim-list-empty"><MessageCircle /><strong>Không có conversation phù hợp</strong></div>;
  return <div className="claim-list">{claims.map((claim) => {
    const status = conversationStatus(claim);
    return <button type="button" className={`claim-list-item ${selectedId === claim.id ? "active" : ""}`} key={claim.id} onClick={() => onSelect(claim.id)}>
      <span className={`conversation-avatar conversation-avatar--${status.tone}`}>{counterpartName(claim, userId).slice(0, 1).toUpperCase()}</span>
      <span className="conversation-copy">
        <span className="conversation-person"><strong>{counterpartName(claim, userId)}</strong><time>{formatTime(claim.conversation?.lastMessageAt ?? claim.updatedAt)}</time></span>
        <b>{claimTitle(claim)}</b>
        <small>“{claim.conversation?.lastMessage ?? claim.description ?? "Chưa có tin nhắn"}”</small>
        <span className={`conversation-status conversation-status--${status.tone}`}><i />{status.label}</span>
      </span>
      {(claim.conversation?.unreadCount ?? 0) > 0 && <span className="conversation-unread">{claim.conversation!.unreadCount}</span>}
    </button>;
  })}</div>;
}

function MessageBubble({ message, own, user, onReplyQuestion, onOpenAppointment }: { message: ClaimMessage; own: boolean; user?: { id: string }; onReplyQuestion?: (question: string) => void; onOpenAppointment?: () => void }) {
  const isDecisionNotification =
    message.messageType === "SYSTEM" ||
    message.content?.startsWith("⚖️ ") ||
    message.content?.startsWith("📅 ") ||
    message.content?.startsWith("📝 ");
  const isVerificationQuestion = message.content?.startsWith("🔍 Câu hỏi xác minh:") && !message.content?.includes("✏️ Câu trả lời:");
  const isCallMessage = message.content?.startsWith("📞 ") || message.content?.startsWith("📹 ");
  const shouldShowReply = isVerificationQuestion && !own && user && message.sender.id !== user.id;
  const isAppointmentProposalForRecipient = !own && Boolean(message.content?.includes("đã đề xuất lịch hẹn trả đồ"));

  if (isDecisionNotification) {
    return (
      <div className={`claim-message claim-message--system${isAppointmentProposalForRecipient ? " claim-message--system-guide" : ""}`} role="status">
        <p>{message.content}</p>
        {isAppointmentProposalForRecipient && (
          <p className="claim-message__guide">
            Bạn hãy vào mục <strong>Lịch hẹn</strong> để xác minh và phản hồi lịch hẹn.
            {onOpenAppointment && (
              <>
                {" "}
                <button type="button" className="claim-message__action-link" onClick={onOpenAppointment}>
                  Mở Lịch hẹn
                </button>
              </>
            )}
          </p>
        )}
        <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
      </div>
    );
  }
  
  if (isCallMessage) {
    const isVideo = message.content?.startsWith("📹");
    const isMissedOrDeclined = message.content?.includes("nhỡ") || message.content?.includes("từ chối") || message.content?.includes("đã hủy");
    return (
      <div className={`claim-message claim-message--call ${own ? "own" : ""} ${isMissedOrDeclined ? "call-missed" : "call-success"}`} role="status">
        <div className="claim-call-bubble">
          <div className="claim-call-icon-wrap">
            {isVideo ? (
              isMissedOrDeclined ? <VideoOff size={16} /> : <Video size={16} />
            ) : (
              isMissedOrDeclined ? <PhoneOff size={16} /> : <Phone size={16} />
            )}
          </div>
          <div className="claim-call-info">
            <span className="claim-call-title">{message.content}</span>
            <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
          </div>
        </div>
      </div>
    );
  }

  return <div className={`claim-message ${own ? "own" : ""}`}>
    {!own && <small>{message.sender.fullName}</small>}
    {message.messageType === "IMAGE" && message.previewUrl && <img className="claim-message-image-preview" src={message.previewUrl} alt="Ảnh đang gửi" />}
    {message.messageType === "IMAGE" && !message.previewUrl && message.mediaUrl && <ClaimChatImage url={message.mediaUrl} />}
    <p>{message.content}</p>
    <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
    {message.pending && <span className="claim-message-pending" role="status">Đang gửi…</span>}
    {shouldShowReply && onReplyQuestion && <button type="button" className="claim-reply-question" onClick={() => onReplyQuestion(message.content ?? "")}><MessageCircle /> Trả lời câu hỏi</button>}
    {!own && <Link className="claim-report-link" to={`/reports?targetType=MESSAGE&targetId=${message.id}`} title="Báo cáo tin nhắn"><FileWarning /> Báo cáo</Link>}
  </div>;
}

function DirectMessageDraft({ postId, sourceFoundPostId, viewer, onClaimCreated }: { postId: string; sourceFoundPostId?: string; viewer?: { id: string; fullName: string }; onClaimCreated: (claim: ClaimRecord, message: ClaimMessage) => void }) {
  const navigate = useNavigate();
  const [post, setPost] = useState<PostSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [optimisticMessage, setOptimisticMessage] = useState<ClaimMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [contactCheckId, setContactCheckId] = useState<string | null>(null);
  const [contactQuestions, setContactQuestions] = useState<string[]>([]);
  const [error, setError] = useState("");
  const pendingMessage = useRef<{ content: string; clientMessageId: string } | null>(null);
  const draftGeneration = useRef(0);
  const draftClaim = useMemo<ClaimRecord | null>(() => {
    if (!post) return null;
    const currentUser = viewer ?? { id: "draft-user", fullName: "Bạn" };
    const isFinder = post.type === "LOST";
    const claimant = isFinder ? post.owner : currentUser;
    const finder = isFinder ? currentUser : post.owner;
    const media = post.media.find((item) => item.mediaKind === "ITEM");
    const locationLabel = [post.location.building?.name, post.location.roomText, post.location.area?.name, post.location.customLocation]
      .filter(Boolean).join(" · ") || post.handoverPoint?.name || null;
    return {
      id: `draft:${post.id}`,
      lostPostId: null,
      foundPostId: post.id,
      claimantId: claimant.id,
      finderId: finder.id,
      status: "CONVERSATION_OPEN",
      finderDecision: "ACCEPTED",
      conversationDecision: "OPEN_CONVERSATION",
      appointmentEligible: false,
      description: null,
      approximateLostAt: null,
      approximateLocation: null,
      rejectionReason: null,
      moreInfoRequest: null,
      acceptedAt: null,
      rejectedAt: null,
      cancelledAt: null,
      createdAt: post.createdAt,
      updatedAt: post.createdAt,
      claimant,
      finder,
      posts: { lost: null, found: { id: post.id, title: post.title } },
      roomId: null,
      canSend: true,
      item: {
        postId: post.id,
        title: post.title,
        categoryName: post.category?.name ?? null,
        locationLabel,
        imageUrl: media?.url ?? null
      }
    };
  }, [post, viewer]);

  useEffect(() => {
    let active = true;
    draftGeneration.current += 1;
    setLoading(true);
    setError("");
    setContactCheckId(null);
    setContactQuestions([]);
    setOptimisticMessage(null);
    pendingMessage.current = null;
    void (async () => {
      try {
        const existing = sourceFoundPostId ? null : await api.findConversationByPost(postId).catch(() => null);
        if (!active) return;
        if (existing) {
          navigate(`/claims/${existing.id}`, { replace: true });
          return;
        }
        const value = await api.getPost(postId);
        if (active) setPost(value);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Không thể tải bài đăng");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; draftGeneration.current += 1; };
  }, [navigate, postId, sourceFoundPostId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || !post) return;
    if (post.type === "LOST" && !contactCheckId) { setError("Cần kiểm tra ảnh từ 50% trước khi gửi tin nhắn."); return; }
    setSending(true);
    setError("");
    const retry = pendingMessage.current?.content === content
      ? pendingMessage.current
      : { content, clientMessageId: crypto.randomUUID() };
    pendingMessage.current = retry;
    const generation = draftGeneration.current;
    setOptimisticMessage({
      id: `optimistic:${retry.clientMessageId}`,
      roomId: `draft:${post.id}`,
      sender: { id: viewer?.id ?? "draft-user", fullName: viewer?.fullName ?? "Bạn" },
      clientMessageId: retry.clientMessageId,
      content,
      messageType: "TEXT",
      isRead: false,
      readAt: null,
      createdAt: new Date().toISOString(),
      pending: true
    });
    setDraft("");
    try {
      const result = await api.createDirectMessage(post.id, content, retry.clientMessageId, sourceFoundPostId, contactCheckId ?? undefined);
      if (generation !== draftGeneration.current) return;
      pendingMessage.current = null;
      onClaimCreated(result.claim, result.message);
      navigate(`/claims/${result.claim.id}`, { replace: true, state: {
        claimId: result.claim.id,
        contactQuestions: post.type === "LOST" ? contactQuestions : [],
        initialClaim: result.claim,
        initialMessage: result.message
      } });
    } catch (reason) {
      if (generation === draftGeneration.current) {
        setOptimisticMessage(null);
        setDraft(current => current || content);
      }
      if (generation === draftGeneration.current) setError(reason instanceof Error ? reason.message : "Không thể gửi tin nhắn");
    } finally {
      if (generation === draftGeneration.current) setSending(false);
    }
  }

  function openContact(checkId: string | null, questions?: string[]) {
    setContactCheckId(checkId);
    setContactQuestions(checkId ? questions ?? [] : []);
    setError("");
  }

  if (loading) return <section className="claim-workspace-state"><RefreshCw className="is-spinning" /><h2>Đang mở khung soạn tin nhắn...</h2></section>;
  if (!post) return <section className="claim-workspace-state"><AlertTriangle /><h2>Không mở được khung tin nhắn</h2><p>{error || "Bài đăng không tồn tại hoặc bạn không có quyền xem."}</p></section>;
  if (post.canEdit || !["OPEN", "MATCHED"].includes(post.status)) return <section className="claim-workspace-state"><AlertTriangle /><h2>Không thể nhắn tin cho bài đăng này</h2></section>;

  if (!draftClaim) return null;

  return <>
    <section className="claim-chat">
      <header className="claim-chat-header">
        <div className="claim-chat-topbar">
          <button
            type="button"
            className="claim-back-button"
            title="Quay lại danh sách cuộc trò chuyện"
            aria-label="Quay lại danh sách cuộc trò chuyện"
            onClick={() => navigate("/claims")}
          >
            <ArrowLeft size={16} />
            <span>Quay lại</span>
          </button>
          <div className="claim-chat-identity">
            <div className="claim-chat-info">
              <div className="claim-chat-name-row">
                <strong className="claim-chat-name">{counterpartName(draftClaim, viewer?.id)}</strong>
                <span className="claim-chat-status is-active"><i /> Đang hoạt động</span>
              </div>
              <div className="claim-chat-item-tag"><small>{claimTitle(draftClaim)}</small></div>
            </div>
          </div>
        </div>
      </header>
      <div className="claim-chat-scroll">
        {post.type === "LOST" && <LostContactPhotoGate key={post.id} postId={post.id} disabled={sending} onReady={(id, questions) => void openContact(id, questions)} />}
        {error && <p className="field-error contact-draft-error" role="alert">{error}</p>}
        {post.type === "LOST" ? <div className="claim-private-banner"><MessageCircle /><div><strong>{sending ? "Đang gửi tin nhắn đầu tiên..." : "Cuộc trò chuyện chưa được lưu"}</strong><span>{contactCheckId ? "Ảnh đã đạt yêu cầu. Cuộc trò chuyện chỉ được tạo khi tin nhắn đầu tiên gửi thành công." : "Đối chiếu ảnh để bật gửi tin nhắn. Cuộc trò chuyện chỉ được tạo khi tin nhắn đầu tiên gửi thành công."}</span></div></div>
          : <div className="claim-private-banner"><MessageCircle /><div><strong>Cuộc trò chuyện chưa được lưu</strong><span>Chỉ khi bạn gửi tin nhắn đầu tiên, cuộc trò chuyện mới xuất hiện trong danh sách.</span></div></div>}
        <div className="claim-messages">{optimisticMessage ? <MessageBubble message={optimisticMessage} own user={viewer} /> : <div className="claim-messages__empty"><MessageCircle /><span>Chưa có tin nhắn.</span></div>}</div>
      </div>
      <form className="claim-message-form claim-message-form--draft" onSubmit={submit}>
        <div className="input-row">
          <textarea aria-label="Tin nhắn riêng" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); if (!sending && draft.trim() && !(post.type === "LOST" && !contactCheckId)) { void submit(event); } } }} maxLength={5000} placeholder="Nhập tin nhắn hoặc câu hỏi..." />
          <div className="message-actions"><button type="submit" disabled={sending || !draft.trim() || (post.type === "LOST" && !contactCheckId)} title="Gửi tin nhắn"><Send /></button></div>
        </div>
      </form>
    </section>
    <aside className="claim-inspector claim-draft-inspector">
      <ClaimItemPanel claim={draftClaim} />
      {post.type === "FOUND" && <section><p className="eyebrow">LƯU Ý</p><span>Rời khỏi trang này khi chưa gửi tin nhắn sẽ không tạo cuộc trò chuyện.</span></section>}
    </aside>
  </>;
}

export function ClaimsPage() {
  const location = useLocation();
  const { claimId } = useParams();
  const [searchParams] = useSearchParams();
  const composePostId = searchParams.get("composePostId") ?? undefined;
  const navigate = useNavigate();
  const { user } = useAuth();
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [claimPage, setClaimPage] = useState(1);
  const [claimHasMore, setClaimHasMore] = useState(false);
  const [loadingMoreClaims, setLoadingMoreClaims] = useState(false);
  const [claim, setClaim] = useState<ClaimRecord | null>(null);
  const [messages, setMessages] = useState<ClaimMessage[]>([]);
  const [messageCursor, setMessageCursor] = useState<MessageCursor | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [evidence, setEvidence] = useState<ClaimEvidence[]>([]);
  const [verification, setVerification] = useState<ClaimVerificationState | null>(null);
  const [verificationLoading, setVerificationLoading] = useState(false);
  const [verificationError, setVerificationError] = useState("");
  const [verificationTemplates, setVerificationTemplates] = useState<VerificationTemplatesResponse | null>(null);
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [openAppointmentsSignal, setOpenAppointmentsSignal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [roomLoading, setRoomLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [messageDraft, setMessageDraft] = useState("");
  const [replyingToQuestion, setReplyingToQuestion] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [openingConversation, setOpeningConversation] = useState(false);
  const [openingReason, setOpeningReason] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ConversationFilter>("ALL");
  const [attachmentMenu, setAttachmentMenu] = useState(false);
  const attachmentMenuRef = useRef<HTMLDivElement>(null);

  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  useEffect(() => {
    if (!attachmentMenu && !headerMenuOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAttachmentMenu(false);
        setHeaderMenuOpen(false);
      }
    }
    function handleClickOutside(event: MouseEvent) {
      if (attachmentMenuRef.current && !attachmentMenuRef.current.contains(event.target as Node)) {
        setAttachmentMenu(false);
      }
      if (headerMenuRef.current && !headerMenuRef.current.contains(event.target as Node)) {
        setHeaderMenuOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [attachmentMenu, headerMenuOpen]);
  const [chatFile, setChatFile] = useState<File | null>(null);
  const [chatPreview, setChatPreview] = useState("");
  const [checkedQuestions, setCheckedQuestions] = useState<{ claimId: string; questions: string[] } | null>(null);
  const [questionsExpanded, setQuestionsExpanded] = useState(true);
  const questionToggle = useRef<HTMLButtonElement>(null);
  const [evidenceUploadRequest, setEvidenceUploadRequest] = useState(0);
  const [contextCollapsed, setContextCollapsed] = useState(false);
  const inspectorVerificationRef = useRef<HTMLElement>(null);
  const call = useCall();
  const calleeId = claim ? (claim.claimantId === user?.id ? claim.finderId : claim.claimantId) : null;
  const chatFileInput = useRef<HTMLInputElement>(null);
  const pendingImage = useRef<{ file: File; content: string; key: string } | null>(null);
  const pendingQuestion = useRef<{ question: string; key: string } | null>(null);
  const sendInFlight = useRef(false);
  const roomRequest = useRef<{ generation: number; controller: AbortController | null }>({ generation: 0, controller: null });
  const claimListRequest = useRef(0);
  const verificationRequest = useRef<{ controller: AbortController | null; blocked: boolean }>({ controller: null, blocked: false });
  const selectedClaimId = useRef<string | undefined>(claimId);
  const messageCursorRef = useRef<MessageCursor | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pendingMessage = useRef<{ content: string; clientMessageId: string } | null>(null);
  const pendingOpenDecision = useRef<{ decision: "ACCEPT" | "DECLINE" | "REQUEST_MORE_INFO"; key: string } | null>(null);
  const roomSyncInFlight = useRef(false);
  const syncAgain = useRef(false);

  function keepNewConversationVisible(newClaim: ClaimRecord, firstMessage: ClaimMessage) {
    const visibleClaim: ClaimRecord = {
      ...newClaim,
      conversation: {
        lastMessage: firstMessage.content,
        lastMessageAt: firstMessage.createdAt,
        unreadCount: 0,
        custodyEscalated: newClaim.conversation?.custodyEscalated ?? false
      }
    };
    setClaims(current => [visibleClaim, ...current.filter(item => item.id !== visibleClaim.id)]);
  }

  function isCurrentRoom(id: string, generation: number) {
    return selectedClaimId.current === id && roomRequest.current.generation === generation;
  }

  const visibleClaims = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("vi");
    return claims.filter((item) => {
      if (filter === "UNREAD" && !(item.conversation?.unreadCount)) return false;
      if (filter === "ACTIVE" && !["PENDING", "CONVERSATION_OPEN", "NEED_MORE_INFO"].includes(item.status)) return false;
      if (!query) return true;
      return [counterpartName(item, user?.id), claimTitle(item), item.conversation?.lastMessage ?? ""].some((value) => value.toLocaleLowerCase("vi").includes(query));
    }).sort((left, right) => 
      (right.conversation?.lastMessageAt ?? "").localeCompare(left.conversation?.lastMessageAt ?? "") || 
      right.id.localeCompare(left.id)
    );
  }, [claims, filter, search, user?.id]);

  useEffect(() => {
    let active = true;
    const requestId = ++claimListRequest.current;
    setLoading(true);
    setError("");
    api.listClaims({ page: 1, pageSize: 50 }).then((result) => {
      if (!active || requestId !== claimListRequest.current) return;
      const sortedClaims = result.items.sort((left, right) => 
        (right.conversation?.lastMessageAt ?? "").localeCompare(left.conversation?.lastMessageAt ?? "") || 
        right.id.localeCompare(left.id)
      );
      setClaims(sortedClaims);
      setClaimPage(result.page);
      setClaimHasMore(result.hasMore);
      if (!isMobileViewport() && !claimId && !composePostId && sortedClaims[0]) navigate(`/claims/${sortedClaims[0].id}`, { replace: true });
    }).catch((failure: Error) => { if (active && requestId === claimListRequest.current) setError(failure.message); }).finally(() => {
      if (active && requestId === claimListRequest.current) setLoading(false);
    });
    return () => { active = false; };
  }, [claimId, composePostId, navigate]);

  async function loadMoreClaims() {
    if (loadingMoreClaims || !claimHasMore) return;
    setLoadingMoreClaims(true);
    try {
      const result = await api.listClaims({ page: claimPage + 1, pageSize: 50 });
      setClaims((current) => {
        const byId = new Map(current.map((item) => [item.id, item]));
        result.items.forEach((item) => byId.set(item.id, item));
        return [...byId.values()].sort((left, right) => 
          (right.conversation?.lastMessageAt ?? "").localeCompare(left.conversation?.lastMessageAt ?? "") || 
          right.id.localeCompare(left.id)
        );
      });
      setClaimPage(result.page);
      setClaimHasMore(result.hasMore);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Không thể tải thêm conversation");
    } finally {
      setLoadingMoreClaims(false);
    }
  }

  function updateMessageCursor(cursor: MessageCursor | null) {
    messageCursorRef.current = cursor;
    setMessageCursor(cursor);
  }

  async function loadVerification(id: string, retry = false) {
    if (selectedClaimId.current !== id || verificationRequest.current.controller || (verificationRequest.current.blocked && !retry)) return;
    const controller = new AbortController();
    const generation = roomRequest.current.generation;
    verificationRequest.current.controller = controller;
    const isCurrent = () => selectedClaimId.current === id && roomRequest.current.generation === generation
      && verificationRequest.current.controller === controller;
    setVerificationLoading(true);
    if (retry) {
      verificationRequest.current.blocked = false;
    }
    try {
      const result = await api.getClaimVerification(id, controller.signal);
      if (!isCurrent()) return;
      setVerification(result);
      setVerificationError("");
      const templates = result.participantRole === "FINDER"
        ? await api.getClaimVerificationTemplates(id, controller.signal).catch(() => null)
        : null;
      if (isCurrent()) setVerificationTemplates(templates);
    } catch (failure) {
      if (!isCurrent() || (failure instanceof Error && failure.name === "AbortError")) return;
      verificationRequest.current.blocked = true;
      setVerificationTemplates(null);
      setVerificationError(failure instanceof Error ? failure.message : "Không thể tải trạng thái xác minh");
    } finally {
      if (isCurrent()) {
        verificationRequest.current.controller = null;
        setVerificationLoading(false);
      }
    }
  }

  async function loadClaimRoom(id: string, silent = false) {
    if (selectedClaimId.current !== id) return;
    roomRequest.current.controller?.abort();
    const controller = new AbortController();
    const generation = roomRequest.current.generation;
    roomRequest.current.controller = controller;
    const isCurrent = () => roomRequest.current.generation === generation && selectedClaimId.current === id;
    if (!silent) setRoomLoading(true);
    setError("");
    try {
      const current = await api.getClaim(id, controller.signal);
      if (!isCurrent()) return;
      setClaim(existing => silent && existing && JSON.stringify(existing) === JSON.stringify(current) ? existing : current);
      if (!current.canSend) {
        setMessages([]);
        setEvidence([]);
        setVerificationTemplates(null);
        updateMessageCursor(null);
        return;
      }
      const [messageResult, evidenceResult] = await Promise.all([
        api.listClaimMessages(id, undefined, controller.signal),
        api.listClaimEvidence(id, controller.signal)
      ]);
      if (!isCurrent()) return;
      setMessages((existing) => silent ? mergeMessages(existing, messageResult.items) : messageResult.items);
      if (!silent || !messageCursorRef.current) updateMessageCursor(messageResult.nextCursor);
      setEvidence(existing => silent && JSON.stringify(existing) === JSON.stringify(evidenceResult.items) ? existing : evidenceResult.items);
      setClaims((items) => {
        const existing = items.find(item => item.id === id);
        if (!existing) {
          const latest = mergeMessages([], messageResult.items).at(-1);
          return [{ ...current, conversation: { lastMessage: latest?.content ?? "", lastMessageAt: latest?.createdAt ?? current.updatedAt, unreadCount: 0 } }, ...items];
        }
        if (!existing.conversation || existing.conversation.unreadCount !== 0) {
          return items.map(item => item.id === id && item.conversation ? { ...item, conversation: { ...item.conversation, unreadCount: 0 } } : item);
        }
        return items;
      });

      // Verification failures must not hide the chat or erase a sent message.
      if (!silent) void loadVerification(id);
    } catch (failure) {
      if (!isCurrent() || (failure instanceof Error && failure.name === "AbortError")) return;
      // The first-message response already seeded the room; keep it visible if this background refresh fails.
      if (silent) return;
      setClaim(null);
      setMessages([]);
      setEvidence([]);
      setVerification(null);
      verificationRequest.current.controller?.abort();
      verificationRequest.current.controller = null;
      setVerificationLoading(false);
      setVerificationTemplates(null);
      updateMessageCursor(null);
      setError(failure instanceof Error ? failure.message : "Không thể mở conversation");
    } finally {
      if (isCurrent() && !silent) setRoomLoading(false);
      if (isCurrent() && roomRequest.current.controller === controller) roomRequest.current.controller = null;
      if (isCurrent() && syncAgain.current && !roomSyncInFlight.current) {
        syncAgain.current = false;
        void synchronizeClaimRoom(id);
      }
    }
  }

  async function synchronizeClaimRoom(id: string) {
    if (roomRequest.current.controller) {
      syncAgain.current = true;
      return;
    }
    if (roomSyncInFlight.current) {
      syncAgain.current = true;
      return;
    }
    roomSyncInFlight.current = true;
    try {
      do {
        syncAgain.current = false;
        await loadClaimRoom(id, true);
      } while (syncAgain.current && selectedClaimId.current === id);
    } finally {
      roomSyncInFlight.current = false;
    }
  }

  useEffect(() => {
    let active = true;
    const reloadAfterReconnect = () => {
      if (!navigator.onLine) return;
      const requestId = ++claimListRequest.current;
      setLoading(true);
      setError("");
      void api.listClaims({ page: 1, pageSize: 50 }).then((result) => {
        if (!active || requestId !== claimListRequest.current) return;
        const sortedClaims = result.items.sort((left, right) =>
          (right.conversation?.lastMessageAt ?? "").localeCompare(left.conversation?.lastMessageAt ?? "") ||
          right.id.localeCompare(left.id)
        );
        setClaims(sortedClaims);
        setClaimPage(result.page);
        setClaimHasMore(result.hasMore);
        if (!isMobileViewport() && !claimId && !composePostId && sortedClaims[0]) navigate(`/claims/${sortedClaims[0].id}`, { replace: true });
      }).catch((failure: Error) => {
        if (active && requestId === claimListRequest.current) setError(failure.message);
      }).finally(() => {
        if (active && requestId === claimListRequest.current) setLoading(false);
      });

      if (claimId) void loadClaimRoom(claimId);
    };
    window.addEventListener("online", reloadAfterReconnect);
    return () => {
      active = false;
      window.removeEventListener("online", reloadAfterReconnect);
    };
  }, [claimId, composePostId, navigate]);

  useEffect(() => {
    setContextCollapsed(false);
    const hasClaimHandoff = Boolean(claimId && location.state?.claimId === claimId);
    const handoffClaim = hasClaimHandoff && location.state?.initialClaim?.id === claimId
      ? location.state.initialClaim as ClaimRecord : null;
    const handoffMessage = handoffClaim && location.state?.initialMessage?.id
      ? location.state.initialMessage as ClaimMessage : null;
    selectedClaimId.current = claimId;
    roomRequest.current.generation += 1;
    roomRequest.current.controller?.abort();
    roomRequest.current.controller = null;
    verificationRequest.current.controller?.abort();
    verificationRequest.current = { controller: null, blocked: false };
    setRoomLoading(false);
    setClaim(handoffClaim);
    setMessages(handoffMessage ? [handoffMessage] : []);
    setEvidence([]);
    setVerification(null);
    setVerificationLoading(false);
    setVerificationError("");
    setVerificationTemplates(null);
    updateMessageCursor(null);
    setMessageDraft(claimId && location.state?.claimId === claimId ? location.state?.initialDraft ?? "" : "");
    setChatFile(null); setEvidenceUploadRequest(0);
    setCheckedQuestions(null);
    setQuestionsExpanded(true);
    pendingImage.current = null; pendingQuestion.current = null; sendInFlight.current = false;
    setReplyingToQuestion(null);
    setShowVerificationModal(false);
    setOpenAppointmentsSignal(0);
    setSending(false);
    setOpeningConversation(false);
    setOpeningReason("");
    setLoadingOlder(false);
    setAttachmentMenu(false);
    pendingMessage.current = null;
    pendingOpenDecision.current = null;
    roomSyncInFlight.current = false;
    syncAgain.current = false;
    if (claimId) {
      const hasHandoff = Boolean(handoffClaim && handoffMessage);
      void loadClaimRoom(claimId, hasHandoff);
      if (hasHandoff && handoffClaim?.canSend) void loadVerification(claimId);
    }
    return () => {
      roomRequest.current.generation += 1;
      selectedClaimId.current = undefined;
      roomRequest.current.controller?.abort();
      verificationRequest.current.controller?.abort();
    };
  }, [claimId, location.state, user?.id]);

  useLayoutEffect(() => {
    const hasClaimHandoff = Boolean(claimId && location.state?.claimId === claimId);
    const initialClaim = hasClaimHandoff && location.state?.initialClaim?.id === claimId
      ? location.state.initialClaim as ClaimRecord : null;
    const initialMessage = initialClaim && location.state?.initialMessage?.id
      ? location.state.initialMessage as ClaimMessage : null;
    if (!claimId || !initialClaim || !initialMessage) return;
    setClaim(initialClaim);
    setMessages([initialMessage]);
    setRoomLoading(false);
  }, [claimId, location.state]);

  useEffect(() => {
    let active = true;
    const unsubscribe = api.subscribeRealtime({
      onNotification: (event) => {
        if (!active) return;
        if (event.workflow === "CHAT" || event.workflow === "CLAIM") {
          const targetClaimId = event.notification.entityType === "CLAIM" ? event.notification.entityId : null;
          const targetRoomId = event.roomId;

          // 1. Instantly bump conversation item in state (0ms UI latency)
          setClaims((current) => {
            const index = current.findIndex(
              (item) => (targetClaimId && item.id === targetClaimId) || (targetRoomId && item.room?.id === targetRoomId)
            );
            if (index === -1) return current;
            const targetItem = current[index];
            const isCurrentlyOpen = selectedClaimId.current === targetItem.id;
            const updatedItem: ClaimRecord = {
              ...targetItem,
              conversation: {
                lastMessage: targetItem.conversation?.lastMessage ?? "Tin nhắn mới",
                lastMessageAt: event.notification.createdAt || new Date().toISOString(),
                unreadCount: isCurrentlyOpen ? 0 : (targetItem.conversation?.unreadCount ?? 0) + 1,
                custodyEscalated: targetItem.conversation?.custodyEscalated ?? false,
              }
            };
            return [updatedItem, ...current.filter((_, idx) => idx !== index)];
          });

          // 2. Refresh list from server to get accurate lastMessage preview, unreadCount, and handle new conversations
          void api.listClaims({ page: 1, pageSize: 50 }).then((result) => {
            if (!active) return;
            setClaims((current) => {
              const byId = new Map(current.map((item) => [item.id, item]));
              result.items.forEach((item) => {
                const isCurrentlyOpen = selectedClaimId.current === item.id;
                const unreadCount = isCurrentlyOpen ? 0 : item.conversation?.unreadCount ?? 0;
                byId.set(item.id, {
                  ...item,
                  conversation: item.conversation ? { ...item.conversation, unreadCount } : undefined
                });
              });
              return [...byId.values()].sort((left, right) =>
                (right.conversation?.lastMessageAt ?? "").localeCompare(left.conversation?.lastMessageAt ?? "") ||
                right.id.localeCompare(left.id)
              );
            });
          }).catch(() => undefined);

          // 3. If it's the currently open claim and a CLAIM update, update detail
          if (targetClaimId && selectedClaimId.current === targetClaimId && event.workflow === "CLAIM") {
            void api.getClaim(targetClaimId).then(updated => {
              if (active && selectedClaimId.current === targetClaimId) applyClaimUpdate(updated);
            }).catch(() => undefined);
          }
        } else if (event.workflow === "APPOINTMENT" || event.workflow === "RETURN") {
          const openClaimId = selectedClaimId.current;
          window.dispatchEvent(new CustomEvent("lnfs:appointment-sync", {
            detail: {
              claimId: openClaimId,
              appointmentId: event.notification.entityType === "APPOINTMENT" ? event.notification.entityId : undefined
            }
          }));
          if (openClaimId) {
            void loadVerification(openClaimId);
            void api.getClaim(openClaimId).then(updated => {
              if (active && selectedClaimId.current === openClaimId) applyClaimUpdate(updated);
            }).catch(() => undefined);
          }
        }
      }
    });
    return () => { active = false; unsubscribe(); };
  }, [user?.id]);

  useEffect(() => {
    const roomId = claim?.room?.id;
    if (!claimId || !claim?.canSend || !roomId) return;
    let active = true;
    const generation = roomRequest.current.generation;
    const unsubscribe = api.subscribeClaimChatSocket({
      onConnected: () => { if (active) void synchronizeClaimRoom(claimId); },
      roomId,
      onReconnected: () => { if (active) void synchronizeClaimRoom(claimId); },
      onMessage: (message) => {
        if (!active || !isCurrentRoom(claimId, generation) || message.roomId !== roomId) return;
        setMessages(current => mergeMessages(current, [message]));
        setClaims(current => {
          const index = current.findIndex(item => item.id === claimId);
          if (index === -1) return current;
          const target = current[index];
          const updated: ClaimRecord = {
            ...target,
            conversation: {
              lastMessage: message.content ?? (message.messageType === "IMAGE" ? "Ảnh" : ""),
              lastMessageAt: message.createdAt,
              unreadCount: 0,
              custodyEscalated: target.conversation?.custodyEscalated
            }
          };
          return [updated, ...current.filter((_, idx) => idx !== index)];
        });
        if (message.messageType === "IMAGE") {
          void api.listClaimEvidence(claimId).then(result => {
            if (active && isCurrentRoom(claimId, generation)) setEvidence(result.items);
          }).catch(() => undefined);
        }
        if (
          message.messageType === "SYSTEM" ||
          message.content?.startsWith("📅 ") ||
          message.content?.startsWith("📝 ") ||
          message.content?.startsWith("⚖️ ")
        ) {
          void loadVerification(claimId);
          window.dispatchEvent(new CustomEvent("lnfs:appointment-sync", { detail: { claimId } }));
        }
      }
    });
    return () => { active = false; unsubscribe(); };
  }, [claimId, claim?.canSend, claim?.room?.id, user?.id]);

  // Stop automatic retries after a failure; the panel offers an explicit retry.
  useEffect(() => {
    if (!claimId || !claim?.canSend || verificationError) return;
    const timer = window.setInterval(() => {
      void loadVerification(claimId);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [claimId, claim?.canSend, verificationError]);

  useEffect(() => {
    const messagePane = messagesEndRef.current?.closest(".claim-chat-scroll");
    messagePane?.scrollTo({ top: messagePane.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function loadOlderMessages() {
    if (!claimId || !messageCursorRef.current || loadingOlder) return;
    const cursor = messageCursorRef.current;
    const generation = roomRequest.current.generation;
    setLoadingOlder(true);
    try {
      const result = await api.listClaimMessages(claimId, cursor);
      if (selectedClaimId.current !== claimId || roomRequest.current.generation !== generation) return;
      setMessages((current) => mergeMessages(current, result.items));
      updateMessageCursor(result.nextCursor);
    } catch (failure) {
      if (failure instanceof Error && failure.name === "AbortError") return;
      if (isCurrentRoom(claimId, generation)) setError(failure instanceof Error ? failure.message : "Không thể tải tin nhắn cũ");
    } finally {
      if (isCurrentRoom(claimId, generation)) setLoadingOlder(false);
    }
  }

  function handleReplyQuestion(messageContent: string) {
    // Extract the question from the message content
    const questionText = messageContent.replace("🔍 Câu hỏi xác minh:\n", "").trim();
    setReplyingToQuestion(questionText);
    // Focus on the textarea
    const textarea = document.querySelector('textarea[aria-label="Tin nhắn riêng"]') as HTMLTextAreaElement;
    if (textarea) {
      textarea.focus();
    }
  }

  function cancelReplyQuestion() {
    setReplyingToQuestion(null);
  }

  useEffect(() => {
    if (!chatFile) { setChatPreview(""); return; }
    const url = URL.createObjectURL(chatFile); setChatPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [chatFile]);

  async function sendSuggestedQuestion(question: string) {
    if (!claimId || !claim?.canSend || claim.finderId !== user?.id || sendInFlight.current) return;
    const generation = roomRequest.current.generation;
    const retry = pendingQuestion.current?.question === question ? pendingQuestion.current : { question, key: crypto.randomUUID() };
    pendingQuestion.current = retry; sendInFlight.current = true; setSending(true); setError("");
    setQuestionsExpanded(false);
    questionToggle.current?.focus();
    const optimisticId = `optimistic:${retry.key}`;
    setMessages(current => mergeMessages(current, [{
      id: optimisticId,
      roomId: claim?.room?.id ?? claimId,
      sender: { id: user?.id ?? "", fullName: user?.fullName ?? "Bạn" },
      clientMessageId: retry.key,
      content: question,
      messageType: "TEXT",
      isRead: false,
      readAt: null,
      createdAt: new Date().toISOString(),
      pending: true
    }]));
    try {
      const sent = await api.sendClaimMessage(claimId, question, retry.key);
      if (!isCurrentRoom(claimId, generation)) return;
      setMessages(current => mergeMessages(current, [sent])); pendingQuestion.current = null;
    } catch (reason) {
      if (isCurrentRoom(claimId, generation)) {
        setMessages(current => current.filter(message => message.id !== optimisticId));
        setError(reason instanceof Error ? reason.message : "Không thể gửi câu hỏi");
        setQuestionsExpanded(true);
      }
    } finally {
      if (isCurrentRoom(claimId, generation)) { sendInFlight.current = false; setSending(false); }
    }
  }

  async function submitMessage(event: FormEvent) {
    event.preventDefault();
    const content = messageDraft.trim();
    if ((!content && !chatFile) || !claimId || sendInFlight.current) return;
    const generation = roomRequest.current.generation;
    setSending(true);
    sendInFlight.current = true;
    setError("");
    
    // Format message if replying to a question
    let finalContent = content;
    if (replyingToQuestion) {
      finalContent = `🔍 Câu hỏi xác minh:\n${replyingToQuestion}\n\n✏️ Câu trả lời: ${content}`;
    }
    
    const retry = pendingMessage.current?.content === finalContent ? pendingMessage.current : { content: finalContent, clientMessageId: crypto.randomUUID() };
    pendingMessage.current = retry;
    let optimisticId = "";
    try {
      const imageRetry = chatFile ? pendingImage.current?.file === chatFile && pendingImage.current.content === content
        ? pendingImage.current : { file: chatFile, content, key: crypto.randomUUID() } : null;
      if (imageRetry) pendingImage.current = imageRetry;
      const clientMessageId = imageRetry?.key ?? retry.clientMessageId;
      optimisticId = `optimistic:${clientMessageId}`;
      setMessages(current => mergeMessages(current, [{
        id: optimisticId,
        roomId: claim?.room?.id ?? claimId,
        sender: { id: user?.id ?? "", fullName: user?.fullName ?? "Bạn" },
        clientMessageId,
        content: imageRetry ? imageRetry.content : finalContent,
        messageType: imageRetry ? "IMAGE" : "TEXT",
        previewUrl: imageRetry ? chatPreview : undefined,
        isRead: false,
        readAt: null,
        createdAt: new Date().toISOString(),
        pending: true
      }]));
      setMessageDraft(current => current === content || current.trim() === content ? "" : current);
      setReplyingToQuestion(current => current === replyingToQuestion ? null : current);
      const sent = imageRetry ? await api.sendClaimImage(claimId, imageRetry.file, imageRetry.content, imageRetry.key)
        : await api.sendClaimMessage(claimId, finalContent, retry.clientMessageId);
      setClaims((items) => {
        const index = items.findIndex(item => item.id === claimId);
        if (index === -1) return items;
        const target = items[index];
        const updated: ClaimRecord = {
          ...target,
          conversation: {
            lastMessage: sent.content ?? (sent.messageType === "IMAGE" ? "Ảnh" : ""),
            lastMessageAt: sent.createdAt,
            unreadCount: 0,
            custodyEscalated: target.conversation?.custodyEscalated
          }
        };
        return [updated, ...items.filter((_, idx) => idx !== index)];
      });
      if (!isCurrentRoom(claimId, generation)) return;
      setMessages((current) => mergeMessages(current, [sent]));
      if (imageRetry) {
        setChatFile(current => current === imageRetry.file ? null : current);
        if (pendingImage.current?.key === imageRetry.key) pendingImage.current = null;
        void api.listClaimEvidence(claimId).then(result => { if (isCurrentRoom(claimId, generation)) setEvidence(result.items); }).catch(() => {});
      }
      if (pendingMessage.current?.clientMessageId === retry.clientMessageId) pendingMessage.current = null;
    } catch (failure) {
      if (isCurrentRoom(claimId, generation)) {
        if (optimisticId) setMessages(current => current.filter(message => message.id !== optimisticId));
        setMessageDraft(current => current || content);
        setReplyingToQuestion(current => current ?? replyingToQuestion);
        setError(failure instanceof Error ? failure.message : "Không thể gửi tin nhắn");
      }
    } finally { if (isCurrentRoom(claimId, generation)) { sendInFlight.current = false; setSending(false); } }
  }

  function applyClaimUpdate(updated: ClaimRecord) {
    if (selectedClaimId.current === updated.id) setClaim(updated);
    setClaims((current) => current.map((item) => item.id === updated.id ? {
      ...item,
      ...updated,
      conversation: updated.conversation ?? item.conversation
    } : item));
  }

  async function decideConversation(decision: "ACCEPT" | "DECLINE" | "REQUEST_MORE_INFO") {
    if (!claimId || !openingReason.trim()) return;
    const generation = roomRequest.current.generation;
    setOpeningConversation(true);
    setError("");
    const retry = pendingOpenDecision.current?.decision === decision ? pendingOpenDecision.current : { decision, key: crypto.randomUUID() };
    pendingOpenDecision.current = retry;
    try {
      const updated = await api.decideClaim(claimId, decision, openingReason.trim(), retry.key);
      if (!isCurrentRoom(claimId, generation)) return;
      pendingOpenDecision.current = null;
      setOpeningReason("");
      applyClaimUpdate(updated);
      await loadClaimRoom(claimId);
    } catch (failure) {
      if (isCurrentRoom(claimId, generation)) setError(failure instanceof Error ? failure.message : "Không thể lưu quyết định");
    } finally { if (isCurrentRoom(claimId, generation)) setOpeningConversation(false); }
  }

  function jumpTo(sectionId: string) {
    setAttachmentMenu(false);
    setMobileInspectorOpen(true);
    setEvidenceUploadRequest(value => value + 1);
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 100);
  }

  const sensitiveDocument = /thẻ|giấy|cccd|cmnd|bằng lái|ngân hàng/i.test(claim?.item?.categoryName ?? "");
  // Only LOST rooms have contactPhoto; required=false identifies the target post's owner.
  const showLostOwnerSafetyNote = claim?.contactPhoto?.required === false;
  const displayedGeneration = roomRequest.current.generation;
  const suggestedQuestions: string[] = checkedQuestions && checkedQuestions.claimId === claimId ? checkedQuestions.questions
    : claim && location.state?.claimId === claim.id && location.state?.contactQuestions?.length
      ? location.state.contactQuestions : [];

  const hasActiveChat = Boolean(claimId || composePostId);
  const pageClass = `claims-page ${hasActiveChat ? "claims-page--focused" : "claims-page--list-only"}`;
  if (!claimId && composePostId) return <main className={pageClass}>
    {error && <div className="claim-alert"><AlertTriangle /> {error}</div>}
    <section className="claims-layout">
      <aside className="claims-sidebar">
        <header><span>CONVERSATION</span><strong>{claims.length}</strong></header>
        <label className="conversation-search"><Search /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm kiếm cuộc trò chuyện..." /></label>
        <div className="conversation-filters" role="tablist">{(["ALL", "UNREAD", "ACTIVE"] as ConversationFilter[]).map((value) => <button type="button" role="tab" aria-selected={filter === value} className={filter === value ? "active" : ""} key={value} onClick={() => setFilter(value)}>{value === "ALL" ? "Tất cả" : value === "UNREAD" ? "Chưa đọc" : "Đang xử lý"}</button>)}</div>
        <ClaimList claims={visibleClaims} userId={user?.id} onSelect={(id) => navigate(`/claims/${id}`)} />
        {claimHasMore && <button className="claim-load-older claim-load-claims" type="button" disabled={loadingMoreClaims} onClick={() => void loadMoreClaims()}><RefreshCw className={loadingMoreClaims ? "is-spinning" : ""} /> {loadingMoreClaims ? "Đang tải..." : "Xem thêm"}</button>}
      </aside>
      <DirectMessageDraft key={`${composePostId}:${searchParams.get("sourceFoundPostId") ?? ""}`} postId={composePostId} sourceFoundPostId={searchParams.get("sourceFoundPostId") ?? undefined} viewer={user ?? undefined} onClaimCreated={keepNewConversationVisible} />
    </section>
  </main>;

  return <main className={pageClass}>
    {error && <div className="claim-alert"><AlertTriangle /> {error}</div>}
    {loading && !claimId ? <div className="claim-loading"><RefreshCw /><span>Đang tải conversations...</span></div> : <section className="claims-layout">
      <aside className="claims-sidebar">
        <header><span>CONVERSATION</span><strong>{claims.length}</strong></header>
        <label className="conversation-search"><Search /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm kiếm cuộc trò chuyện..." /></label>
        <div className="conversation-filters" role="tablist">{(["ALL", "UNREAD", "ACTIVE"] as ConversationFilter[]).map((value) => <button type="button" role="tab" aria-selected={filter === value} className={filter === value ? "active" : ""} key={value} onClick={() => setFilter(value)}>{value === "ALL" ? "Tất cả" : value === "UNREAD" ? "Chưa đọc" : "Đang xử lý"}</button>)}</div>
        <ClaimList claims={visibleClaims} selectedId={claimId} userId={user?.id} onSelect={(id) => navigate(`/claims/${id}`)} />
        {claimHasMore && <button className="claim-load-older claim-load-claims" type="button" disabled={loadingMoreClaims} onClick={() => void loadMoreClaims()}><RefreshCw className={loadingMoreClaims ? "is-spinning" : ""} /> {loadingMoreClaims ? "Đang tải..." : "Xem thêm"}</button>}
      </aside>

      {!claimId ? <section className="claim-workspace-state"><MessageCircle /><h2>Chọn một conversation</h2></section>
        : roomLoading ? <section className="claim-workspace-state"><RefreshCw className="is-spinning" /><h2>Đang mở conversation...</h2></section>
          : claim ? <>
            <section className="claim-chat">
              <header className="claim-chat-header">
                <div className="claim-chat-topbar">
                  <button
                    type="button"
                    className="claim-back-button mobile-conversation-toggle"
                    title={`Cuộc trò chuyện (${claims.length})`}
                    aria-label={`Cuộc trò chuyện (${claims.length})`}
                    onClick={() => navigate("/claims")}
                  >
                    <ArrowLeft size={16} />
                    <span>Cuộc trò chuyện ({claims.length})</span>
                  </button>
                  <div className="claim-chat-identity">
                    <div className="claim-chat-avatar">
                      {counterpartName(claim, user?.id).charAt(0).toUpperCase()}
                      {claim.canSend && <span className="claim-chat-online-dot" />}
                    </div>
                    <div className="claim-chat-info">
                      <div className="claim-chat-name-row">
                        <strong className="claim-chat-name">{counterpartName(claim, user?.id)}</strong>
                        <span className={`claim-chat-status ${claim.canSend ? "is-active" : "is-inactive"}`}>
                          <i /> {claim.canSend ? "Đang hoạt động" : statusLabels[claim.status]}
                        </span>
                      </div>
                      <div className="claim-chat-item-tag claim-chat-desktop-tag" title={claimTitle(claim)}>
                        <span className="claim-item-tag-icon">📦</span>
                        <small>{claimTitle(claim)}</small>
                      </div>
                      <h2 className="claim-chat-item-tag claim-chat-mobile-heading" style={{ margin: 0, fontSize: "inherit", fontWeight: "normal" }} title={claimTitle(claim)}>
                        <span className="claim-item-tag-icon">📦</span>
                        <small>{claimTitle(claim)}</small>
                      </h2>
                    </div>
                  </div>

                  <div className="claim-header-actions">
                    {claim.canSend && (
                      <div className="claim-call-actions">
                        <button
                          type="button"
                          className="claim-call-btn btn-voice"
                          title="Gọi thoại"
                          onClick={() => {
                            if (calleeId && claim) {
                              void call.startCall("VOICE", {
                                calleeId,
                                roomId: claim.room?.id ?? claim.id,
                                claimId: claim.id,
                                peerName: counterpartName(claim, user?.id)
                              });
                            }
                          }}
                        >
                          <Phone size={17} />
                        </button>
                        <button
                          type="button"
                          className="claim-call-btn btn-video"
                          title="Gọi video"
                          onClick={() => {
                            if (calleeId && claim) {
                              void call.startCall("VIDEO", {
                                calleeId,
                                roomId: claim.room?.id ?? claim.id,
                                claimId: claim.id,
                                peerName: counterpartName(claim, user?.id)
                              });
                            }
                          }}
                        >
                          <Video size={17} />
                        </button>
                      </div>
                    )}
                    {(showLostOwnerSafetyNote || Boolean(verification) || Boolean(verificationError)) && (
                      <button
                        type="button"
                        className={`claim-toggle-context-btn ${contextCollapsed ? "is-collapsed" : ""}`}
                        onClick={() => {
                          if (window.innerWidth <= 768) {
                            setContextCollapsed(false);
                            setMobileInspectorOpen(true);
                            setTimeout(() => inspectorVerificationRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 0);
                            return;
                          }
                          setContextCollapsed(v => {
                            const next = !v;
                            if (!next) {
                              setTimeout(() => inspectorVerificationRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 0);
                            }
                            return next;
                          });
                        }}
                        title={contextCollapsed ? "Mở thông tin xác minh & an toàn" : "Thu gọn thông tin xác minh & an toàn"}
                      >
                        <ShieldCheck size={16} />
                        <span>{contextCollapsed ? "Xem xác minh" : "Thu gọn"}</span>
                        {contextCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                      </button>
                    )}
                    <div className="claim-desktop-actions">
                      <button
                        type="button"
                        className="claim-action-icon-btn claim-inspector-btn"
                        onClick={() => setMobileInspectorOpen(v => !v)}
                        title="Thông tin & Bằng chứng"
                      >
                        <Info size={16} />
                      </button>
                      <Link className="claim-action-icon-btn" to={`/reports?targetType=CLAIM&targetId=${claim.id}`} title="Báo cáo claim"><FileWarning size={16} /></Link>
                    </div>
                    <div className="claim-mobile-menu-container" ref={headerMenuRef}>
                      <button
                        type="button"
                        className="claim-action-icon-btn claim-more-btn"
                        onClick={() => setHeaderMenuOpen(v => !v)}
                        aria-expanded={headerMenuOpen}
                        title="Thao tác khác"
                      >
                        <MoreVertical size={18} />
                      </button>
                      {headerMenuOpen && (
                        <div className="claim-header-dropdown-menu">
                          <button
                            type="button"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setMobileInspectorOpen(true);
                            }}
                          >
                            <Info size={16} />
                            <span>Thông tin & Bằng chứng</span>
                          </button>
                          <Link
                            to={`/claims/${claim.id}/history`}
                            onClick={() => setHeaderMenuOpen(false)}
                          >
                            <Clock3 size={16} />
                            <span>Lịch sử xác minh</span>
                          </Link>
                          <Link
                            to={`/reports?targetType=CLAIM&targetId=${claim.id}`}
                            onClick={() => setHeaderMenuOpen(false)}
                          >
                            <FileWarning size={16} />
                            <span>Báo cáo claim</span>
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {claim.canSend && claim.finderId === user?.id && suggestedQuestions.length > 0 && <section className="claim-question-suggestions" aria-label="Câu hỏi đối chiếu vật phẩm">
                  <button ref={questionToggle} type="button" className="claim-question-toggle" aria-expanded={questionsExpanded} aria-controls="claim-question-options" title={questionsExpanded ? "Thu gọn câu hỏi" : "Mở câu hỏi gợi ý"} onClick={() => setQuestionsExpanded(value => !value)}><MessageCircle aria-hidden="true" /><span>Câu hỏi gợi ý ({Math.min(3, suggestedQuestions.length)})</span>{questionsExpanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}</button>
                  <div id="claim-question-options" className="claim-question-options" role="group" aria-label="Câu hỏi từ ảnh" hidden={!questionsExpanded}>
                    {suggestedQuestions.slice(0, 3).map(question => <button type="button" key={question} disabled={sending} onClick={() => void sendSuggestedQuestion(question)}><MessageCircle aria-hidden="true" /><span>{question}</span><Send aria-hidden="true" /></button>)}
                  </div>
                </section>}
              </header>

              {!claim.canSend ? claim.contactPhoto?.required && !claim.contactPhoto.approved ? <div className="claim-chat-scroll"><LostContactPhotoGate key={claim.id} postId={claim.contactPhoto.postId} onReady={(checkId, questions) => {
                if (checkId) void api.attachContactPhoto(claim.id,checkId).then(() => {
                  if (isCurrentRoom(claim.id, displayedGeneration)) {
                    if (questions?.length) setCheckedQuestions({ claimId: claim.id, questions });
                    return loadClaimRoom(claim.id);
                  }
                }).catch(reason => {
                  if (isCurrentRoom(claim.id, displayedGeneration)) setError(reason instanceof Error ? reason.message : "Không thể xác nhận ảnh liên hệ");
                });
              }} /></div> : claim.finderId === user?.id && claim.status === "PENDING" ? <section className="claim-open-decision">
                <div><Clock3 /><strong>Mở conversation xác minh</strong></div>
                <textarea value={openingReason} onChange={(event) => setOpeningReason(event.target.value)} minLength={3} maxLength={1000} placeholder="Lý do quyết định" />
                <div><button type="button" disabled={openingConversation || !openingReason.trim()} onClick={() => void decideConversation("ACCEPT")}><MessageCircle /> Mở conversation</button><button type="button" disabled={openingConversation || !openingReason.trim()} onClick={() => void decideConversation("REQUEST_MORE_INFO")}><Clock3 /> Yêu cầu bổ sung</button><button type="button" className="danger" disabled={openingConversation || !openingReason.trim()} onClick={() => void decideConversation("DECLINE")}><X /> Từ chối</button></div>
              </section> : <div className="claim-pending"><Clock3 /><strong>{claim.status === "ACCEPTED" ? "Finder đã đưa ra quyết định" : claim.status === "NEED_MORE_INFO" ? "Finder đã yêu cầu thêm thông tin" : claim.finderDecision === "DECLINED" ? "Claim đã bị từ chối" : "Đang chờ Finder mở conversation"}</strong></div> : <>
                <div className="claim-chat-scroll">
                  <div className="claim-messages">
                    {messageCursor && <button className="claim-load-older" type="button" disabled={loadingOlder} onClick={() => void loadOlderMessages()}><RefreshCw className={loadingOlder ? "is-spinning" : ""} /> {loadingOlder ? "Đang tải..." : "Tin nhắn cũ hơn"}</button>}
                    {messages.length ? messages.map((message) => <MessageBubble key={message.id} message={message} own={message.sender.id === user?.id} user={user ?? undefined} onReplyQuestion={handleReplyQuestion} onOpenAppointment={verification?.appointmentEligible && !verification?.roomEscalation ? () => setOpenAppointmentsSignal((value) => value + 1) : undefined} />) : <div className="claim-messages__empty"><MessageCircle /><span>Chưa có tin nhắn.</span></div>}
                    <div ref={messagesEndRef} />
                  </div>
                </div>
                <form className="claim-message-form" onSubmit={submitMessage}>
                  {chatFile && messageDraft.trim().length > 255 && <p className="field-error" role="alert">Chú thích ảnh không quá 255 ký tự.</p>}
                  {chatFile && <div className="claim-image-draft">{chatPreview && <img src={chatPreview} alt="Ảnh chờ gửi" />}<span>{chatFile.name}</span><button type="button" title="Bỏ ảnh chờ gửi" disabled={sending} onClick={() => setChatFile(null)}><X /></button></div>}
                  <input ref={chatFileInput} hidden type="file" aria-label="Ảnh gửi trong chat" accept="image/jpeg,image/png,image/webp" onChange={event => {
                    const file = event.currentTarget.files?.[0]; event.currentTarget.value = "";
                    if (!file) return;
                    if (file.size > 10 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Chọn ảnh JPEG, PNG hoặc WebP không quá 10 MB."); return; }
                    setChatFile(file); setReplyingToQuestion(null); setError("");
                  }} />
                  {replyingToQuestion && <div className="claim-reply-tag"><span>Đang trả lời: {replyingToQuestion}</span><button type="button" onClick={cancelReplyQuestion} title="Hủy trả lời"><X /></button></div>}
                  <div className="input-row">
                    <div className="message-attachment" ref={attachmentMenuRef}><button type="button" disabled={sending} aria-expanded={attachmentMenu} onClick={() => setAttachmentMenu((value) => !value)} title="Thêm"><Plus /></button>{attachmentMenu && <div className="message-attachment-menu"><button type="button" onClick={() => { setAttachmentMenu(false); chatFileInput.current?.click(); }}><Image /> Ảnh</button><button type="button" onClick={() => jumpTo("private-evidence")}><FileCheck2 /> Evidence</button></div>}</div>
                    <textarea aria-label="Tin nhắn riêng" value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); if (!sending && (messageDraft.trim() || chatFile) && !(chatFile && messageDraft.trim().length > 255)) { void submitMessage(event); } } }} maxLength={chatFile ? 255 : 5000} placeholder={replyingToQuestion ? "Nhập câu trả lời..." : "Nhập tin nhắn hoặc câu hỏi..."} />
                    <div className="message-actions">
                      {verification?.participantRole === "FINDER" && claim.canSend && <button type="button" className="verification-button" onClick={() => setShowVerificationModal(true)} title="Gửi câu hỏi xác minh"><ShieldCheck /></button>}
                      <button type="submit" disabled={sending || (!messageDraft.trim() && !chatFile) || Boolean(chatFile && messageDraft.trim().length > 255)} title="Gửi tin nhắn"><Send /></button>
                    </div>
                  </div>
                </form>
                {showVerificationModal && verification && verificationTemplates && <ClaimVerificationQuestionModal key={claim.id} claim={claim} verification={verification} templates={verificationTemplates} onClose={() => { if (isCurrentRoom(claim.id, displayedGeneration)) setShowVerificationModal(false); }} onSuccess={value => { if (isCurrentRoom(claim.id, displayedGeneration)) setVerification(value); }} />}
              </>}
            </section>

            <aside className={`claim-inspector${mobileInspectorOpen ? " claim-inspector--mobile-open" : ""}`}>
              <div className="claim-inspector-mobile-header">
                <h3>Thông tin &amp; Bằng chứng</h3>
                <button type="button" onClick={() => setMobileInspectorOpen(false)} aria-label="Đóng"><X size={18} /></button>
              </div>
              {!contextCollapsed && (showLostOwnerSafetyNote || Boolean(verification) || Boolean(verificationError) || Boolean(verificationLoading)) && (
                <section ref={inspectorVerificationRef} className={`claim-inspector-verification claim-chat-context${showLostOwnerSafetyNote ? " claim-chat-context--with-safety" : ""}`} aria-label="Xác minh và lịch hẹn">
                  {showLostOwnerSafetyNote && (
                    <aside className="claim-lost-safety-note" aria-label="Lưu ý tránh lừa đảo">
                      <AlertTriangle aria-hidden="true" />
                      <div>
                        <strong>Hãy xin ảnh vật phẩm trước khi hẹn nhận đồ</strong>
                        <p>Yêu cầu người liên hệ gửi ảnh hiện tại và đối chiếu đặc điểm riêng của món đồ. Không chuyển tiền hoặc cung cấp thông tin nhạy cảm; ảnh tương đồng chưa chứng minh họ đang giữ đồ.</p>
                      </div>
                    </aside>
                  )}
                  <div className="claim-chat-review">
                    <ClaimVerificationPanel key={`review:${claim.id}`} claim={claim} verification={verification} loading={verificationLoading} loadError={verificationError} onRetry={() => void loadVerification(claim.id, true)} onVerificationChange={value => { if (isCurrentRoom(claim.id, displayedGeneration)) setVerification(value); }} onClaimChange={value => { if (isCurrentRoom(claim.id, displayedGeneration)) applyClaimUpdate(value); }} onDecisionMessage={(message) => { if (isCurrentRoom(claim.id, displayedGeneration)) setMessages((current) => mergeMessages(current, [message])); }} onSyncMessages={() => { if (isCurrentRoom(claim.id, displayedGeneration)) void loadClaimRoom(claim.id, true); }} openAppointmentsSignal={openAppointmentsSignal} />
                    <Link className="claim-history-link" to={`/claims/${claim.id}/history`}><Clock3 size={15} /> Lịch sử claim và xác minh</Link>
                  </div>
                </section>
              )}
              <ClaimItemPanel claim={claim} />
              <ClaimEvidencePanel key={`evidence:${claim.id}`} claimId={claim.id} evidence={evidence} sensitiveDocument={sensitiveDocument} canUpload={Boolean(claim.canSend)} uploadRequest={evidenceUploadRequest} onEvidenceAdded={(item) => { if (isCurrentRoom(claim.id, displayedGeneration)) setEvidence((current) => current.some(value => value.id === item.id) ? current : [...current, item]); }} />
            </aside>
          </> : <section className="claim-workspace-state"><AlertTriangle /><h2>Không mở được conversation</h2></section>}
    </section>}
  </main>;
}
