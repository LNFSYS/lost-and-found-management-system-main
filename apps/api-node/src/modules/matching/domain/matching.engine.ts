import { normalizeVietnameseText } from "../../../shared/domain/text.js";

export type MatchTier = "WEAK" | "SUGGESTION" | "NOTIFY" | "HIGH_CONFIDENCE";

export interface CandidateTransitLocation {
  areaId: string | null;
  buildingId: string | null;
  roomText: string | null;
  customLocation: string | null;
  timeEstimateText?: string | null;
}

export interface MatchCandidate {
  id: string;
  userId: string;
  type: "LOST" | "FOUND";
  status: "OPEN" | "MATCHED";
  visibilityMode: "PUBLIC" | "PRIVATE_DETAILS";
  title: string;
  text: string;
  imageText: string;
  ocrText: string;
  categoryId: string | null;
  categoryName?: string | null;
  parentCategoryId: string | null;
  areaId: string | null;
  buildingId: string | null;
  roomText: string | null;
  customLocation: string | null;
  lostFoundAt: string | null;
  lostFoundEndAt?: string | null;
  transitLocations?: CandidateTransitLocation[];
  imageEmbedding?: number[] | null;
}

export interface MatchingConfig {
  weakThreshold: number;
  suggestionThreshold: number;
  notificationThreshold: number;
  highConfidenceThreshold: number;
  weights: {
    text: number;
    category: number;
    location: number;
    time: number;
    image: number;
    ocr: number;
  };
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

export interface ScoredMatch {
  candidateId: string;
  totalScore: number;
  textScore: number;
  categoryScore: number;
  locationScore: number;
  timeScore: number;
  imageScore: number;
  ocrScore: number;
  scoreTier: MatchTier;
  explanation: MatchExplanation;
}

export function redactPrivateMatchExplanation(explanation: MatchExplanation): MatchExplanation {
  return {
    ...explanation,
    reasons: [...explanation.reasons, "Một số tín hiệu thô được ẩn theo chế độ riêng tư của bài FOUND."],
    matchedTokens: [],
    matchedImageTags: [],
    matchedOcrTokens: [],
    locationReason: "Có tín hiệu vị trí nội bộ; chi tiết chỉ dành cho chủ bài và Staff/Admin.",
    aiVisualAnalysis: explanation.aiVisualAnalysis ? {
      ...explanation.aiVisualAnalysis,
      sourceSummary: explanation.aiVisualAnalysis.sourceSummary ? {
        ...explanation.aiVisualAnalysis.sourceSummary,
        ocrText: null
      } : undefined,
      candidateSummary: explanation.aiVisualAnalysis.candidateSummary ? {
        ...explanation.aiVisualAnalysis.candidateSummary,
        ocrText: null
      } : undefined,
      ocrMatch: undefined
    } : undefined
  };
}

export const defaultMatchingConfig: MatchingConfig = {
  weakThreshold: 0.45,
  suggestionThreshold: 0.6,
  notificationThreshold: 0.75,
  highConfidenceThreshold: 0.85,
  weights: {
    text: 0.3,
    category: 0.2,
    location: 0.15,
    time: 0.1,
    image: 0.15,
    ocr: 0.1
  }
};

const stopWords = new Set([
  "bi", "can", "cua", "da", "do", "duoc", "em", "giup", "mat", "mon", "nay",
  "nhat", "roi", "tim", "toi", "trong", "vat", "va", "voi"
]);

const synonyms = new Map([
  ["airpods", "airpod"], ["earphone", "tainghe"], ["earphones", "tainghe"],
  ["headphone", "tainghe"], ["headphones", "tainghe"], ["phone", "dienthoai"],
  ["mobile", "dienthoai"], ["wallet", "vi"], ["bop", "vi"], ["card", "the"],
  ["ktx", "kytucxa"], ["alfa", "alpha"]
]);

const phraseSynonyms: Array<[RegExp, string]> = [
  [/\bdien thoai\b/g, "dienthoai"],
  [/\btai nghe\b/g, "tainghe"],
  [/\bky tuc xa\b/g, "kytucxa"],
  [/\bchia khoa\b/g, "chiakhoa"],
  [/\bthe sinh vien\b/g, "thesinhvien"],
  [/\bmay tinh xach tay\b/g, "laptop"]
];

function normalizeMatchingText(value: string) {
  return phraseSynonyms.reduce(
    (normalized, [pattern, replacement]) => normalized.replace(pattern, replacement),
    normalizeVietnameseText(value)
  );
}

function normalizeToken(value: string) {
  const token = normalizeVietnameseText(value).replace(/[^a-z0-9]/g, "");
  return synonyms.get(token) ?? token;
}

export function tokenizeMatchingText(value: string, minimumLength = 2) {
  return normalizeMatchingText(value)
    .split(/\s+/)
    .map(normalizeToken)
    .filter((token) => token.length >= minimumLength && !stopWords.has(token));
}

function tokenSet(value: string, minimumLength = 2) {
  return new Set(tokenizeMatchingText(value, minimumLength));
}

function overlap(leftText: string, rightText: string, minimumLength = 2) {
  const left = tokenSet(leftText, minimumLength);
  const right = tokenSet(rightText, minimumLength);
  if (!left.size || !right.size) return { score: 0, tokens: [] as string[] };
  const tokens = [...left].filter((token) => right.has(token));
  return { score: Math.min(1, tokens.length / Math.min(left.size, right.size)), tokens };
}

function termFrequency(tokens: string[]) {
  const values = new Map<string, number>();
  for (const token of tokens) values.set(token, (values.get(token) ?? 0) + 1);
  for (const [token, count] of values) values.set(token, count / Math.max(tokens.length, 1));
  return values;
}

function tfidfVectors(documents: string[]) {
  const tokenized = documents.map((document) => tokenizeMatchingText(document));
  const documentFrequency = new Map<string, number>();
  for (const tokens of tokenized) {
    for (const token of new Set(tokens)) {
      documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
    }
  }
  return tokenized.map((tokens) => {
    const vector = new Map<string, number>();
    for (const [token, frequency] of termFrequency(tokens)) {
      const inverseFrequency = Math.log((documents.length + 1) / ((documentFrequency.get(token) ?? 0) + 1)) + 1;
      vector.set(token, frequency * inverseFrequency);
    }
    return vector;
  });
}

function cosine(left: Map<string, number>, right: Map<string, number>) {
  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;
  for (const value of left.values()) leftMagnitude += value * value;
  for (const value of right.values()) rightMagnitude += value * value;
  for (const [token, value] of left) dot += value * (right.get(token) ?? 0);
  const denominator = Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude);
  return denominator ? dot / denominator : 0;
}

