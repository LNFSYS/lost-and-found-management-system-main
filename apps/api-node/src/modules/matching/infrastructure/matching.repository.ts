import type { MatchingRefreshJob, MatchingRepository, UnnotifiedMatch } from "../application/matching.repository.port.js";
import { AppError } from "../../../shared/domain/app-error.js";

export type { MatchingRepository } from "../application/matching.repository.port.js";

import type { TransactionContext } from "../../../shared/application/transaction.js";

import { sqlExecutor, type SqlExecutor, type SqlTransactionRunner } from "../../../shared/infrastructure/transaction-context.js";

import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";

import { id } from "../../../shared/infrastructure/security.js";

import type {
  CandidateTransitLocation,
  MatchCandidate,
  MatchExplanation,
  MatchTier,
  ScoredMatch
} from "../domain/matching.engine.js";

interface MatchCandidateRow extends RowDataPacket {
  id: string;
  user_id: string;
  type: "LOST" | "FOUND";
  status: "OPEN" | "MATCHED";
  visibility_mode: "PUBLIC" | "PRIVATE_DETAILS";
  title: string;
  title_normalized: string;
  description_normalized: string;
  category_id: string | null;
  category_name?: string | null;
  parent_category_id: string | null;
  area_id: string | null;
  building_id: string | null;
  room_text: string | null;
  custom_location: string | null;
  lost_found_at: Date | string | null;
  lost_found_end_at: Date | string | null;
  image_tag_text: string | null;
  ocr_tag_text: string | null;
  image_embedding?: unknown;
}

interface MatchResultRow extends RowDataPacket {
  id: string;
  lost_post_id: string;
  found_post_id: string;
  total_score: number;
  text_score: number;
  category_score: number;
  location_score: number;
  time_score: number;
  image_score: number;
  ocr_score: number;
  score_tier: MatchTier;
  matcher_version: string;
  explanation_json: string | Buffer | MatchExplanation | null;
  is_notified: number;
  created_at: Date | string;
  updated_at: Date | string;
  feedback_id?: string | null;
  feedback_user_id?: string | null;
  feedback_source_post_id?: string | null;
  feedback_label?: "USEFUL" | "IRRELEVANT" | "INCORRECT" | null;
  feedback_note?: string | null;
  feedback_correlation_key?: string | null;
  feedback_created_at?: Date | string | null;
  feedback_updated_at?: Date | string | null;
}

interface FeedbackRow extends RowDataPacket {
  id: string; match_id: string; user_id: string; source_post_id: string;
  label: "USEFUL" | "IRRELEVANT" | "INCORRECT"; note: string | null; correlation_key: string;
  created_at: Date | string; updated_at: Date | string;
}
interface DismissalRow extends RowDataPacket { id: string; correlation_key: string; reason: string | null; created_at: Date | string; }
interface RefreshJobRow extends RowDataPacket { post_id: string; requested_version: number; correlation_key: string | null; }
const maxRefreshAttempts = 5;
const currentLeaseWhere = "post_id = ? AND status = 'PROCESSING' AND lease_token = ? AND lease_expires_at > UTC_TIMESTAMP(6)";

interface ConfigRow extends RowDataPacket {
  config_value: string;
}

interface MatchSummaryRow extends RowDataPacket {
  post_id: string;
  candidate_count: number | string;
  suggestion_count: number | string;
  top_score: number | null;
  top_tier: MatchTier | null;
  last_calculated_at: Date | string | null;
}

function iso(value: Date | string | null) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function parseExplanation(value: MatchResultRow["explanation_json"]): MatchExplanation | null {
  if (!value) return null;
  if (typeof value === "object" && !Buffer.isBuffer(value)) return value;
  try {
    return JSON.parse(Buffer.isBuffer(value) ? value.toString("utf8") : value) as MatchExplanation;
  } catch {
    return null;
  }
}

