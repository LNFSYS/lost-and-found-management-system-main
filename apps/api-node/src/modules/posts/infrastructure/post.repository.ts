import type { MediaKind, PostMediaRecord, PostRecord, PostRepository, PostStatus, PostTransitLocationRecord, PostType, StoredMediaRecord, VisibilityMode } from "../application/post.repository.port.js";

export type { MediaKind, PostMediaRecord, PostRecord, PostRepository, PostStatus, PostTransitLocationRecord, PostType, StoredMediaRecord, VisibilityMode } from "../application/post.repository.port.js";

import type { TransactionContext } from "../../../shared/application/transaction.js";

import { sqlExecutor, type SqlExecutor } from "../../../shared/infrastructure/transaction-context.js";

import type { ResultSetHeader, RowDataPacket } from "mysql2";

import type { PoolConnection } from "mysql2/promise";

import { normalizeVietnameseText } from "../../../shared/domain/text.js";

import type { ListOwnPostsQuery, ListPostsQuery } from "../application/post.dto.js";

import type { PostReadScope } from "../domain/post-access.js";

type SqlValue = string | number | Date | null;

type Queryable = Pick<PoolConnection, "execute"> | TransactionContext;

interface LockedPostRow extends RowDataPacket {
  id: string;
  status: PostStatus;
}

interface PostRow extends RowDataPacket {
  id: string;
  user_id: string;
  owner_name: string;
  type: PostType;
  status: PostStatus;
  visibility_mode: VisibilityMode;
  title: string;
  description: string;
  category_id: string | null;
  category_name: string | null;
  category_icon: string | null;
  area_id: string | null;
  area_name: string | null;
  building_id: string | null;
  building_name: string | null;
  room_text: string | null;
  custom_location: string | null;
  contact_info: string | null;
  lost_found_at: Date | string | null;
  lost_found_end_at: Date | string | null;
  handover_point_id: string | null;
  handover_point_name: string | null;
  handover_point_address: string | null;
  expires_at: Date | string | null;
  resolved_at: Date | string | null;
  view_count: number;
  created_at: Date | string;
  updated_at: Date | string;
  deleted_at: Date | string | null;
}

interface MediaRow extends RowDataPacket {
  id: string;
  post_id: string;
  media_kind: MediaKind;
  resource_type: string;
  format: string | null;
  bytes: number | null;
  sort_order: number;
  created_at: Date | string;
  is_ai_generated: number;
}

interface StoredMediaRow extends MediaRow {
  secure_url: string;
  public_id: string;
  owner_id: string;
  post_status: PostStatus;
  post_visibility_mode: VisibilityMode;
  post_deleted_at: Date | string | null;
}

interface CountRow extends RowDataPacket {
  total: number | string;
}

interface IdRow extends RowDataPacket {
  id: string;
}

interface BuildingRefRow extends RowDataPacket {
  id: string;
  area_id: string;
}

interface CatalogRow extends RowDataPacket {
  id: string;
  name: string;
  parent_id?: string | null;
  area_id?: string;
  address?: string;
  opening_hours?: string | null;
}

interface TransitRow extends RowDataPacket {
  id: string;
  post_id: string;
  area_id: string | null;
  area_name?: string | null;
  building_id: string | null;
  building_name?: string | null;
  room_text: string | null;
  custom_location: string | null;
  time_estimate_text: string | null;
  sort_order: number;
  created_at: Date | string;
}

const postSelect = `SELECT
  p.id, p.user_id, u.full_name AS owner_name, p.type, p.status, p.visibility_mode,
  p.title, p.description, p.category_id, c.name AS category_name, c.icon AS category_icon,
  p.area_id, a.name AS area_name, p.building_id, b.name AS building_name,
  p.room_text, p.custom_location, p.contact_info, p.lost_found_at, p.lost_found_end_at,
  p.handover_point_id, hp.name AS handover_point_name, hp.address AS handover_point_address,
  p.expires_at, p.resolved_at, p.view_count, p.created_at, p.updated_at, p.deleted_at
FROM posts p
INNER JOIN users u ON u.id = p.user_id
LEFT JOIN item_categories c ON c.id = p.category_id
LEFT JOIN campus_areas a ON a.id = p.area_id
LEFT JOIN campus_buildings b ON b.id = p.building_id
LEFT JOIN handover_points hp ON hp.id = p.handover_point_id`;