function categorySimilarity(left: MatchCandidate, right: MatchCandidate) {
  if (!left.categoryId || !right.categoryId) return { score: 0, reason: "Chưa đủ thông tin danh mục" };
  if (left.categoryId === right.categoryId) return { score: 1, reason: "Trùng danh mục cụ thể" };
  if (
    (left.parentCategoryId && left.parentCategoryId === right.parentCategoryId)
    || left.parentCategoryId === right.categoryId
    || right.parentCategoryId === left.categoryId
  ) {
    return { score: 0.65, reason: "Cùng nhóm danh mục" };
  }
  return { score: 0, reason: "Khác nhóm danh mục" };
}

function sameNormalizedValue(left: string | null, right: string | null) {
  return Boolean(left && right && normalizeVietnameseText(left) === normalizeVietnameseText(right));
}

interface SingleLocation {
  areaId: string | null;
  buildingId: string | null;
  roomText: string | null;
  customLocation: string | null;
  isTransit?: boolean;
}

function singleLocationSimilarity(left: SingleLocation, right: SingleLocation) {
  if (sameNormalizedValue(left.roomText, right.roomText)) {
    const isTransit = left.isTransit || right.isTransit;
    return {
      score: 1,
      reason: isTransit ? `Trùng khớp địa điểm trong lộ trình: ${left.roomText}` : `Trùng vị trí chi tiết: ${left.roomText}`
    };
  }
  if (sameNormalizedValue(left.customLocation, right.customLocation)) {
    const isTransit = left.isTransit || right.isTransit;
    return {
      score: 0.9,
      reason: isTransit ? `Trùng mô tả vị trí trong lộ trình: ${left.customLocation}` : `Trùng mô tả vị trí: ${left.customLocation}`
    };
  }
  if (left.buildingId && left.buildingId === right.buildingId) {
    const isTransit = left.isTransit || right.isTransit;
    return {
      score: 0.75,
      reason: isTransit ? "Cùng tòa nhà trong lộ trình di chuyển" : "Cùng tòa nhà"
    };
  }
  if (left.areaId && left.areaId === right.areaId) {
    const isTransit = left.isTransit || right.isTransit;
    return {
      score: 0.45,
      reason: isTransit ? "Cùng khu vực campus trong lộ trình di chuyển" : "Cùng khu vực campus"
    };
  }
  return { score: 0, reason: "Chưa tìm thấy điểm chung về vị trí" };
}