function parseEmbedding(value: unknown): number[] | null {
  if (!value) return null;
  if (Array.isArray(value)) return value as number[];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

interface CandidateTransitRow extends RowDataPacket {
  post_id: string;
  area_id: string | null;
  building_id: string | null;
  room_text: string | null;
  custom_location: string | null;
  time_estimate_text: string | null;
}

function mapCandidate(row: MatchCandidateRow, transitLocations: CandidateTransitLocation[] = []): MatchCandidate {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    status: row.status,
    visibilityMode: row.visibility_mode,
    title: row.title,
    text: `${row.title_normalized} ${row.description_normalized} ${row.room_text ?? ""} ${row.custom_location ?? ""}`.trim(),
    imageText: row.image_tag_text ?? "",
    ocrText: row.ocr_tag_text ?? "",
    categoryId: row.category_id,
    categoryName: row.category_name ?? null,
    parentCategoryId: row.parent_category_id,
    areaId: row.area_id,
    buildingId: row.building_id,
    roomText: row.room_text,
    customLocation: row.custom_location,
    lostFoundAt: iso(row.lost_found_at),
    lostFoundEndAt: iso(row.lost_found_end_at),
    transitLocations,
    imageEmbedding: parseEmbedding(row.image_embedding)
  };
}

function mapResult(row: MatchResultRow) {
  return {
    id: row.id,
    lostPostId: row.lost_post_id,
    foundPostId: row.found_post_id,
    totalScore: Number(row.total_score),
    textScore: Number(row.text_score),
    categoryScore: Number(row.category_score),
    locationScore: Number(row.location_score),
    timeScore: Number(row.time_score),
    imageScore: Number(row.image_score ?? 0),
    ocrScore: Number(row.ocr_score ?? 0),
    scoreTier: row.score_tier,
    matcherVersion: row.matcher_version,
    explanation: parseExplanation(row.explanation_json),
    isNotified: row.is_notified === 1,
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
    feedback: row.feedback_id ? {
      id: row.feedback_id,
      matchId: row.id,
      userId: row.feedback_user_id!,
      sourcePostId: row.feedback_source_post_id!,
      value: row.feedback_label!,
      note: row.feedback_note ?? null,
      correlationKey: row.feedback_correlation_key!,
      createdAt: iso(row.feedback_created_at ?? null)!,
      updatedAt: iso(row.feedback_updated_at ?? null)!
    } : null
  };
}

function mapFeedback(row: FeedbackRow) {
  return { id: row.id, matchId: row.match_id, userId: row.user_id, sourcePostId: row.source_post_id, value: row.label, note: row.note, correlationKey: row.correlation_key, createdAt: iso(row.created_at)!, updatedAt: iso(row.updated_at)! };
}

const candidateSelect = `SELECT
  p.id, p.user_id, p.type, p.status, p.visibility_mode, p.title,
  p.title_normalized, p.description_normalized, p.category_id,
  c.name AS category_name,
  c.parent_id AS parent_category_id, p.area_id, p.building_id,
  p.room_text, p.custom_location, p.lost_found_at, p.lost_found_end_at,
  p.image_embedding,
  tags.image_tag_text, tags.ocr_tag_text
FROM posts p
LEFT JOIN item_categories c ON c.id = p.category_id
LEFT JOIN (
  SELECT post_id,
    GROUP_CONCAT(CASE WHEN source IN ('VISION_LABEL', 'VISION_OBJECT', 'MANUAL') THEN tag END SEPARATOR ' ') AS image_tag_text,
    GROUP_CONCAT(CASE WHEN source = 'OCR' THEN tag END SEPARATOR ' ') AS ocr_tag_text
  FROM ai_tags
  GROUP BY post_id
) tags ON tags.post_id = p.id`;

const resultSelect = `SELECT mr.id, mr.lost_post_id, mr.found_post_id, mr.total_score, mr.text_score,
  mr.category_score, mr.location_score, mr.time_score, mr.image_score, mr.ocr_score,
  mr.score_tier, mr.matcher_version, mr.explanation_json, mr.is_notified, mr.created_at, mr.updated_at
FROM match_results mr`;

const activeMatchJoin = `INNER JOIN posts lost_post ON lost_post.id = mr.lost_post_id
INNER JOIN posts found_post ON found_post.id = mr.found_post_id`;

