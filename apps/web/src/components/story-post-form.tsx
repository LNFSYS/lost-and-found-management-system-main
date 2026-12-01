import {
  AlertTriangle,
  Camera,
  Check,
  ChevronRight,
  Clock3,
  ImagePlus,
  LoaderCircle,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../context/auth-context";
import { useNetworkStatus } from "../hooks/use-network-status";
import { AccessibleDialog } from "./accessible-dialog";
import { LostIllustrationPanel } from "./lost-illustration-panel";
import { ScanningItemsModal } from "./scanning-items-modal";
import {
  api,
  ApiError,
  type CreatedPost,
  type ImageAnalysisResult,
  type PostCatalog
} from "../services/api";

export type StorySide = "LOST" | "FOUND";

const MAX_IMAGE_COUNT = 5;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_ANALYSIS_TOTAL_BYTES = 14 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface StoryPostCreatedEvent {
  post: CreatedPost;
  categoryId: string;
  isSensitive?: boolean;
  documentType?: string | null;
}

interface StoryPostFormProps {
  type: StorySide;
  onAnalysisStart?: (files: File[]) => void;
  onAnalysisComplete?: (analysis: ImageAnalysisResult) => void;
  onAnalysisError?: (message: string) => void;
  onAnalysisReset?: () => void;
  onPostSubmitStart?: () => void;
  onPostSubmitError?: (message: string) => void;
  onPostCreated?: (event: StoryPostCreatedEvent) => Promise<void> | void;
  onSessionReset?: () => void;
}

interface DraftState {
  title: string;
  description: string;
  lostFoundAt: string;
  buildingId: string;
  roomText: string;
  customLocation: string;
  contactInfo: string;
  handoverPointId: string;
  privateDetails: boolean;
}

function localDateTimeValue(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function newDraft(contactInfo: string): DraftState {
  return {
    title: "",
    description: "",
    lostFoundAt: localDateTimeValue(),
    buildingId: "",
    roomText: "",
    customLocation: "",
    contactInfo,
    handoverPointId: "",
    privateDetails: false
  };
}

export function StoryPostForm({
  type,
  onAnalysisStart,
  onAnalysisComplete,
  onAnalysisError,
  onAnalysisReset,
  onPostSubmitStart,
  onPostSubmitError,
  onPostCreated,
  onSessionReset
}: StoryPostFormProps) {
  const { user } = useAuth();
  const { online } = useNetworkStatus();
  const defaultContact = user?.phoneNumber || user?.email || "";
  const [catalog, setCatalog] = useState<PostCatalog | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [activeProvider, setActiveProvider] = useState<"gemini" | "deepseek">("gemini");
  const [geminiQuotaModalOpen, setGeminiQuotaModalOpen] = useState(false);
  const [severeWarningMessage, setSevereWarningMessage] = useState<string | null>(null);
  const analysisRequest = useRef(0);
  const analysisController = useRef<AbortController | null>(null);
  const aiCategory = useRef<string | null>(null);
  useEffect(() => () => {
    analysisRequest.current += 1;
    analysisController.current?.abort();
    analysisController.current = null;
  }, []);
  const [generatingIllustration, setGeneratingIllustration] = useState(false);
  const [illustrationId, setIllustrationId] = useState<string | null>(null);
  const [illustrationDraftId, setIllustrationDraftId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ id: string; title: string; mediaWarning?: string } | null>(null);
  const [analysis, setAnalysis] = useState<ImageAnalysisResult | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [areaId, setAreaId] = useState("");
  const [mainCategoryId, setMainCategoryId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [draft, setDraft] = useState<DraftState>(() => newDraft(defaultContact));
  const [sensitiveConfirmed, setSensitiveConfirmed] = useState(false);
  const [showSensitiveConfirm, setShowSensitiveConfirm] = useState(false);

  const isSensitiveCandidate = useMemo(() => {
    return files.some((f) => /cccd|cmnd|the[-_ ]?sv|student|atm|gplx|passport|can[-_ ]?cuoc/i.test(f.name))
      || /cccd|cmnd|căn cước|can cuoc|thẻ sinh viên|the sv|mssv|gplx|thẻ ngân hàng|the atm|passport/i.test(`${draft.title} ${draft.description}`);
  }, [files, draft.title, draft.description]);

  useEffect(() => {
    let active = true;
    api.getPostCatalog()
      .then((value) => { if (active) setCatalog(value); })
      .catch((reason: Error) => { if (active) setCatalogError(reason.message); });
    return () => { active = false; };
  }, []);

  const previewUrls = useMemo(
    () => files.map((file) => URL.createObjectURL(file)),
    [files]
  );

  useEffect(() => () => {
    previewUrls.forEach((url) => URL.revokeObjectURL(url));
  }, [previewUrls]);

  useEffect(() => {
    analysisRequest.current += 1;
    analysisController.current?.abort();
    analysisController.current = null;
    aiCategory.current = null;
    setAnalyzing(false);
    setCreated(null);
    setAnalysis(null);
    setError("");
    setFiles([]);
    setIllustrationId(null);
    setIllustrationDraftId(null);
    setAreaId("");
    setMainCategoryId("");
    setCategoryId("");
    setDraft(newDraft(defaultContact));
  }, [defaultContact, type]);

  const mainCategoryOptions = useMemo(
    () => catalog?.categories.filter((item) => item.parentId === null) ?? [],
    [catalog]
  );
  const categoryOptions = useMemo(
    () => catalog?.categories.filter((item) => item.parentId === mainCategoryId) ?? [],
    [catalog, mainCategoryId]
  );
  const buildingOptions = useMemo(
    () => catalog?.buildings.filter((item) => item.areaId === areaId) ?? [],
    [catalog, areaId]
  );

  function updateDraft<Key extends keyof DraftState>(key: Key, value: DraftState[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function resetDraft() {
    analysisRequest.current += 1;
    analysisController.current?.abort();
    analysisController.current = null;
    aiCategory.current = null;
    setAnalyzing(false);
    setCreated(null);
    setAnalysis(null);
    setError("");
    setFiles([]);
    setSensitiveConfirmed(false);
    setShowSensitiveConfirm(false);
    setIllustrationId(null);
    setIllustrationDraftId(null);
    setAreaId("");
    setMainCategoryId("");
    setCategoryId("");
    setDraft(newDraft(defaultContact));
  }

  function addFiles(nextFiles: File[]) {
    setError("");
    if (!nextFiles.length) return;
    if (nextFiles.some((file) => !ALLOWED_IMAGE_TYPES.has(file.type))) {
      setError("Tất cả ảnh phải có định dạng JPG, PNG hoặc WebP.");
      return;
    }
    if (nextFiles.some((file) => file.size > MAX_IMAGE_BYTES)) {
      setError("Mỗi ảnh không được vượt quá 10 MB.");
      return;
    }
    const uniqueNewFiles = nextFiles.filter((candidate) => !files.some((current) => (
      current.name === candidate.name
      && current.size === candidate.size
      && current.lastModified === candidate.lastModified
    )));
    const combined = [...files, ...uniqueNewFiles];
    if (combined.length > MAX_IMAGE_COUNT) {
      setError(`Chỉ được chọn tối đa ${MAX_IMAGE_COUNT} ảnh cho một bài đăng.`);
      return;
    }
    if (combined.reduce((total, file) => total + file.size, 0) > MAX_ANALYSIS_TOTAL_BYTES) {
      setError("Tổng dung lượng ảnh dùng để phân tích không được vượt quá 14 MB.");
      return;
    }
    setAnalysis(null);
    onAnalysisReset?.();
    setFiles(combined);
  }

  function removeFile(index: number) {
    setError("");
    setAnalysis(null);
    onAnalysisReset?.();
    setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index));
  }

  async function analyzeImage(provider: "gemini" | "deepseek") {
    if (!files.length || analysisController.current) return;
    setError("");
    setGeminiQuotaModalOpen(false);
    setSevereWarningMessage(null);
    if (!online) {
      setError("Bạn đang offline. Phân tích ảnh cần kết nối mạng và chưa được gửi.");
      return;
    }
    if (isSensitiveCandidate && !sensitiveConfirmed) {
      setShowSensitiveConfirm(true);
      setError("Ảnh hoặc bài đăng có thể chứa giấy tờ tùy thân. Vui lòng xác nhận bạn đã che mờ các thông tin định danh cá nhân nhạy cảm trước khi gửi phân tích AI.");
      return;
    }
    const controller = new AbortController();
    analysisController.current = controller;
    setAnalyzing(true);
    setAnalysis(null);
    setActiveProvider(provider);
    const requestId = ++analysisRequest.current;
    onAnalysisStart?.(files);
    try {
      const result = await api.analyzePostImage(type, files, provider, controller.signal);
      if (requestId !== analysisRequest.current) return;
      setAnalysis(result);
      setDraft((current) => ({
        ...current,
        title: result.title,
        description: result.description
      }));
      if (result.suggestedCategory?.parentId) {
        setMainCategoryId(result.suggestedCategory.parentId);
        setCategoryId(result.suggestedCategory.id);
        aiCategory.current = result.suggestedCategory.id;
      } else if (aiCategory.current !== null) {
        setMainCategoryId("");
        setCategoryId("");
        aiCategory.current = null;
      }
      onAnalysisComplete?.(result);
    } catch (reason) {
      if (requestId !== analysisRequest.current) return;
      const message = reason instanceof Error ? reason.message : "Không thể phân tích ảnh. Bạn vẫn có thể nhập thủ công.";
      setError(message);
      if (reason instanceof ApiError) {
        if (provider === "gemini" && (reason.status === 429 || reason.apiCode === "GEMINI_QUOTA_EXCEEDED")) {
          setGeminiQuotaModalOpen(true);
        } else if (reason.apiCode === "SEVERE_CONTENT_WARNING") {
          setSevereWarningMessage(message);
        }
      }
      onAnalysisError?.(message);
    } finally {
      if (requestId === analysisRequest.current) {
        analysisController.current = null;
        setAnalyzing(false);
      }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || generatingIllustration) return;
    setError("");
    if (!online) {
      setError("Bạn đang offline. Bài đăng và ảnh chưa được gửi; hãy kết nối mạng rồi thử lại.");
      return;
    }
    if (!categoryId) {
      setError("Vui lòng chọn nhóm chính và danh mục cụ thể.");
      return;
    }
    if (!areaId && !draft.customLocation.trim() && !(type === "FOUND" && draft.handoverPointId)) {
      setError("Vui lòng chọn khu vực, điểm bàn giao hoặc nhập vị trí khác.");
      return;
    }

    setSubmitting(true);
    onPostSubmitStart?.();
    try {
      const postPayload = {
        type,
        title: draft.title,
        description: draft.description,
        categoryId,
        illustrationId: type === "LOST" ? illustrationId ?? undefined : undefined,
        illustrationDraftId: type === "LOST" ? illustrationDraftId ?? undefined : undefined,
        areaId: areaId || null,
        buildingId: draft.buildingId || null,
        roomText: draft.roomText || null,
        customLocation: draft.customLocation || null,
        contactInfo: draft.contactInfo,
        lostFoundAt: new Date(draft.lostFoundAt).toISOString(),
        handoverPointId: type === "FOUND" ? draft.handoverPointId || null : null,
        visibilityMode: (type === "FOUND" && draft.privateDetails ? "PRIVATE_DETAILS" : "PUBLIC") as "PUBLIC" | "PRIVATE_DETAILS",
        analysisSignals: analysis && typeof analysis.confidence === "number" && !illustrationId ? {
          visualAttributes: analysis.visualAttributes,
          visibleText: analysis.visibleText,
          confidence: analysis.confidence,
          imageEmbedding: analysis.imageEmbedding ?? undefined
        } : undefined,
        imageEmbedding: analysis?.imageEmbedding ?? undefined
      };
      const post = files.length > 0
        ? await api.submitPostWithMedia(postPayload, files)
        : await api.createPost(postPayload);
      const mediaWarning: string | undefined = undefined;

      const isSensitive = Boolean(analysis?.isSensitiveDocument)
        || /cccd|căn cước|cmnd|thẻ sinh viên|the sinh vien|mssv|gplx|bằng lái|thẻ ngân hàng|the atm|atm/i.test(`${post.title} ${draft.description}`);
      const documentType = analysis?.documentType || (isSensitive ? "GIẤY TỜ CÁ NHÂN BẢO MẬT (PII)" : null);

      if (onPostCreated) {
        await onPostCreated({ post, categoryId, isSensitive, documentType });
      }
      setCreated({ id: post.id, title: post.title, mediaWarning });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Không thể tạo bài đăng. Vui lòng thử lại.";
      setError(message);
      onPostSubmitError?.(message);
    } finally {
      setSubmitting(false);
    }
  }

  if (created) {
    const isSensitive = Boolean(analysis?.isSensitiveDocument)
      || /cccd|căn cước|cmnd|thẻ sinh viên|the sinh vien|mssv|gplx|bằng lái|thẻ ngân hàng|the atm|atm/i.test(`${created.title} ${draft.description}`);
    return <div className="story-post-success" role="status">
      <span><Check /></span>
      <p className="story-index">Đã đưa vào hành trình</p>
      <h3>{created.title}</h3>
      {isSensitive ? (
        type === "LOST" ? (
          <div style={{ backgroundColor: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "8px", padding: "1rem", margin: "1rem 0", textAlign: "left", color: "#1e40af" }}>
            <strong style={{ display: "block", color: "#1e3a8a", marginBottom: "0.25rem" }}>Thông báo bảo mật giấy tờ tùy thân:</strong>
            Vì đây là vật phẩm có thông tin cá nhân nhạy cảm, bài đăng đã được đưa vào chế độ lưu trữ an toàn để bảo vệ quyền riêng tư. Bạn vui lòng chú ý hộp thư email (@fpt.edu.vn) để nhận được thông tin mới nhất từ Phòng Công tác sinh viên (CTSV) ngay khi có người nhặt được giao nộp.
          </div>
        ) : (
          <div style={{ backgroundColor: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", padding: "1rem", margin: "1rem 0", textAlign: "left", color: "#166534" }}>
            <strong style={{ display: "block", color: "#14532d", marginBottom: "0.25rem" }}>Bàn giao cho Phòng CTSV:</strong>
            Hệ thống ghi nhận bạn đã báo nhặt được giấy tờ tùy thân / vật phẩm chứa thông tin cá nhân. Hãy hẹn lịch bàn giao đồ trực tiếp với Phòng Công tác sinh viên (CTSV) như thường lệ để nhà trường xử lý tiếp nhận và trao trả cho chủ nhân.
          </div>
        )
      ) : (
        <p>Bài {type} đang mở. Hệ thống đang tìm các bài {type === "LOST" ? "FOUND" : "LOST"} cùng danh mục; mọi gợi ý vẫn cần con người xác minh.</p>
      )}
      {created.mediaWarning && <div className="story-form-message is-warning">{created.mediaWarning}</div>}
      <button type="button" onClick={() => onSessionReset ? onSessionReset() : resetDraft()}>Tạo thêm bài <ChevronRight size={17} /></button>
    </div>;
  }

  return <form className={`story-post-form story-post-form--${type.toLowerCase()}`} onSubmit={submit}>
    <div className="story-post-form__head">
      <div>
        <span className="story-post-form__type">{type}</span>
        <p>
          <strong>{type === "LOST" ? "Báo mất vật phẩm" : "Báo nhặt được vật phẩm"}</strong>
          <small>Lưu trực tiếp vào hệ thống sau khi bạn xác nhận</small>
        </p>
      </div>
      <span className="story-post-form__step">01 / 01</span>
    </div>

    {catalogError && <div className="story-form-message is-error">Không tải được danh mục: {catalogError}</div>}
    {!catalog && !catalogError && <div className="story-form-loading"><LoaderCircle /> Đang tải dữ liệu campus...</div>}
    {!online && <div className="story-form-message is-warning">Bạn đang offline. Dữ liệu nhập chỉ ở trên màn hình này và chưa được gửi lên hệ thống.</div>}

    <div className="story-image-assistance">
      <div className="story-image-picker">
        <label className={`story-image-drop ${files.length ? "has-files" : ""}`}>
          <span><ImagePlus /></span>
          <strong>{files.length ? "Thêm góc chụp khác" : "Thêm ảnh vật phẩm"}</strong>
          <small>{files.length}/5 ảnh · JPG, PNG hoặc WebP · tổng tối đa 14 MB</small>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={!online || analyzing || files.length >= MAX_IMAGE_COUNT}
            onChange={(event) => {
              addFiles(Array.from(event.target.files ?? []));
              event.currentTarget.value = "";
            }}
          />
        </label>
        {previewUrls.length > 0 && <div className="story-image-grid" aria-label={`${previewUrls.length} ảnh vật phẩm đã chọn`}>
          {previewUrls.map((url, index) => <figure className="story-image-thumb" key={`${files[index].name}-${files[index].lastModified}`}>
            <img src={url} alt={`Góc chụp vật phẩm ${index + 1}`} />
            <figcaption>Ảnh {index + 1}</figcaption>
            <button type="button" disabled={analyzing} aria-label={`Xóa ảnh ${index + 1}`} onClick={() => removeFile(index)}><X /></button>
          </figure>)}
        </div>}
      </div>
      <div className="story-image-analysis-actions">
        {(["gemini", "deepseek"] as const).map(provider => <button key={provider} className="story-analyze-button" type="button" disabled={!online || !files.length || analyzing} onClick={() => void analyzeImage(provider)}>
          {analyzing && activeProvider === provider
            ? <><LoaderCircle className="is-spinning" /> {provider === "gemini" ? "Gemini" : "DeepSeek"} đang phân tích...</>
            : <><Sparkles /> {provider === "gemini" ? "Phân tích bằng Gemini" : "Phân tích bằng DeepSeek (Recommended)"}</>}
        </button>)}
        <p>Chọn Gemini hoặc DeepSeek (Recommended) để gợi ý tên, mô tả và danh mục từ ảnh. Bạn có thể thử lần lượt các model trên cùng bộ ảnh.</p>
      </div>
      {(isSensitiveCandidate || showSensitiveConfirm) && (
        <div style={{ backgroundColor: "#fef3c7", border: "1px solid #fde68a", borderRadius: "8px", padding: "0.75rem 1rem", marginTop: "0.75rem" }}>
          <p style={{ margin: "0 0 0.5rem 0", color: "#92400e", fontSize: "0.875rem", fontWeight: 600 }}>
            Cảnh báo bảo mật thông tin cá nhân (S1/S2):
          </p>
          <label style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem", fontSize: "0.85rem", color: "#78350f", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={sensitiveConfirmed}
              onChange={(e) => {
                setSensitiveConfirmed(e.target.checked);
                if (e.target.checked) setError("");
              }}
              style={{ marginTop: "2px" }}
            />
             <span>Tôi đã che kín thông tin cá nhân, ảnh chân dung, chữ ký, ngày tháng và QR/barcode. Với thẻ ngân hàng, tôi đã che cả tên chủ thẻ, toàn bộ số thẻ/tài khoản và CVV/CVC. Tôi không gửi PIN, OTP hoặc mật khẩu.</span>
          </label>
        </div>
      )}
      <div className="story-image-analysis-copy">
        <p className="story-image-analysis-hint">Chọn một trong hai nút để tự động điền thông tin từ ảnh.</p>
        <p className="story-image-analysis-warning" style={{ color: "#92400e", backgroundColor: "#fffbeb", border: "1px solid #fef3c7", padding: "0.5rem 0.75rem", borderRadius: "6px", fontSize: "0.85rem", marginTop: "0.5rem" }}>
          <strong>Lưu ý bảo mật:</strong> Chỉ gửi giấy tờ/thẻ ngân hàng đã che kín thông tin cá nhân, số thẻ/tài khoản, ngày tháng, CVV/CVC, chữ ký và QR/barcode. Không gửi PIN, OTP hoặc mật khẩu. Ảnh được gửi tới dịch vụ AI bên ngoài để kiểm duyệt khi tính năng này được bật. Nếu không muốn gửi ảnh, hãy nhập mô tả chung bằng tay và đăng không kèm ảnh.
        </p>
        <p className="story-image-analysis-note"><strong>Lưu ý:</strong> Thông tin điền sẵn từ ảnh chỉ mang tính tham khảo, không đảm bảo chính xác 100%. Vui lòng kiểm tra kỹ và chỉnh sửa trước khi đăng.</p>
      </div>
    </div>

    {analysis && <div className="story-analysis-result" role="status">
      <span><Sparkles /></span>
      <div>
        <strong>Đã tổng hợp {analysis.imageCount || files.length} ảnh · {typeof analysis.confidence === "number" ? `độ tin cậy ${Math.round(analysis.confidence * 100)}%` : "Chưa có điểm tin cậy"}</strong>
        <p>{analysis.assistedBy} · Bạn có thể sửa mọi trường. Vị trí và thời gian không được suy đoán từ ảnh.</p>
        {analysis.visualAttributes.length > 0 && <div>{analysis.visualAttributes.slice(0, 5).map((attribute) => <small key={attribute}>{attribute}</small>)}</div>}
        {analysis.warnings.map((warning) => <em key={warning}>{warning}</em>)}
      </div>
    </div>}

    <div className="story-form-fields">
      <label className="story-field story-field--wide">
        <span>Tên vật phẩm</span>
        <input value={draft.title} onChange={(event) => updateDraft("title", event.target.value)} required minLength={5} maxLength={255} placeholder={type === "LOST" ? "Ví dụ: Ví da màu đen" : "Ví dụ: Tai nghe màu trắng"} />
      </label>
      <div className="story-field">
        <label htmlFor={`${type}-main-category`}>Nhóm chính</label>
        <select id={`${type}-main-category`} value={mainCategoryId} required disabled={!catalog} onChange={(event) => { aiCategory.current = null; setMainCategoryId(event.target.value); setCategoryId(""); }}>
          <option value="">Chọn nhóm vật phẩm</option>
          {mainCategoryOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </div>
      <div className="story-field">
        <label htmlFor={`${type}-category`}>Danh mục cụ thể</label>
        <select id={`${type}-category`} value={categoryId} required disabled={!mainCategoryId || categoryOptions.length === 0} onChange={(event) => { aiCategory.current = null; setCategoryId(event.target.value); }}>
          <option value="">{!mainCategoryId ? "Chọn nhóm chính trước" : categoryOptions.length === 0 ? "Nhóm chưa có danh mục cụ thể" : "Chọn loại vật phẩm"}</option>
          {categoryOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </div>
      <label className="story-field">
        <span>Thời điểm {type === "LOST" ? "phát hiện bị mất" : "nhặt được"}</span>
        <div className="story-field__control">
          <input type="datetime-local" required max={localDateTimeValue()} value={draft.lostFoundAt} onChange={(event) => updateDraft("lostFoundAt", event.target.value)} />
          <span className="story-field__icon"><Clock3 /></span>
        </div>
      </label>
      <label className="story-field">
        <span>Khu vực</span>
        <div className="story-field__control">
          <select value={areaId} onChange={(event) => { setAreaId(event.target.value); updateDraft("buildingId", ""); }} disabled={!catalog}>
            <option value="">Chọn khu vực</option>
            {catalog?.areas.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <span className="story-field__icon"><MapPin /></span>
        </div>
      </label>
      <label className="story-field">
        <span>Tòa nhà / địa điểm</span>
        <select value={draft.buildingId} onChange={(event) => updateDraft("buildingId", event.target.value)} disabled={!areaId}>
          <option value="">Chọn địa điểm cụ thể</option>
          {buildingOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label className="story-field">
        <span>Phòng / vị trí chi tiết</span>
        <input value={draft.roomText} onChange={(event) => updateDraft("roomText", event.target.value)} maxLength={100} placeholder="Ví dụ: Phòng 315, ghế gần cửa" />
      </label>
      <label className="story-field">
        <span>Vị trí khác</span>
        <input value={draft.customLocation} onChange={(event) => updateDraft("customLocation", event.target.value)} maxLength={255} placeholder="Mô tả nếu không có trong danh sách" />
      </label>
      {type === "FOUND" && <label className="story-field story-field--wide">
        <span>Điểm bàn giao (nếu đã gửi)</span>
        <select value={draft.handoverPointId} onChange={(event) => updateDraft("handoverPointId", event.target.value)}>
          <option value="">Tôi đang giữ tại vị trí trên</option>
          {catalog?.handoverPoints.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.address}</option>)}
        </select>
      </label>}
      <label className="story-field story-field--wide">
        <span>Mô tả nhận dạng</span>
        <textarea value={draft.description} onChange={(event) => updateDraft("description", event.target.value)} required minLength={10} maxLength={5000} rows={4} placeholder="Màu sắc, chất liệu, phụ kiện đi kèm và dấu hiệu dễ nhận biết..." />
      </label>
      {type === "LOST" && <LostIllustrationPanel key={user?.id} title={draft.title} description={draft.description} categoryId={categoryId}
        online={online} disabled={submitting || analyzing} canSelect={files.length < MAX_IMAGE_COUNT}
        onSelect={setIllustrationId} onBusy={setGeneratingIllustration} onDraft={setIllustrationDraftId} />}
      <label className="story-field story-field--wide">
        <span>Thông tin liên hệ</span>
        <input value={draft.contactInfo} onChange={(event) => updateDraft("contactInfo", event.target.value)} required minLength={3} maxLength={255} />
      </label>
    </div>

    {type === "FOUND" && <label className="story-private-option">
      <input type="checkbox" checked={draft.privateDetails} onChange={(event) => updateDraft("privateDetails", event.target.checked)} />
      <span><ShieldCheck /><strong>Giữ chi tiết nhạy cảm ở chế độ riêng tư</strong><small>Người xem công khai chỉ thấy thông tin cơ bản; chi tiết hỗ trợ xác minh được bảo vệ.</small></span>
    </label>}
    {error && <div className="story-form-message is-error">{error}</div>}
    <div className="story-post-form__footer">
      <span><Camera /> Ảnh và nội dung chỉ được đăng sau khi bạn xác nhận</span>
      <button type="submit" disabled={!online || submitting || analyzing || generatingIllustration || !catalog}>
        {submitting ? <><LoaderCircle className="is-spinning" /> Đang đăng...</> : <>Đăng bài {type} <ChevronRight /></>}
      </button>
    </div>
    {!onPostSubmitStart && <ScanningItemsModal isOpen={submitting} type={type} />}
    {geminiQuotaModalOpen && typeof document !== "undefined" && createPortal(
      <div className="custody-modal-overlay" onClick={() => setGeminiQuotaModalOpen(false)}>
        <AccessibleDialog
          className="custody-modal sensitive-doc-dialog"
          aria-labelledby="gemini-quota-title"
          aria-describedby="gemini-quota-desc"
          onDismiss={() => setGeminiQuotaModalOpen(false)}
          onClick={(e) => e.stopPropagation()}
        >
          <header className="custody-modal__header">
            <span className="modal-badge" style={{ backgroundColor: "#fef3c7", color: "#b45309" }}>
              <AlertTriangle size={24} />
            </span>
            <div style={{ flex: 1 }}>
              <h2 id="gemini-quota-title" style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700 }}>
                Gemini đã hết lượt hoặc đang quá tải
              </h2>
            </div>
            <button type="button" className="close-btn" aria-label="Đóng thông báo" onClick={() => setGeminiQuotaModalOpen(false)}>
              <X size={20} />
            </button>
          </header>
          <div id="gemini-quota-desc" style={{ padding: "0.75rem 0 1rem", lineHeight: 1.6, color: "#334155", fontSize: "0.95rem" }}>
            <p style={{ margin: 0 }}>
              Gemini hiện đã hết lượt sử dụng hoặc đang quá tải. Hãy sử dụng <strong>DeepSeek (Recommended)</strong> để phân tích ảnh.
            </p>
          </div>
          <footer className="custody-modal-actions" style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button type="button" className="secondary-button" onClick={() => setGeminiQuotaModalOpen(false)}>
              Đóng
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                setGeminiQuotaModalOpen(false);
                void analyzeImage("deepseek");
              }}
            >
              Dùng DeepSeek (Recommended)
            </button>
          </footer>
        </AccessibleDialog>
      </div>,
      document.body
    )}
    {severeWarningMessage && typeof document !== "undefined" && createPortal(
      <div className="custody-modal-overlay" onClick={() => setSevereWarningMessage(null)}>
        <AccessibleDialog
          className="custody-modal sensitive-doc-dialog"
          aria-labelledby="severe-warning-title"
          aria-describedby="severe-warning-desc"
          onDismiss={() => setSevereWarningMessage(null)}
          onClick={(e) => e.stopPropagation()}
        >
          <header className="custody-modal__header">
            <span className="modal-badge" style={{ backgroundColor: "#fee2e2", color: "#b91c1c" }}>
              <ShieldAlert size={24} />
            </span>
            <div style={{ flex: 1 }}>
              <h2 id="severe-warning-title" style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700, color: "#991b1b" }}>
                Cảnh báo nội dung vi phạm
              </h2>
            </div>
            <button type="button" className="close-btn" aria-label="Đóng thông báo" onClick={() => setSevereWarningMessage(null)}>
              <X size={20} />
            </button>
          </header>
          <div id="severe-warning-desc" style={{ padding: "0.75rem 0 1rem", lineHeight: 1.6, color: "#334155", fontSize: "0.95rem" }}>
            <p style={{ margin: 0 }}>{severeWarningMessage}</p>
          </div>
          <footer className="custody-modal-actions" style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="button" className="primary-button" onClick={() => setSevereWarningMessage(null)}>
              Tôi đã hiểu
            </button>
          </footer>
        </AccessibleDialog>
      </div>,
      document.body
    )}
  </form>;
}