function extractLocations(candidate: MatchCandidate): SingleLocation[] {
  const result: SingleLocation[] = [];
  if (candidate.areaId || candidate.buildingId || candidate.roomText || candidate.customLocation) {
    result.push({
      areaId: candidate.areaId,
      buildingId: candidate.buildingId,
      roomText: candidate.roomText,
      customLocation: candidate.customLocation,
      isTransit: false
    });
  }
  if (candidate.transitLocations && candidate.transitLocations.length > 0) {
    for (const t of candidate.transitLocations) {
      if (t.areaId || t.buildingId || t.roomText || t.customLocation) {
        result.push({
          areaId: t.areaId,
          buildingId: t.buildingId,
          roomText: t.roomText,
          customLocation: t.customLocation,
          isTransit: true
        });
      }
    }
  }
  return result;
}

function locationSimilarity(left: MatchCandidate, right: MatchCandidate) {
  const leftLocations = extractLocations(left);
  const rightLocations = extractLocations(right);
  if (!leftLocations.length || !rightLocations.length) {
    return { score: 0, reason: "Chưa tìm thấy điểm chung về vị trí" };
  }

  let bestResult = { score: 0, reason: "Chưa tìm thấy điểm chung về vị trí" };
  for (const l of leftLocations) {
    for (const r of rightLocations) {
      const match = singleLocationSimilarity(l, r);
      if (match.score > bestResult.score) {
        bestResult = match;
        if (bestResult.score === 1) break;
      }
    }
    if (bestResult.score === 1) break;
  }
  return bestResult;
}

function parseCandidateTimeRange(candidate: MatchCandidate): { start: number; end: number } | null {
  if (!candidate.lostFoundAt) return null;
  const start = Date.parse(candidate.lostFoundAt);
  if (!Number.isFinite(start)) return null;
  let end = start;
  if (candidate.lostFoundEndAt) {
    const parsedEnd = Date.parse(candidate.lostFoundEndAt);
    if (Number.isFinite(parsedEnd) && parsedEnd >= start) {
      end = parsedEnd;
    }
  }
  return { start, end };
}

function temporalSimilarity(left: MatchCandidate, right: MatchCandidate) {
  const leftRange = parseCandidateTimeRange(left);
  const rightRange = parseCandidateTimeRange(right);
  if (!leftRange || !rightRange) return { score: 0, daysDiff: null as number | null };

  const overlaps = leftRange.start <= rightRange.end && rightRange.start <= leftRange.end;
  if (overlaps) {
    return { score: 1, daysDiff: 0 };
  }

  const diffMs = leftRange.start > rightRange.end
    ? leftRange.start - rightRange.end
    : rightRange.start - leftRange.end;
  const daysDiff = diffMs / 86_400_000;

  if (daysDiff <= 1) return { score: 1, daysDiff };
  if (daysDiff <= 3) return { score: 0.85, daysDiff };
  if (daysDiff <= 7) return { score: 0.65, daysDiff };
  if (daysDiff <= 14) return { score: 0.45, daysDiff };
  if (daysDiff <= 30) return { score: 0.25, daysDiff };
  return { score: 0, daysDiff };
}

function clamp(value: number) {
  return Number(Math.max(0, Math.min(1, value)).toFixed(4));
}