const sortSql: Record<ListPostsQuery["sort"], string> = {
  newest: "p.created_at DESC, p.id DESC",
  oldest: "p.created_at ASC, p.id ASC",
  incident_newest: "p.lost_found_at DESC, p.created_at DESC",
  incident_oldest: "p.lost_found_at ASC, p.created_at ASC"
};

function toIso(value: Date | string | null) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export const normalizePostText = normalizeVietnameseText;

function mapMedia(row: MediaRow): PostMediaRecord {
  return {
    id: row.id,
    postId: row.post_id,
    mediaKind: row.media_kind,
    resourceType: row.resource_type,
    format: row.format,
    bytes: row.bytes === null ? null : Number(row.bytes),
    sortOrder: row.sort_order,
    createdAt: toIso(row.created_at)!,
    isAiGenerated: Boolean(row.is_ai_generated)
  };
}

function mapPost(row: PostRow, media: PostMediaRecord[] = [], transitLocations: PostTransitLocationRecord[] = []): PostRecord {
  return {
    id: row.id,
    userId: row.user_id,
    ownerName: row.owner_name,
    type: row.type,
    status: row.status,
    visibilityMode: row.visibility_mode,
    title: row.title,
    description: row.description,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    areaId: row.area_id,
    areaName: row.area_name,
    buildingId: row.building_id,
    buildingName: row.building_name,
    roomText: row.room_text,
    customLocation: row.custom_location,
    contactInfo: row.contact_info,
    lostFoundAt: toIso(row.lost_found_at),
    lostFoundEndAt: toIso(row.lost_found_end_at),
    handoverPointId: row.handover_point_id,
    handoverPointName: row.handover_point_name,
    handoverPointAddress: row.handover_point_address,
    expiresAt: toIso(row.expires_at),
    resolvedAt: toIso(row.resolved_at),
    viewCount: row.view_count,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
    deletedAt: toIso(row.deleted_at),
    media,
    transitLocations
  };
}

export function buildListWhere(filters: ListPostsQuery | ListOwnPostsQuery, ownerId?: string, scope: PostReadScope = { allPrivate: false }) {
  const where = ["p.deleted_at IS NULL"];
  const values: SqlValue[] = [];

  if (ownerId) {
    where.push("p.user_id = ?");
    values.push(ownerId);
    if (filters.status) {
      where.push("p.status = ?");
      values.push(filters.status);
    } else {
      where.push("p.status <> 'HIDDEN'");
    }
  } else {
    if (filters.status) {
      if (!scope.allPrivate && (filters.status as string) === "HIDDEN") {
        where.push("1 = 0");
      } else {
        where.push("p.status = ?");
        values.push(filters.status);
      }
    } else {
      where.push("p.status IN ('OPEN', 'MATCHED')");
    }
    if (!scope.allPrivate) {
      where.push("p.status <> 'HIDDEN'");
    }
    if (scope.allPrivate) {
      // The application has authorized unrestricted private-row filtering.
    } else if (scope.privateOwnerId) {
      where.push("(p.visibility_mode = 'PUBLIC' OR p.user_id = ?)");
      values.push(scope.privateOwnerId);
    } else {
      where.push("p.visibility_mode = 'PUBLIC'");
    }
  }

  if (filters.type) {
    where.push("p.type = ?");
    values.push(filters.type);
  }
  if (filters.categoryId) {
    where.push("p.category_id = ?");
    values.push(filters.categoryId);
  }
  if (filters.areaId) {
    where.push("p.area_id = ?");
    values.push(filters.areaId);
  }
  if (filters.buildingId) {
    if (ownerId || scope.allPrivate) {
      where.push("p.building_id = ?");
      values.push(filters.buildingId);
    } else if (scope.privateOwnerId) {
      where.push("((p.visibility_mode = 'PUBLIC' AND p.building_id = ?) OR (p.user_id = ? AND p.building_id = ?))");
      values.push(filters.buildingId, scope.privateOwnerId, filters.buildingId);
    } else {
      where.push("p.visibility_mode = 'PUBLIC' AND p.building_id = ?");
      values.push(filters.buildingId);
    }
  }
  if (filters.q) {
    const normalizedQ = normalizePostText(filters.q).replace(/[%_]/g, "\\$&");
    const q = `%${normalizedQ}%`;
    if (ownerId || scope.allPrivate) {
      where.push("(p.title_normalized LIKE ? OR p.description_normalized LIKE ?)");
      values.push(q, q);
    } else if (scope.privateOwnerId) {
      where.push("((p.visibility_mode = 'PUBLIC' AND (p.title_normalized LIKE ? OR p.description_normalized LIKE ?)) OR (p.user_id = ? AND (p.title_normalized LIKE ? OR p.description_normalized LIKE ?)))");
      values.push(q, q, scope.privateOwnerId, q, q);
    } else {
      where.push("p.visibility_mode = 'PUBLIC' AND (p.title_normalized LIKE ? OR p.description_normalized LIKE ?)");
      values.push(q, q);
    }
  }

  return { sql: where.join(" AND "), values };
}