const activeMatchWhere = `lost_post.deleted_at IS NULL
  AND found_post.deleted_at IS NULL
  AND lost_post.status IN ('OPEN', 'MATCHED')
  AND found_post.status IN ('OPEN', 'MATCHED')`;

async function upsertResult(connection: PoolConnection | TransactionContext, source: MatchCandidate, match: ScoredMatch) {
  const lostPostId = source.type === "LOST" ? source.id : match.candidateId;
  const foundPostId = source.type === "FOUND" ? source.id : match.candidateId;
  await sqlExecutor(connection).execute(
    `INSERT INTO match_results (
      id, lost_post_id, found_post_id, total_score, text_score, category_score,
      location_score, time_score, image_score, ocr_score, score_tier,
      matcher_version, explanation_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rule-v2-explainable', ?)
    ON DUPLICATE KEY UPDATE
      total_score = VALUES(total_score), text_score = VALUES(text_score),
      category_score = VALUES(category_score), location_score = VALUES(location_score),
      time_score = VALUES(time_score), image_score = VALUES(image_score),
      ocr_score = VALUES(ocr_score), score_tier = VALUES(score_tier),
      matcher_version = VALUES(matcher_version), explanation_json = VALUES(explanation_json),
      updated_at = UTC_TIMESTAMP()`,
    [
      id(), lostPostId, foundPostId, match.totalScore, match.textScore,
      match.categoryScore, match.locationScore, match.timeScore,
      match.imageScore, match.ocrScore, match.scoreTier,
      JSON.stringify(match.explanation)
    ]
  );
}