function normalizeWeights(weights: MatchingConfig["weights"]) {
  const total = Object.values(weights).reduce((sum, value) => sum + Math.max(0, value), 0) || 1;
  return Object.fromEntries(Object.entries(weights).map(([key, value]) => [key, Math.max(0, value) / total])) as MatchingConfig["weights"];
}

function tierForScore(score: number, config: MatchingConfig): MatchTier {
  if (score >= config.highConfidenceThreshold) return "HIGH_CONFIDENCE";
  if (score >= config.notificationThreshold) return "NOTIFY";
  if (score >= config.suggestionThreshold) return "SUGGESTION";
  return "WEAK";
}

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function applyFalsePositiveCaps(input: {
  score: number;
  categoryScore: number;
  locationScore: number;
  daysDiff: number | null;
  textScore: number;
  imageScore: number;
  ocrScore: number;
}) {
  let score = input.score;
  const penalties: string[] = [];
  const strongPrivateSignal = input.ocrScore >= 0.5 || input.imageScore >= 0.7 || input.textScore >= 0.75;
  if (input.categoryScore === 0 && !strongPrivateSignal && score > 0.55) {
    score = 0.55;
    penalties.push("Khác nhóm danh mục và chưa có tín hiệu riêng đủ mạnh: điểm tối đa 55%.");
  } else if (input.categoryScore === 0 && score > 0.69) {
    score = 0.69;
    penalties.push("Khác nhóm danh mục: điểm tối đa 69%.");
  }
  if (input.daysDiff !== null && input.daysDiff > 30 && input.ocrScore < 0.5 && score > 0.59) {
    score = 0.59;
    penalties.push("Lệch thời gian trên 30 ngày và OCR không mạnh: điểm tối đa 59%.");
  }
  if (!input.locationScore && input.textScore < 0.35 && input.imageScore < 0.35 && input.ocrScore < 0.35 && score > 0.6) {
    score = 0.6;
    penalties.push("Vị trí khác và các tín hiệu mô tả/ảnh/OCR còn yếu: điểm tối đa 60%.");
  }
  return { score: clamp(score), penalties };
}