export function createPostRepository(pool: SqlExecutor) {

  async function loadMedia(postIds: string[], queryable: Queryable = pool) {
    if (!postIds.length) return new Map<string, PostMediaRecord[]>();
    const placeholders = postIds.map(() => "?").join(", ");
    const [rows] = await sqlExecutor(queryable).execute<MediaRow[]>(
      `SELECT id, post_id, media_kind, resource_type, format, bytes, sort_order, created_at, is_ai_generated
     FROM post_media
     WHERE post_id IN (${placeholders})
     ORDER BY post_id, sort_order, created_at`,
      postIds
    );

    const byPost = new Map<string, PostMediaRecord[]>();
    for (const row of rows) {
      const media = mapMedia(row);
      byPost.set(media.postId, [...(byPost.get(media.postId) ?? []), media]);
    }
    return byPost;
  }

  async function loadTransitLocations(postIds: string[], queryable: Queryable = pool) {
    if (!postIds.length) return new Map<string, PostTransitLocationRecord[]>();
    const placeholders = postIds.map(() => "?").join(", ");
    const [rows] = await sqlExecutor(queryable).execute<TransitRow[]>(
      `SELECT t.id, t.post_id, t.area_id, a.name AS area_name, t.building_id, b.name AS building_name,
              t.room_text, t.custom_location, t.time_estimate_text, t.sort_order, t.created_at
       FROM post_transit_locations t
       LEFT JOIN campus_areas a ON a.id = t.area_id
       LEFT JOIN campus_buildings b ON b.id = t.building_id
       WHERE t.post_id IN (${placeholders})
       ORDER BY t.post_id, t.sort_order, t.created_at`,
      postIds
    );

    const byPost = new Map<string, PostTransitLocationRecord[]>();
    for (const row of rows) {
      const loc: PostTransitLocationRecord = {
        id: row.id,
        postId: row.post_id,
        areaId: row.area_id,
        areaName: row.area_name ?? null,
        buildingId: row.building_id,
        buildingName: row.building_name ?? null,
        roomText: row.room_text,
        customLocation: row.custom_location,
        timeEstimateText: row.time_estimate_text,
        sortOrder: Number(row.sort_order),
        createdAt: toIso(row.created_at)!
      };
      byPost.set(loc.postId, [...(byPost.get(loc.postId) ?? []), loc]);
    }
    return byPost;
  }

  async function listPosts(filters: ListPostsQuery | ListOwnPostsQuery, ownerId?: string, scope?: PostReadScope) {
    const { sql, values } = buildListWhere(filters, ownerId, scope);
    const limit = filters.pageSize;
    const offset = (filters.page - 1) * filters.pageSize;
    const [countRows] = await pool.execute<CountRow[]>(`SELECT COUNT(*) AS total FROM posts p WHERE ${sql}`, values);
    const [rows] = await pool.execute<PostRow[]>(
      `${postSelect} WHERE ${sql} ORDER BY ${sortSql[filters.sort]} LIMIT ${limit} OFFSET ${offset}`,
      values
    );

    const [mediaByPost, transitByPost] = await Promise.all([
      loadMedia(rows.map((row) => row.id)),
      loadTransitLocations(rows.map((row) => row.id))
    ]);
    return {
      total: Number(countRows[0]?.total ?? 0),
      page: filters.page,
      pageSize: filters.pageSize,
      items: rows.map((row) => mapPost(row, mediaByPost.get(row.id) ?? [], transitByPost.get(row.id) ?? []))
    };
  }

  async function findPost(where: string, values: SqlValue[], queryable: Queryable = pool, lock = false) {
    const [rows] = await sqlExecutor(queryable).execute<PostRow[]>(`${postSelect} WHERE ${where} LIMIT 1${lock ? " FOR UPDATE" : ""}`, values);
    const row = rows[0];
    if (!row) return null;
    const [mediaByPost, transitByPost] = await Promise.all([
      loadMedia([row.id], queryable),
      loadTransitLocations([row.id], queryable)
    ]);
    return mapPost(row, mediaByPost.get(row.id) ?? [], transitByPost.get(row.id) ?? []);
  }

  const postRepository = {
    async getFormCatalog() {
      const [categories, areas, buildings, handoverPoints] = await Promise.all([
        pool.execute<CatalogRow[]>(`SELECT c.id, c.name, c.parent_id
        FROM item_categories c
        LEFT JOIN item_categories parent ON parent.id = c.parent_id
        WHERE c.is_active = TRUE AND (c.parent_id IS NULL OR parent.is_active = TRUE)
        ORDER BY c.parent_id IS NOT NULL, c.sort_order, c.name`),
        pool.execute<CatalogRow[]>("SELECT id, name FROM campus_areas WHERE is_active = TRUE ORDER BY sort_order, name"),
        pool.execute<CatalogRow[]>("SELECT id, area_id, name FROM campus_buildings WHERE is_active = TRUE ORDER BY sort_order, name"),
        pool.execute<CatalogRow[]>("SELECT id, name, address, opening_hours FROM handover_points WHERE is_active = TRUE ORDER BY name")
      ]);
      return {
        categories: categories[0].map((row) => ({ id: row.id, name: row.name, parentId: row.parent_id ?? null })),
        areas: areas[0].map((row) => ({ id: row.id, name: row.name })),
        buildings: buildings[0].map((row) => ({ id: row.id, areaId: row.area_id!, name: row.name })),
        handoverPoints: handoverPoints[0].map((row) => ({ id: row.id, name: row.name, address: row.address!, openingHours: row.opening_hours ?? null }))
      };
    },

    listBoard(filters: ListPostsQuery, scope: PostReadScope) {
      return listPosts(filters, undefined, scope);
    },

    listByOwner(ownerId: string, filters: ListOwnPostsQuery) {
      return listPosts(filters, ownerId);
    },

    findVisibleById(postId: string) {
      return findPost("p.id = ? AND p.deleted_at IS NULL AND p.status <> 'HIDDEN'", [postId]);
    },

    findById(postId: string) {
      return findPost("p.id = ? AND p.deleted_at IS NULL", [postId]);
    },

    async findVisibleByIds(postIds: string[]) {
      const uniqueIds = [...new Set(postIds)].filter(Boolean);
      if (!uniqueIds.length) return [];
      const placeholders = uniqueIds.map(() => "?").join(", ");
      const [rows] = await pool.execute<PostRow[]>(
        `${postSelect}
       WHERE p.id IN (${placeholders})
         AND p.deleted_at IS NULL
         AND p.status <> 'HIDDEN'`,
        uniqueIds
      );
      const [mediaByPost, transitByPost] = await Promise.all([
        loadMedia(rows.map((row) => row.id)),
        loadTransitLocations(rows.map((row) => row.id))
      ]);
      const order = new Map(uniqueIds.map((postId, index) => [postId, index]));
      return rows
        .map((row) => mapPost(row, mediaByPost.get(row.id) ?? [], transitByPost.get(row.id) ?? []))
        .sort((left, right) => (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0));
    },

    findOwnedById(postId: string, ownerId: string, queryable: Queryable = pool) {
      return findPost("p.id = ? AND p.user_id = ? AND p.deleted_at IS NULL AND p.status <> 'HIDDEN'", [postId, ownerId], queryable);
    },

    findOwnedByIdForUpdate(postId: string, ownerId: string, queryable: Queryable) {
      return findPost("p.id = ? AND p.user_id = ? AND p.deleted_at IS NULL AND p.status <> 'HIDDEN'", [postId, ownerId], queryable, true);
    },

    async createPost(input: {
      id: string;
      userId: string;
      type: PostType;
      status?: PostStatus;
      visibilityMode: VisibilityMode;
      title: string;
      titleNormalized: string;
      description: string;
      descriptionNormalized: string;
      categoryId: string;
      areaId?: string | null;
      buildingId?: string | null;
      roomText?: string | null;
      customLocation?: string | null;
      contactInfo: string;
      lostFoundAt: Date;
      lostFoundEndAt?: Date | null;
      handoverPointId?: string | null;
      expiresAt: Date;
      imageEmbedding?: number[] | null;
    }, queryable: Queryable = pool) {
      await sqlExecutor(queryable).execute(
        `INSERT INTO posts (
        id, user_id, type, visibility_mode, status, title, title_normalized,
        description, description_normalized, category_id, area_id, building_id,
        room_text, custom_location, contact_info, lost_found_at, lost_found_end_at, handover_point_id, expires_at,
        image_embedding
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.id, input.userId, input.type, input.visibilityMode, input.status ?? "OPEN", input.title, input.titleNormalized,
          input.description, input.descriptionNormalized, input.categoryId, input.areaId ?? null,
          input.buildingId ?? null, input.roomText ?? null, input.customLocation ?? null,
          input.contactInfo, input.lostFoundAt, input.lostFoundEndAt ?? null, input.handoverPointId ?? null, input.expiresAt,
          input.imageEmbedding ? JSON.stringify(input.imageEmbedding) : null
        ]
      );
    },

    async updatePost(postId: string, input: {
      title?: string;
      titleNormalized?: string;
      description?: string;
      descriptionNormalized?: string;
      categoryId?: string;
      areaId?: string | null;
      buildingId?: string | null;
      roomText?: string | null;
      customLocation?: string | null;
      contactInfo?: string;
      lostFoundAt?: Date;
      lostFoundEndAt?: Date | null;
      handoverPointId?: string | null;
      visibilityMode?: VisibilityMode;
      status?: PostStatus;
      resolvedAt?: Date | null;
    }, queryable: Queryable = pool) {
      const fields: string[] = [];
      const values: SqlValue[] = [];
      if (input.title !== undefined) { fields.push("title = ?"); values.push(input.title); }
      if (input.titleNormalized !== undefined) { fields.push("title_normalized = ?"); values.push(input.titleNormalized); }
      if (input.description !== undefined) { fields.push("description = ?"); values.push(input.description); }
      if (input.descriptionNormalized !== undefined) { fields.push("description_normalized = ?"); values.push(input.descriptionNormalized); }
      if (input.categoryId !== undefined) { fields.push("category_id = ?"); values.push(input.categoryId); }
      if (input.areaId !== undefined) { fields.push("area_id = ?"); values.push(input.areaId); }
      if (input.buildingId !== undefined) { fields.push("building_id = ?"); values.push(input.buildingId); }
      if (input.roomText !== undefined) { fields.push("room_text = ?"); values.push(input.roomText); }
      if (input.customLocation !== undefined) { fields.push("custom_location = ?"); values.push(input.customLocation); }
      if (input.contactInfo !== undefined) { fields.push("contact_info = ?"); values.push(input.contactInfo); }
      if (input.lostFoundAt !== undefined) { fields.push("lost_found_at = ?"); values.push(input.lostFoundAt); }
      if (input.lostFoundEndAt !== undefined) { fields.push("lost_found_end_at = ?"); values.push(input.lostFoundEndAt); }
      if (input.handoverPointId !== undefined) { fields.push("handover_point_id = ?"); values.push(input.handoverPointId); }
      if (input.visibilityMode !== undefined) { fields.push("visibility_mode = ?"); values.push(input.visibilityMode); }
      if (input.status !== undefined) { fields.push("status = ?"); values.push(input.status); }
      if (input.resolvedAt !== undefined) { fields.push("resolved_at = ?"); values.push(input.resolvedAt); }
      if (!fields.length) return;
      await sqlExecutor(queryable).execute(`UPDATE posts SET ${fields.join(", ")} WHERE id = ?`, [...values, postId]);
    },

    async replaceTransitLocations(postId: string, locations: Array<{
      id: string;
      areaId?: string | null;
      buildingId?: string | null;
      roomText?: string | null;
      customLocation?: string | null;
      timeEstimateText?: string | null;
      sortOrder: number;
    }>, queryable: Queryable = pool) {
      await sqlExecutor(queryable).execute("DELETE FROM post_transit_locations WHERE post_id = ?", [postId]);
      if (!locations.length) return;
      for (const loc of locations) {
        await sqlExecutor(queryable).execute(
          `INSERT INTO post_transit_locations (
             id, post_id, area_id, building_id, room_text, custom_location, time_estimate_text, sort_order
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            loc.id, postId, loc.areaId ?? null, loc.buildingId ?? null,
            loc.roomText ?? null, loc.customLocation ?? null, loc.timeEstimateText ?? null,
            loc.sortOrder
          ]
        );
      }
    },

    async lockOwnedPostForDeletion(postId: string, ownerId: string, queryable: Queryable) {
      const [rows] = await sqlExecutor(queryable).execute<RowDataPacket[]>(
        "SELECT id FROM posts WHERE id = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1 FOR UPDATE", [postId, ownerId]
      );
      return rows.length === 1;
    },

    async hasDeletionBlockers(postId: string, queryable: Queryable) {
      // Intake and claim creation lock the same post before committing. Keep
      // these reads non-locking to avoid reversing the item/claim lock order.
      const [rows] = await sqlExecutor(queryable).execute<RowDataPacket[]>(
        `WITH related_claims AS (
           SELECT id FROM claims WHERE post_id = ? OR lost_post_id = ? OR source_found_post_id = ?
         ), physical_posts AS (
           SELECT COALESCE(source_found_post_id,post_id) AS id FROM claims WHERE id IN (SELECT id FROM related_claims)
         )
         SELECT wi.id FROM warehouse_items wi
           WHERE (wi.post_id = ? OR wi.post_id IN (SELECT id FROM physical_posts)
             OR wi.id IN (SELECT warehouse_item_id FROM custody_requests WHERE claim_id IN (SELECT id FROM related_claims) AND status = 'INTAKED')) AND wi.deleted_at IS NULL
             AND (wi.status IN ('RECEIVED','STORED','CLAIMED','EXPIRED') OR wi.legal_hold = TRUE)
         UNION SELECT cr.id FROM custody_requests cr
           WHERE (cr.post_id = ? OR cr.claim_id IN (SELECT id FROM related_claims)) AND cr.status IN ('PENDING','ACCEPTED')
         UNION SELECT c.id FROM claims c WHERE c.id IN (SELECT id FROM related_claims)
           AND c.status IN ('PENDING','CONVERSATION_OPEN','NEED_MORE_INFO','ACCEPTED')
           AND NOT EXISTS (SELECT 1 FROM return_appointments completed WHERE completed.claim_id = c.id AND completed.status = 'COMPLETED')
         UNION SELECT a.id FROM return_appointments a WHERE a.claim_id IN (SELECT id FROM related_claims)
           AND a.status IN ('PENDING','ACCEPTED','RESCHEDULED')
         UNION SELECT r.id FROM reports r WHERE r.status = 'PENDING' AND (
           (r.entity_type = 'POST' AND r.entity_id = ?) OR r.source_id IN (SELECT id FROM related_claims)
           OR (r.entity_type = 'CHAT' AND r.entity_id IN (SELECT id FROM chat_rooms WHERE claim_id IN (SELECT id FROM related_claims)))
           OR (r.entity_type = 'HANDOVER' AND r.entity_id IN (SELECT id FROM return_appointments WHERE claim_id IN (SELECT id FROM related_claims)))
         ) LIMIT 1`, [postId,postId,postId,postId,postId,postId]
      );
      return rows.length > 0;
    },

    async softDeletePost(postId: string, ownerId: string, queryable: Queryable = pool) {
      const [result] = await sqlExecutor(queryable).execute<ResultSetHeader>(
        "UPDATE posts SET status = 'HIDDEN', deleted_at = UTC_TIMESTAMP() WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
        [postId, ownerId]
      );
      return result.affectedRows > 0;
    },

    async lockOwnedPostForMedia(postId: string, ownerId: string, queryable: Queryable) {
      const [rows] = await sqlExecutor(queryable).execute<LockedPostRow[]>(
        "SELECT id, status FROM posts WHERE id = ? AND user_id = ? AND deleted_at IS NULL AND status <> 'HIDDEN' LIMIT 1 FOR UPDATE",
        [postId, ownerId]
      );
      return rows[0] ? { id: rows[0].id, status: rows[0].status } : null;
    },

    async updateImageEmbedding(postId: string, embedding: number[], queryable: Queryable = pool) {
      await sqlExecutor(queryable).execute(
        "UPDATE posts SET image_embedding = ? WHERE id = ?",
        [JSON.stringify(embedding), postId]
      );
    },

    async countMedia(postId: string, queryable: Queryable = pool) {
      const [rows] = await sqlExecutor(queryable).execute<CountRow[]>("SELECT COUNT(*) AS total FROM post_media WHERE post_id = ?", [postId]);
      return Number(rows[0]?.total ?? 0);
    },

    async createMedia(input: {
      id: string;
      postId: string;
      secureUrl: string;
      publicId: string;
      mediaKind: MediaKind;
      format: string;
      bytes: number;
      sortOrder: number;
      isAiGenerated?: boolean;
    }, queryable: Queryable = pool) {
      await sqlExecutor(queryable).execute(
        `INSERT INTO post_media (id, post_id, secure_url, public_id, resource_type, media_kind, format, bytes, sort_order, is_ai_generated)
       VALUES (?, ?, ?, ?, 'image', ?, ?, ?, ?, ?)`,
        [input.id, input.postId, input.secureUrl, input.publicId, input.mediaKind, input.format, input.bytes, input.sortOrder, input.isAiGenerated === true]
      );
    },

    async findMedia(postId: string, mediaId: string, queryable: Queryable = pool, forUpdate = false): Promise<StoredMediaRecord | null> {
      const [rows] = await sqlExecutor(queryable).execute<StoredMediaRow[]>(
        `SELECT pm.id, pm.post_id, pm.secure_url, pm.public_id, pm.media_kind, pm.resource_type, pm.format, pm.bytes,
              pm.sort_order, pm.created_at, pm.is_ai_generated, p.user_id AS owner_id, p.status AS post_status,
              p.visibility_mode AS post_visibility_mode, p.deleted_at AS post_deleted_at
       FROM post_media pm
       INNER JOIN posts p ON p.id = pm.post_id
       WHERE pm.id = ? AND pm.post_id = ?
       LIMIT 1${forUpdate ? " FOR UPDATE" : ""}`,
        [mediaId, postId]
      );
      const row = rows[0];
      if (!row) return null;
      return {
        ...mapMedia(row),
        secureUrl: row.secure_url,
        publicId: row.public_id,
        ownerId: row.owner_id,
        postStatus: row.post_status,
        postVisibilityMode: row.post_visibility_mode,
        postDeletedAt: toIso(row.post_deleted_at)
      };
    },

    async deleteMedia(postId: string, mediaId: string, queryable: Queryable = pool) {
      const [result] = await sqlExecutor(queryable).execute<ResultSetHeader>("DELETE FROM post_media WHERE id = ? AND post_id = ?", [mediaId, postId]);
      return result.affectedRows > 0;
    },

    async findActiveCategory(categoryId: string) {
      const [rows] = await pool.execute<IdRow[]>(`SELECT child.id
      FROM item_categories child
      INNER JOIN item_categories parent ON parent.id = child.parent_id AND parent.is_active = TRUE
      WHERE child.id = ? AND child.is_active = TRUE
      LIMIT 1`, [categoryId]);
      return rows[0]?.id ?? null;
    },

    async findActiveArea(areaId: string) {
      const [rows] = await pool.execute<IdRow[]>("SELECT id FROM campus_areas WHERE id = ? AND is_active = TRUE LIMIT 1", [areaId]);
      return rows[0]?.id ?? null;
    },

    async findActiveBuilding(buildingId: string) {
      const [rows] = await pool.execute<BuildingRefRow[]>("SELECT id, area_id FROM campus_buildings WHERE id = ? AND is_active = TRUE LIMIT 1", [buildingId]);
      return rows[0] ? { id: rows[0].id, areaId: rows[0].area_id } : null;
    },

    async findActiveHandoverPoint(handoverPointId: string) {
      const [rows] = await pool.execute<IdRow[]>("SELECT id FROM handover_points WHERE id = ? AND is_active = TRUE LIMIT 1", [handoverPointId]);
      return rows[0]?.id ?? null;
    }
  } satisfies PostRepository;

  return postRepository;

}