export function createMatchingRepository(pool: SqlExecutor, withTransaction: SqlTransactionRunner) {

  async function loadCandidateTransitLocations(postIds: string[]) {
    if (!postIds.length) return new Map<string, CandidateTransitLocation[]>();
    const placeholders = postIds.map(() => "?").join(", ");
    const [rows] = await pool.execute<CandidateTransitRow[]>(
      `SELECT post_id, area_id, building_id, room_text, custom_location, time_estimate_text
       FROM post_transit_locations
       WHERE post_id IN (${placeholders})
       ORDER BY post_id, sort_order`,
      postIds
    );
    const byPost = new Map<string, CandidateTransitLocation[]>();
    for (const row of rows) {
      const loc: CandidateTransitLocation = {
        areaId: row.area_id,
        buildingId: row.building_id,
        roomText: row.room_text,
        customLocation: row.custom_location,
        timeEstimateText: row.time_estimate_text
      };
      byPost.set(row.post_id, [...(byPost.get(row.post_id) ?? []), loc]);
    }
    return byPost;
  }

  const matchingRepository = {
    async getConfigNumber(key: string, fallback: number) {
      const [rows] = await pool.execute<ConfigRow[]>(
        "SELECT config_value FROM config_entries WHERE config_key = ? LIMIT 1",
        [key]
      );
      const value = Number(rows[0]?.config_value);
      return Number.isFinite(value) ? value : fallback;
    },

    async findCandidate(postId: string) {
      const [rows] = await pool.execute<MatchCandidateRow[]>(
        `${candidateSelect}
       WHERE p.id = ? AND p.deleted_at IS NULL AND p.status IN ('OPEN', 'MATCHED')
       LIMIT 1`,
        [postId]
      );
      if (!rows[0]) return null;
      const transits = await loadCandidateTransitLocations([postId]);
      return mapCandidate(rows[0], transits.get(postId) ?? []);
    },

    async listOppositeCandidates(source: MatchCandidate, candidateLimit: number, candidateWindowDays: number) {
      const oppositeType = source.type === "LOST" ? "FOUND" : "LOST";
      const limit = Math.max(20, Math.min(2_000, Math.trunc(candidateLimit)));
      const windowDays = Math.max(1, Math.min(365, Math.trunc(candidateWindowDays)));
      const [rows] = await pool.execute<MatchCandidateRow[]>(
        `${candidateSelect}
       WHERE p.type = ?
         AND p.id <> ?
         AND p.deleted_at IS NULL
         AND p.status IN ('OPEN', 'MATCHED')
         AND (
           p.category_id = ? OR c.parent_id = ? OR p.area_id = ? OR p.building_id = ?
           OR (p.lost_found_at IS NOT NULL AND ? IS NOT NULL AND ABS(DATEDIFF(p.lost_found_at, ?)) <= ?)
           OR EXISTS (
             SELECT 1 FROM post_transit_locations ptl
             WHERE (ptl.post_id = p.id AND (ptl.building_id = ? OR ptl.area_id = ?))
                OR (ptl.post_id = ? AND (ptl.building_id = p.building_id OR ptl.area_id = p.area_id))
           )
         )
         AND (
           (p.lost_found_at IS NOT NULL AND ? IS NOT NULL AND ABS(DATEDIFF(p.lost_found_at, ?)) <= ?)
           OR (p.created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY))
         )
       ORDER BY
         (p.category_id = ?) DESC,
         (c.parent_id = ?) DESC,
         (p.building_id = ?) DESC,
         COALESCE(ABS(TIMESTAMPDIFF(HOUR, p.lost_found_at, ?)), 999999999) ASC,
         p.created_at DESC
       LIMIT ${limit}`,
        [
          oppositeType, source.id,
          source.categoryId, source.parentCategoryId, source.areaId, source.buildingId,
          source.lostFoundAt, source.lostFoundAt, windowDays,
          source.buildingId, source.areaId, source.id,
          source.lostFoundAt, source.lostFoundAt, windowDays, windowDays,
          source.categoryId, source.parentCategoryId, source.buildingId,
          source.lostFoundAt
        ]
      );
      const transits = await loadCandidateTransitLocations(rows.map((row) => row.id));
      return rows.map((row) => mapCandidate(row, transits.get(row.id) ?? []));
    },

    async persistForSource(source: MatchCandidate, matches: ScoredMatch[], job?: MatchingRefreshJob) {
      return withTransaction(async (connection) => {
        if (job) {
          const [leases] = await connection.execute<RowDataPacket[]>(`SELECT post_id FROM matching_jobs WHERE ${currentLeaseWhere} FOR UPDATE`, [job.postId, job.leaseToken]);
          if (!leases.length) return false;
          const [posts] = await connection.execute<RowDataPacket[]>("SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL AND status IN ('OPEN', 'MATCHED') FOR UPDATE", [source.id]);
          if (!posts.length) return false;
        }
        await sqlExecutor(connection).execute(
          `UPDATE match_results
         SET total_score = 0, text_score = 0, category_score = 0, location_score = 0,
             time_score = 0, image_score = 0, ocr_score = 0, score_tier = 'WEAK',
             matcher_version = 'rule-v2-explainable',
             explanation_json = JSON_OBJECT(
               'tier', 'WEAK',
               'summary', 'Kết quả cũ không còn nằm trong lượt đối chiếu hiện tại.',
               'reasons', JSON_ARRAY(),
               'matchedTokens', JSON_ARRAY(),
               'matchedImageTags', JSON_ARRAY(),
               'matchedOcrTokens', JSON_ARRAY(),
               'locationReason', '',
               'categoryReason', '',
               'daysDiff', NULL,
               'penalties', JSON_ARRAY('Kết quả đã được tính lại.')
             ),
             updated_at = UTC_TIMESTAMP()
           WHERE (lost_post_id = ? OR found_post_id = ?)
             AND lost_post_id IN (SELECT id FROM posts WHERE type = 'LOST' AND status IN ('OPEN','MATCHED') AND deleted_at IS NULL)
             AND found_post_id IN (SELECT id FROM posts WHERE type = 'FOUND' AND status IN ('OPEN','MATCHED') AND deleted_at IS NULL)`,
          [source.id, source.id]
        );
        for (const match of matches) await upsertResult(connection, source, match);
        return true;
      });
    },

    async lockUnnotifiedMatches(postId: string, minimumScore: number, transaction: TransactionContext): Promise<UnnotifiedMatch[]> {
      const [rows] = await sqlExecutor(transaction).execute<RowDataPacket[]>(
        `SELECT mr.id, mr.lost_post_id, mr.found_post_id,
          lost_post.user_id AS lost_user_id, found_post.user_id AS found_user_id,
          EXISTS(SELECT 1 FROM match_suggestion_dismissals d WHERE d.match_id = mr.id
            AND d.user_id = lost_post.user_id AND d.source_post_id = lost_post.id) AS lost_dismissed,
          EXISTS(SELECT 1 FROM match_suggestion_dismissals d WHERE d.match_id = mr.id
            AND d.user_id = found_post.user_id AND d.source_post_id = found_post.id) AS found_dismissed
         FROM match_results mr ${activeMatchJoin}
         WHERE (mr.lost_post_id = ? OR mr.found_post_id = ?) AND mr.is_notified = FALSE
           AND mr.total_score >= ? AND ${activeMatchWhere}
           AND lost_post.type = 'LOST' AND found_post.type = 'FOUND'
           AND lost_post.user_id <> found_post.user_id
         ORDER BY mr.id ASC LIMIT 100 FOR UPDATE`,
        [postId, postId, minimumScore]
      );
      return rows.map(row => ({
        id: row.id, lostPostId: row.lost_post_id, foundPostId: row.found_post_id,
        lostUserId: row.lost_user_id, foundUserId: row.found_user_id,
        lostDismissed: Boolean(row.lost_dismissed), foundDismissed: Boolean(row.found_dismissed)
      }));
    },

    async markNotified(matchId: string, transaction: TransactionContext) {
      await sqlExecutor(transaction).execute("UPDATE match_results SET is_notified = TRUE WHERE id = ?", [matchId]);
    },

    async listForPost(postId: string, minimumScore: number, viewerId?: string) {
      const [rows] = await pool.execute<MatchResultRow[]>(
        `SELECT mr.id, mr.lost_post_id, mr.found_post_id, mr.total_score, mr.text_score,
          mr.category_score, mr.location_score, mr.time_score, mr.image_score, mr.ocr_score,
          mr.score_tier, mr.matcher_version, mr.explanation_json, mr.is_notified, mr.created_at, mr.updated_at,
          mf.id AS feedback_id, mf.user_id AS feedback_user_id, mf.source_post_id AS feedback_source_post_id,
          mf.label AS feedback_label, mf.note AS feedback_note, mf.correlation_key AS feedback_correlation_key,
          mf.created_at AS feedback_created_at, mf.updated_at AS feedback_updated_at
         FROM match_results mr
         LEFT JOIN match_feedback mf ON mf.match_id = mr.id AND mf.user_id = ? AND mf.source_post_id = ?
         ${activeMatchJoin}
        WHERE (mr.lost_post_id = ? OR mr.found_post_id = ?)
          AND mr.total_score >= ?
          AND lost_post.deleted_at IS NULL AND found_post.deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM match_suggestion_dismissals md WHERE md.match_id = mr.id AND md.user_id = ? AND md.source_post_id = ?)
       ORDER BY mr.total_score DESC, mr.updated_at DESC, mr.id ASC`,
        [viewerId ?? "", postId, postId, postId, minimumScore, viewerId ?? "", postId]
      );
      return rows.map(mapResult);
    },

    async findMatchForPost(matchId: string, postId: string) {
      const [rows] = await pool.execute<Array<RowDataPacket & { id: string; lost_post_id: string; found_post_id: string }>>(
        `SELECT mr.id, mr.lost_post_id, mr.found_post_id FROM match_results mr
         ${activeMatchJoin}
         WHERE mr.id = ? AND (mr.lost_post_id = ? OR mr.found_post_id = ?) AND ${activeMatchWhere} LIMIT 1`,
        [matchId, postId, postId]
      );
      const row = rows[0];
      return row ? { id: row.id, lostPostId: row.lost_post_id, foundPostId: row.found_post_id } : null;
    },

    async findFeedback(matchId: string, userId: string) {
      const [rows] = await pool.execute<FeedbackRow[]>("SELECT * FROM match_feedback WHERE match_id = ? AND user_id = ? LIMIT 1", [matchId, userId]);
      return rows[0] ? mapFeedback(rows[0]) : null;
    },

    async saveFeedback(input) {
      await pool.execute(
        `INSERT INTO match_feedback (id, match_id, user_id, source_post_id, label, note, source, correlation_key)
         VALUES (?, ?, ?, ?, ?, ?, 'USER', ?) ON DUPLICATE KEY UPDATE id = id`,
        [input.id, input.matchId, input.userId, input.sourcePostId, input.value, input.note, input.correlationKey]
      );
      const [rows] = await pool.execute<FeedbackRow[]>("SELECT * FROM match_feedback WHERE match_id = ? AND user_id = ? LIMIT 1", [input.matchId, input.userId]);
      if (!rows[0]) throw new AppError("conflict", "Correlation key already used for another match");
      return mapFeedback(rows[0]);
    },

    async findDismissal(matchId: string, userId: string, sourcePostId: string) {
      const [rows] = await pool.execute<DismissalRow[]>("SELECT id, correlation_key, reason, created_at FROM match_suggestion_dismissals WHERE match_id = ? AND user_id = ? AND source_post_id = ? LIMIT 1", [matchId, userId, sourcePostId]);
      const row = rows[0];
      return row ? { id: row.id, correlationKey: row.correlation_key, reason: row.reason, createdAt: iso(row.created_at)! } : null;
    },

    async saveDismissal(input) {
      await pool.execute(
        `INSERT INTO match_suggestion_dismissals (id, match_id, user_id, source_post_id, reason, correlation_key)
         VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id = id`,
        [input.id, input.matchId, input.userId, input.sourcePostId, input.reason, input.correlationKey]
      );
      const [rows] = await pool.execute<DismissalRow[]>("SELECT id, correlation_key, reason, created_at FROM match_suggestion_dismissals WHERE match_id = ? AND user_id = ? AND source_post_id = ? LIMIT 1", [input.matchId, input.userId, input.sourcePostId]);
      const row = rows[0];
      if (!row) throw new AppError("conflict", "Correlation key already used for another match");
      return { id: row.id, correlationKey: row.correlation_key, reason: row.reason, createdAt: iso(row.created_at)! };
    },

    async enqueueEligibleRefresh(intervalHours: number, limit: number) {
      const correlationKey = `periodic-${id()}`;
      const safeLimit = Math.max(1, Math.min(2_000, Math.trunc(limit)));
      const [result] = await pool.execute<ResultSetHeader>(
        `INSERT INTO matching_jobs (post_id, correlation_key, status, requested_version, processed_version, available_at)
         SELECT p.id, ?, 'PENDING', 1, 0, UTC_TIMESTAMP()
         FROM posts p
         LEFT JOIN matching_jobs mj ON mj.post_id = p.id
         LEFT JOIN match_results mr ON mr.lost_post_id = p.id OR mr.found_post_id = p.id
         WHERE p.deleted_at IS NULL AND p.status IN ('OPEN', 'MATCHED')
           AND (mj.post_id IS NULL OR mj.status = 'COMPLETED')
         GROUP BY p.id, p.created_at, mj.updated_at, mj.status
         HAVING GREATEST(COALESCE(MAX(mr.updated_at), p.created_at), COALESCE(mj.updated_at, p.created_at)) <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? HOUR)
         ORDER BY p.id
         LIMIT ${safeLimit}
         ON DUPLICATE KEY UPDATE
           correlation_key = IF(matching_jobs.status = 'PROCESSING', matching_jobs.correlation_key, VALUES(correlation_key)),
           requested_version = IF(matching_jobs.status = 'PROCESSING', matching_jobs.requested_version, matching_jobs.processed_version + 1),
           status = IF(matching_jobs.status = 'PROCESSING', matching_jobs.status, 'PENDING'),
           available_at = IF(matching_jobs.status = 'PROCESSING', matching_jobs.available_at, UTC_TIMESTAMP()),
           attempts = IF(matching_jobs.status = 'PROCESSING', matching_jobs.attempts, 0),
           last_error = IF(matching_jobs.status = 'PROCESSING', matching_jobs.last_error, NULL)`,
        [correlationKey, Math.max(1, Math.trunc(intervalHours))]
      );
      return result.affectedRows;
    },

    async claimRefreshJobs(limit: number, staleMinutes: number) {
      return withTransaction(async (connection) => {
        const db = sqlExecutor(connection);
        await db.execute(`UPDATE matching_jobs SET status = 'FAILED', last_error = 'POST_INELIGIBLE', locked_at = NULL, lease_token = NULL, lease_expires_at = NULL
          WHERE status IN ('PENDING', 'PROCESSING') AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.id = matching_jobs.post_id AND p.deleted_at IS NULL AND p.status IN ('OPEN', 'MATCHED'))`);
        await db.execute(`UPDATE matching_jobs SET status = IF(attempts >= ?, 'FAILED', 'PENDING'), last_error = 'LEASE_EXPIRED', locked_at = NULL, lease_token = NULL, lease_expires_at = NULL
          WHERE status = 'PROCESSING' AND (lease_expires_at <= UTC_TIMESTAMP(6) OR (lease_expires_at IS NULL AND locked_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)))`, [maxRefreshAttempts, Math.max(1, Math.trunc(staleMinutes))]);
        await db.execute("UPDATE matching_jobs SET status = 'FAILED', last_error = 'RETRY_EXHAUSTED' WHERE status = 'PENDING' AND attempts >= ?", [maxRefreshAttempts]);
        const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
        const [rows] = await db.execute<RefreshJobRow[]>(`SELECT mj.post_id, mj.requested_version, mj.correlation_key FROM matching_jobs mj INNER JOIN posts p ON p.id = mj.post_id
          WHERE mj.status = 'PENDING' AND mj.available_at <= UTC_TIMESTAMP() AND mj.attempts < ? AND p.deleted_at IS NULL AND p.status IN ('OPEN', 'MATCHED')
          ORDER BY mj.available_at, mj.post_id LIMIT ${safeLimit} FOR UPDATE SKIP LOCKED`, [maxRefreshAttempts]);
        const jobs: MatchingRefreshJob[] = [];
        for (const row of rows) {
          const leaseToken = id();
          await db.execute("UPDATE matching_jobs SET status = 'PROCESSING', locked_at = UTC_TIMESTAMP(), lease_token = ?, lease_expires_at = DATE_ADD(UTC_TIMESTAMP(6), INTERVAL ? MINUTE), attempts = attempts + 1 WHERE post_id = ?", [leaseToken, Math.max(1, Math.trunc(staleMinutes)), row.post_id]);
          jobs.push({ postId: row.post_id, requestedVersion: Number(row.requested_version), correlationKey: row.correlation_key ?? `job-${row.post_id}-${row.requested_version}`, leaseToken });
        }
        return jobs;
      });
    },

    async renewRefreshJob(job: MatchingRefreshJob, staleMinutes: number) {
      const [result] = await pool.execute<ResultSetHeader>(`UPDATE matching_jobs SET locked_at = UTC_TIMESTAMP(), lease_expires_at = DATE_ADD(UTC_TIMESTAMP(6), INTERVAL ? MINUTE)
        WHERE ${currentLeaseWhere}`, [Math.max(1, Math.trunc(staleMinutes)), job.postId, job.leaseToken]);
      return result.affectedRows === 1;
    },

    async completeRefreshJob(job: MatchingRefreshJob) {
      const [result] = await pool.execute<ResultSetHeader>(`UPDATE matching_jobs SET processed_version = GREATEST(processed_version, ?), status = IF(requested_version > ?, 'PENDING', 'COMPLETED'), attempts = 0,
        locked_at = NULL, lease_token = NULL, lease_expires_at = NULL, last_error = NULL, updated_at = UTC_TIMESTAMP() WHERE ${currentLeaseWhere}`, [job.requestedVersion, job.requestedVersion, job.postId, job.leaseToken]);
      return result.affectedRows === 1;
    },

    async failRefreshJob(job: MatchingRefreshJob, errorCode: string) {
      const [result] = await pool.execute<ResultSetHeader>(`UPDATE matching_jobs SET status = IF(attempts >= ? OR NOT EXISTS (SELECT 1 FROM posts p WHERE p.id = matching_jobs.post_id AND p.deleted_at IS NULL AND p.status IN ('OPEN', 'MATCHED')), 'FAILED', 'PENDING'),
        locked_at = NULL, lease_token = NULL, lease_expires_at = NULL, last_error = ?, available_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE), updated_at = UTC_TIMESTAMP() WHERE ${currentLeaseWhere}`, [maxRefreshAttempts, errorCode.slice(0, 1000), job.postId, job.leaseToken]);
      return result.affectedRows === 1;
    },

    async listSummaries(postIds: string[], minimumScore: number) {
      const uniqueIds = [...new Set(postIds)].filter(Boolean);
      const summaries = new Map<string, {
        candidateCount: number;
        suggestionCount: number;
        topScore: number | null;
        topTier: MatchTier | null;
        lastCalculatedAt: string | null;
      }>();
      for (const postId of uniqueIds) {
        summaries.set(postId, { candidateCount: 0, suggestionCount: 0, topScore: null, topTier: null, lastCalculatedAt: null });
      }
      if (!uniqueIds.length) return summaries;
      const placeholders = uniqueIds.map(() => "?").join(", ");
      const [rows] = await pool.execute<MatchSummaryRow[]>(
        `SELECT matched.post_id,
          COUNT(*) AS candidate_count,
          SUM(matched.total_score >= ?) AS suggestion_count,
          MAX(matched.total_score) AS top_score,
          SUBSTRING_INDEX(GROUP_CONCAT(matched.score_tier ORDER BY matched.total_score DESC), ',', 1) AS top_tier,
          MAX(matched.updated_at) AS last_calculated_at
       FROM (
         SELECT mr.lost_post_id AS post_id, mr.total_score, mr.score_tier, mr.updated_at
         FROM match_results mr
         ${activeMatchJoin}
         WHERE mr.lost_post_id IN (${placeholders})
           AND mr.total_score >= ?
           AND ${activeMatchWhere}
         UNION ALL
         SELECT mr.found_post_id AS post_id, mr.total_score, mr.score_tier, mr.updated_at
         FROM match_results mr
         ${activeMatchJoin}
         WHERE mr.found_post_id IN (${placeholders})
           AND mr.total_score >= ?
           AND ${activeMatchWhere}
       ) matched
       GROUP BY matched.post_id`,
        [minimumScore, ...uniqueIds, minimumScore, ...uniqueIds, minimumScore]
      );
      for (const row of rows) {
        summaries.set(row.post_id, {
          candidateCount: Number(row.candidate_count),
          suggestionCount: Number(row.suggestion_count),
          topScore: row.top_score === null ? null : Number(row.top_score),
          topTier: row.top_tier,
          lastCalculatedAt: iso(row.last_calculated_at)
        });
      }
      return summaries;
    },

    async replaceAnalysisTags(postId: string, input: {
      visualAttributes: string[];
      visibleText: string[];
      confidence: number;
    }, transaction?: PoolConnection | TransactionContext) {
      const visual = [...new Set(input.visualAttributes.map((value) => value.trim()).filter(Boolean))].slice(0, 12);
      const ocr = [...new Set(input.visibleText.map((value) => value.trim()).filter(Boolean))].slice(0, 12);
      const replace = async (connection: PoolConnection | TransactionContext) => {
        await sqlExecutor(connection).execute(
          "DELETE FROM ai_tags WHERE post_id = ? AND source IN ('VISION_LABEL', 'VISION_OBJECT', 'OCR')",
          [postId]
        );
        for (const tag of visual) {
          await sqlExecutor(connection).execute(
            "INSERT INTO ai_tags (id, post_id, tag, confidence, source) VALUES (?, ?, ?, ?, 'VISION_OBJECT')",
            [id(), postId, tag, input.confidence]
          );
        }
        for (const tag of ocr) {
          await sqlExecutor(connection).execute(
            "INSERT INTO ai_tags (id, post_id, tag, confidence, source) VALUES (?, ?, ?, ?, 'OCR')",
            [id(), postId, tag, input.confidence]
          );
        }
      };
      if (transaction) return replace(transaction);
      return withTransaction(replace);
    }
  } satisfies MatchingRepository;

  return matchingRepository;

}