function dotProduct(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

function vectorSimilarity(left: MatchCandidate, right: MatchCandidate) {
  if (
    !left.imageEmbedding || !right.imageEmbedding
    || left.imageEmbedding.length === 0 || right.imageEmbedding.length === 0
  ) {
    return { score: null as number | null, reason: "Chưa có vector ảnh DINOv2 cho cả hai bài" };
  }
  const dot = dotProduct(left.imageEmbedding, right.imageEmbedding);
  const score = clamp(Math.max(0, dot));
  return { score, reason: `Vector thị giác DINOv2 ${percent(score)}` };
}

export function extractAiFeatureSummary(candidate: MatchCandidate): AiFeatureSummary {
  const combined = `${candidate.imageText} ${candidate.title} ${candidate.text}`.toLowerCase();

  // 1. Phân tích màu sắc
  let color: string | null = null;
  const colors = [
    { pattern: /màu trắng|mau trang|\bwhite\b/i, name: "Màu trắng" },
    { pattern: /màu đen|mau den|\bblack\b/i, name: "Màu đen" },
    { pattern: /màu xám|màu bạc|mau xam|mau bac|\bgrey\b|\bgray\b|\bsilver\b/i, name: "Màu xám / bạc" },
    { pattern: /màu đỏ|mau do|\bred\b/i, name: "Màu đỏ" },
    { pattern: /màu xanh dương|xanh navy|mau xanh duong|\bblue\b/i, name: "Màu xanh dương" },
    { pattern: /màu xanh lá|mau xanh la|\bgreen\b/i, name: "Màu xanh lá" },
    { pattern: /màu vàng|mau vang|\byellow\b/i, name: "Màu vàng" },
    { pattern: /màu cam|mau cam|\borange\b/i, name: "Màu cam" },
    { pattern: /màu tím|màu hồng|mau tim|mau hong|\bpink\b|\bpurple\b/i, name: "Màu hồng / tím" },
    { pattern: /màu hỗn hợp|mau hon hop/i, name: "Màu phối hợp" }
  ];
  for (const c of colors) {
    if (c.pattern.test(candidate.imageText) || c.pattern.test(combined)) {
      color = c.name;
      break;
    }
  }

  // 2. Phân tích tình trạng bề mặt & vết xước
  let condition: string | null = null;
  if (/trầy xước nhiều|tray xuoc nhieu|dấu hiệu cũ|dau hieu cu/i.test(candidate.imageText) || /trầy xước nhiều|cũ kỹ/i.test(combined)) {
    condition = "Bề mặt trầy xước nhiều / có dấu hiệu cũ";
  } else if (/vết xước nhẹ|vet xuoc nhe|hoa văn|hoa van/i.test(candidate.imageText) || /vết xước|xước nhẹ|trầy nhẹ/i.test(combined)) {
    condition = "Có vết xước nhẹ hoặc hoa văn bề mặt";
  } else if (/bề mặt nhẵn|be mat nhan|còn mới|con moi/i.test(candidate.imageText) || /mới|nguyên vẹn|còn mới/i.test(combined)) {
    condition = "Bề mặt nhẵn, tình trạng còn khá mới";
  } else if (candidate.imageEmbedding) {
    condition = "Bề mặt nhẵn, tình trạng còn khá mới";
  }

  // 3. Phân tích OCR
  const ocrText = candidate.ocrText.trim() || null;
  const rawTags = candidate.imageText.split(/\s+/).filter((t) => t.length > 2);

  return {
    color,
    condition,
    ocrText,
    tags: [...new Set(rawTags)].slice(0, 10)
  };
}

export function scoreMatchCandidates(
  source: MatchCandidate,
  candidates: MatchCandidate[],
  config: MatchingConfig = defaultMatchingConfig
): ScoredMatch[] {
  if (!candidates.length) return [];
  const weights = normalizeWeights(config.weights);
  const vectors = tfidfVectors([source.text, ...candidates.map((candidate) => candidate.text)]);

  return candidates.map((candidate, index) => {
    const textOverlap = overlap(source.text, candidate.text);
    const imageOverlap = overlap(source.imageText, candidate.imageText);
    const ocrOverlap = overlap(source.ocrText, candidate.ocrText, 3);
    const category = categorySimilarity(source, candidate);
    const location = locationSimilarity(source, candidate);
    const temporal = temporalSimilarity(source, candidate);
    const vectorSim = vectorSimilarity(source, candidate);
    const textScore = clamp(Math.max(cosine(vectors[0], vectors[index + 1]), textOverlap.score));
    const categoryScore = clamp(category.score);
    const locationScore = clamp(location.score);
    const timeScore = clamp(temporal.score);
    const imageScore = vectorSim.score !== null ? vectorSim.score : clamp(imageOverlap.score);
    const ocrScore = clamp(ocrOverlap.score);
    const baseWeightedScore = (
      weights.text * textScore
      + weights.category * categoryScore
      + weights.location * locationScore
      + weights.time * timeScore
      + weights.image * imageScore
      + weights.ocr * ocrScore
    );
    // Khi cả 2 bài đều có ảnh trích xuất vector DINOv2: kết hợp 60% Visual Vector + 40% Dữ liệu & Ngữ cảnh người dùng
    const hasVector = vectorSim.score !== null;
    const vectorScore = hasVector ? vectorSim.score : null;
    const vectorWeight = hasVector ? 0.60 : 0.0;
    const vectorContribution = hasVector ? Math.round(vectorSim.score! * 0.60 * 100) / 100 : 0;

    // Ngữ cảnh người dùng (40%): chuẩn hóa từ 5 tín hiệu Text, Danh mục, Vị trí, Thời gian, OCR
    const contextWeightsSum = weights.text + weights.category + weights.location + weights.time + weights.ocr || 1;
    const userContextScore = clamp(
      (weights.text * textScore
      + weights.category * categoryScore
      + weights.location * locationScore
      + weights.time * timeScore
      + weights.ocr * ocrScore) / contextWeightsSum
    );
    const contextScore = hasVector ? userContextScore : baseWeightedScore;
    const contextWeight = hasVector ? 0.40 : 1.0;
    const contextContribution = hasVector ? Math.round(contextScore * 0.40 * 100) / 100 : baseWeightedScore;

    const weightedScore = hasVector
      ? clamp(vectorContribution + contextContribution)
      : baseWeightedScore;
    const capped = applyFalsePositiveCaps({
      score: weightedScore,
      categoryScore,
      locationScore,
      daysDiff: temporal.daysDiff,
      textScore,
      imageScore,
      ocrScore
    });
    const scoreTier = tierForScore(capped.score, config);

    const sourceAi = extractAiFeatureSummary(source);
    const candidateAi = extractAiFeatureSummary(candidate);
    const colorMatched = Boolean(sourceAi.color && candidateAi.color && sourceAi.color === candidateAi.color);
    const conditionMatched = Boolean(sourceAi.condition && candidateAi.condition && sourceAi.condition === candidateAi.condition);
    const commonOcrTokens = ocrOverlap.tokens;

    const reasons = [
      hasVector
        ? `Vector thị giác DINOv2 ${percent(vectorSim.score!)} (Trọng số 60% -> đóng góp ${percent(vectorContribution)})`
        : `Mô hình AI Thị giác: Chưa có vector ảnh (đang dùng 100% ngữ cảnh)`,
      `Dữ liệu & Ngữ cảnh người dùng: ${percent(contextScore)} (Trọng số ${hasVector ? "40%" : "100%"} -> đóng góp ${percent(contextContribution)})`,
      `Mô tả ${percent(textScore)}`,
      `Danh mục ${percent(categoryScore)}`,
      `Vị trí ${percent(locationScore)}`,
      `Thời gian ${percent(timeScore)}`,
      `OCR/chữ nhìn thấy ${percent(ocrScore)}`
    ];

    const summary = hasVector
      ? `Hai bài có mức tương đồng ${percent(capped.score)} (kết hợp 60% vector thị giác DINOv2 và 40% dữ liệu ngữ cảnh người dùng). Đây là gợi ý hỗ trợ, không phải kết luận quyền sở hữu.`
      : `Hai bài có mức tương đồng ${percent(capped.score)}. Đây là gợi ý hỗ trợ, không phải kết luận quyền sở hữu.`;

    return {
      candidateId: candidate.id,
      totalScore: capped.score,
      textScore,
      categoryScore,
      locationScore,
      timeScore,
      imageScore,
      ocrScore,
      scoreTier,
      explanation: {
        tier: scoreTier,
        summary,
        reasons,
        matchedTokens: textOverlap.tokens.slice(0, 12),
        matchedImageTags: imageOverlap.tokens.slice(0, 12),
        matchedOcrTokens: ocrOverlap.tokens.slice(0, 12),
        locationReason: location.reason,
        categoryReason: category.reason,
        daysDiff: temporal.daysDiff === null ? null : Number(temporal.daysDiff.toFixed(2)),
        penalties: capped.penalties,
        breakdown: {
          vectorScore,
          vectorWeight,
          vectorContribution,
          contextScore: Math.round(contextScore * 100) / 100,
          contextWeight,
          contextContribution,
          hasVector
        },
        aiVisualAnalysis: {
          hasImageAnalysis: Boolean(sourceAi.color || candidateAi.color || sourceAi.condition || candidateAi.condition || hasVector),
          sourceSummary: sourceAi,
          candidateSummary: candidateAi,
          colorMatch: {
            matched: colorMatched,
            sourceColor: sourceAi.color ?? undefined,
            candidateColor: candidateAi.color ?? undefined
          },
          conditionMatch: {
            sourceCondition: sourceAi.condition ?? undefined,
            candidateCondition: candidateAi.condition ?? undefined
          },
          ocrMatch: {
            matched: commonOcrTokens.length > 0,
            sourceOcr: sourceAi.ocrText ?? undefined,
            candidateOcr: candidateAi.ocrText ?? undefined,
            commonTokens: commonOcrTokens
          }
        }
      }
    };
  }).sort((left, right) => right.totalScore - left.totalScore);
}
