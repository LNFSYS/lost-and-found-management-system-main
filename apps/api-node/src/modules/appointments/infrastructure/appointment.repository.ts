import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { AppError } from "../../../shared/domain/app-error.js";
import type { TransactionContext } from "../../../shared/application/transaction.js";
import { sqlExecutor, type SqlExecutor } from "../../../shared/infrastructure/transaction-context.js";
import { claimantIdSql, finderIdSql } from "../../../shared/infrastructure/claim-identity-sql.js";
import type {
  Appointment,
  AppointmentContext,
  AppointmentRepository,
  HandoverMinutesPrefillData,
  HandoverMinutesSummary,
  StaffDirectHandoverCounts,
  StaffDirectHandoverFilter,
  StaffDirectHandoverListItem,
  StoredHandoverMinutes
} from "../application/appointment.repository.port.js";

const joins = `FROM return_appointments a JOIN claims c ON c.id=a.claim_id
  JOIN posts identity_post ON identity_post.id=c.post_id
  LEFT JOIN return_appointment_workflows w ON w.appointment_id=a.id
  LEFT JOIN handover_points hp ON hp.id=a.handover_point_id`;
const select = `SELECT a.*, identity_post.title, ${claimantIdSql} owner_id, ${finderIdSql} finder_id,
  identity_post.id item_post_id,
  (SELECT pm.id FROM post_media pm WHERE pm.post_id=identity_post.id AND pm.media_kind='ITEM' AND pm.resource_type='image'
    AND pm.is_ai_generated=FALSE
    AND identity_post.visibility_mode='PUBLIC' AND identity_post.status<>'HIDDEN' AND identity_post.deleted_at IS NULL
    ORDER BY pm.sort_order,pm.created_at,pm.id LIMIT 1) item_media_id,
  hp.name location, COALESCE(w.version,0) version, COALESCE(w.finder_response,'PENDING') finder_response,
  COALESCE(w.owner_response,'PENDING') owner_response,w.no_show_user_id ${joins}`;
function iso(value: Date | string | null | undefined): string | null { return value == null ? null : new Date(value).toISOString(); }
function map(r: RowDataPacket, minutesSummary?: HandoverMinutesSummary | null): Appointment {
  return { id: r.id, claimId: r.claim_id, postId: r.post_id, title: r.title, proposerId: r.proposer_id,
    finderId: r.finder_id, ownerId: r.owner_id, status: r.status, proposedAt: iso(r.proposed_at)!,
    handoverPointId: r.handover_point_id, location: r.location ?? r.custom_location, version: Number(r.version),
    itemImageUrl: r.item_media_id ? `/api/posts/${r.item_post_id}/media/${r.item_media_id}` : null,
    finderResponse: r.finder_confirmed_at ? "CONFIRMED" : r.finder_response,
    ownerResponse: r.owner_confirmed_at ? "CONFIRMED" : r.owner_response,
    noShowUserId: r.no_show_user_id, custodyAuthorized: Boolean(r.custody_authorized_at), completedAt: iso(r.completed_at),
    ...(minutesSummary !== undefined ? { handoverMinutes: minutesSummary } : {}),
    events: [] };
}

function mapStoredMinutes(r: RowDataPacket): StoredHandoverMinutes {
  return {
    id: String(r.id),
    appointmentId: String(r.appointment_id),
    documentNumber: String(r.document_number),
    status: r.status,
    version: Number(r.version),
    itemTitle: String(r.item_title),
    itemQuantity: Number(r.item_quantity),
    accessories: r.accessories != null ? String(r.accessories) : null,
    conditionNotes: String(r.condition_notes),
    handoverContent: String(r.handover_content),
    handoverLocation: String(r.handover_location),
    handoverAt: iso(r.handover_at)!,
    finderUserId: String(r.finder_user_id),
    finderFullName: String(r.finder_full_name),
    finderPhone: String(r.finder_phone),
    finderCccdEncrypted: String(r.finder_cccd_encrypted),
    finderCccdMasked: String(r.finder_cccd_masked),
    finderCccdHash: String(r.finder_cccd_hash),
    finderConfirmedAt: iso(r.finder_confirmed_at),
    ownerUserId: String(r.owner_user_id),
    ownerFullName: r.owner_full_name != null ? String(r.owner_full_name) : null,
    ownerPhone: r.owner_phone != null ? String(r.owner_phone) : null,
    ownerCccdEncrypted: r.owner_cccd_encrypted != null ? String(r.owner_cccd_encrypted) : null,
    ownerCccdMasked: r.owner_cccd_masked != null ? String(r.owner_cccd_masked) : null,
    ownerCccdHash: r.owner_cccd_hash != null ? String(r.owner_cccd_hash) : null,
    ownerConfirmedAt: iso(r.owner_confirmed_at),
    disputeReason: r.dispute_reason != null ? String(r.dispute_reason) : null,
    lockedAt: iso(r.locked_at),
    createdAt: iso(r.created_at)!,
    updatedAt: iso(r.updated_at)!
  };
}

function toMinutesSummary(r: RowDataPacket): HandoverMinutesSummary {
  return {
    id: String(r.id),
    documentNumber: String(r.document_number),
    status: r.status,
    version: Number(r.version),
    finderConfirmedAt: iso(r.finder_confirmed_at),
    ownerConfirmedAt: iso(r.owner_confirmed_at),
    finderCccdMasked: String(r.finder_cccd_masked),
    ownerCccdMasked: r.owner_cccd_masked != null ? String(r.owner_cccd_masked) : null,
    lockedAt: iso(r.locked_at)
  };
}

export function createAppointmentRepository(pool: SqlExecutor): AppointmentRepository {
  async function hasMinutesTable(db: SqlExecutor = pool): Promise<boolean> {
    const [rows] = await db.execute<RowDataPacket[]>(
      `SELECT COUNT(*) total FROM information_schema.tables
       WHERE table_schema=DATABASE() AND table_name='direct_handover_minutes'`
    );
    return Number(rows[0].total) === 1;
  }

  async function loadMinutesSummaries(appointmentIds: string[], db: SqlExecutor): Promise<Map<string, HandoverMinutesSummary>> {
    const result = new Map<string, HandoverMinutesSummary>();
    if (!appointmentIds.length) return result;
    if (!await hasMinutesTable(db)) return result;
    const placeholders = appointmentIds.map(() => "?").join(",");
    const [rows] = await db.execute<RowDataPacket[]>(
      `SELECT id, appointment_id, document_number, status, version, finder_confirmed_at, owner_confirmed_at, finder_cccd_masked, owner_cccd_masked, locked_at
       FROM direct_handover_minutes WHERE appointment_id IN (${placeholders})`,
      appointmentIds
    );
    for (const row of rows) {
      result.set(String(row.appointment_id), toMinutesSummary(row));
    }
    return result;
  }

  const repo: AppointmentRepository = {
    async schemaReady() {
      const [rows] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) total FROM information_schema.tables
        WHERE table_schema=DATABASE() AND table_name IN ('return_appointment_workflows','appointment_events')`);
      return Number(rows[0].total) === 2;
    },
    async minutesSchemaReady() {
      return hasMinutesTable(pool);
    },
    async context(claimId, tx) {
      const db = sqlExecutor(tx);
      await db.execute("SELECT id FROM claims WHERE id=? FOR UPDATE", [claimId]);
      const [rows] = await db.execute<RowDataPacket[]>(`SELECT c.id,c.post_id,c.status,c.finder_decision,
        ${claimantIdSql} owner_id,${finderIdSql} finder_id,
        (SELECT COUNT(*) FROM claim_participants cp WHERE cp.claim_id=c.id AND cp.consent_status='ACCEPTED') consent_count,
        EXISTS(SELECT 1 FROM claim_room_blocks b JOIN chat_rooms room ON room.id=b.room_id WHERE room.claim_id=c.id) blocked
        FROM claims c JOIN posts identity_post ON identity_post.id=c.post_id WHERE c.id=?`, [claimId]);
      const r = rows[0]; if (!r) return null;
      return { claimId, postId: r.post_id, finderId: r.finder_id, ownerId: r.owner_id,
        eligible: r.finder_id !== r.owner_id && r.status === "ACCEPTED" && r.finder_decision === "ACCEPTED" && Number(r.consent_count) === 2 && !r.blocked,
        blocked: Boolean(r.blocked) };
    },
    async assertSafe(context: AppointmentContext, tx) {
      const db = sqlExecutor(tx);
      const [posts] = await db.execute<RowDataPacket[]>(`SELECT p.id,p.status,p.deleted_at FROM posts p
        JOIN claims c ON p.id IN (c.post_id,c.lost_post_id,c.source_found_post_id) WHERE c.id=? ORDER BY p.id FOR UPDATE`, [context.claimId]);
      if (!posts.length || posts.some(p => p.deleted_at || !["OPEN", "MATCHED"].includes(p.status))) return false;
      const ids = posts.map(p => p.id); const placeholders = ids.map(() => "?").join(",");
      const [blocked] = await db.execute<RowDataPacket[]>(`WITH related_claims AS (SELECT id FROM claims
        WHERE post_id IN (${placeholders}) OR lost_post_id IN (${placeholders}) OR source_found_post_id IN (${placeholders})) SELECT 1 blocked WHERE
        EXISTS(SELECT 1 FROM custody_requests cr WHERE (cr.claim_id=? OR cr.post_id IN (${placeholders})) AND cr.status IN ('PENDING','ACCEPTED','INTAKED'))
        OR EXISTS(SELECT 1 FROM warehouse_items wi WHERE wi.post_id IN (${placeholders}) AND wi.deleted_at IS NULL)
        OR EXISTS(SELECT 1 FROM claims other WHERE other.id<>? AND other.status IN ('PENDING','CONVERSATION_OPEN','NEED_MORE_INFO','ACCEPTED')
          AND other.id IN (SELECT id FROM related_claims))
        OR EXISTS(SELECT 1 FROM reports r WHERE r.status='PENDING' AND
          ((r.entity_type='POST' AND r.entity_id IN (${placeholders})) OR (r.entity_type='CLAIM' AND r.entity_id IN (SELECT id FROM related_claims))
           OR r.source_id IN (SELECT id FROM related_claims) OR (r.entity_type='CHAT' AND r.entity_id IN (SELECT id FROM chat_rooms WHERE claim_id IN (SELECT id FROM related_claims)))
           OR (r.entity_type='HANDOVER' AND r.entity_id IN (SELECT id FROM return_appointments WHERE claim_id IN (SELECT id FROM related_claims)))))
        OR EXISTS(SELECT 1 FROM return_appointments WHERE claim_id=? AND status='COMPLETED')
        OR (SELECT COUNT(*) FROM users WHERE id IN (?,?) AND status='ACTIVE')<>2`,
        [...ids,...ids,...ids,context.claimId,...ids,...ids,context.claimId,...ids,context.claimId,context.finderId,context.ownerId]);
      return !blocked.length;
    },
    async find(id, tx) {
      const db = sqlExecutor(tx ?? pool);
      if (tx) await db.execute("SELECT id FROM return_appointments WHERE id=? FOR UPDATE", [id]);
      const [rows] = await db.execute<RowDataPacket[]>(`${select} WHERE a.id=?`, [id]);
      if (!rows[0]) return null;
      const summaries = await loadMinutesSummaries([id], db);
      const a = map(rows[0], summaries.get(id) ?? null);
      const [events] = await db.execute<RowDataPacket[]>("SELECT id,action,actor_id,created_at,note FROM appointment_events WHERE appointment_id=? ORDER BY created_at,id", [id]);
      a.events = events.map(e => ({ id: e.id, action: e.action, actorId: e.actor_id, createdAt: iso(e.created_at)!,note:e.note })); return a;
    },
    async list(userId, page, claimId) {
      const where = `(${claimantIdSql}=? OR ${finderIdSql}=?)${claimId ? " AND c.id=?" : ""}`;
      const values = [userId,userId,...(claimId ? [claimId] : [])];
      const [counts] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) total ${joins} WHERE ${where}`, values);
      const [rows] = await pool.execute<RowDataPacket[]>(`${select} WHERE ${where} ORDER BY a.proposed_at DESC,a.id DESC LIMIT 20 OFFSET ${(page-1)*20}`, values);
      return { results: rows.map(r => map(r)), total: Number(counts[0].total) };
    },
    async replay(actorId, key, tx) {
      const [rows] = await sqlExecutor(tx).execute<RowDataPacket[]>("SELECT appointment_id,request_hash FROM appointment_events WHERE actor_id=? AND request_key=?", [actorId,key]);
      return rows[0] ? { appointmentId: rows[0].appointment_id, hash: rows[0].request_hash } : null;
    },
    async create(input, tx) {
      const db = sqlExecutor(tx);
      await db.execute(`INSERT INTO return_appointments (id,claim_id,post_id,proposer_id,proposed_at,handover_point_id,custom_location) VALUES (?,?,?,?,?,?,?)`,
        [input.id,input.claimId,input.postId,input.proposerId,input.proposedAt,input.handoverPointId,input.customLocation]);
      await db.execute("INSERT INTO return_appointment_workflows (appointment_id) VALUES (?)", [input.id]);
    },
    async active(claimId, tx) {
      const [rows] = await sqlExecutor(tx).execute<RowDataPacket[]>("SELECT id FROM return_appointments WHERE claim_id=? AND status IN ('PENDING','ACCEPTED','RESCHEDULED') FOR UPDATE", [claimId]);
      return rows.length > 0;
    },
    async pointExists(id, tx) {
      const [rows] = await sqlExecutor(tx).execute<RowDataPacket[]>("SELECT id FROM handover_points WHERE id=? AND is_active=TRUE FOR SHARE", [id]); return rows.length > 0;
    },
    async checkSlotAvailability(handoverPointId, proposedAt, tx) {
      const db = sqlExecutor(tx);
      const [points] = await db.execute<RowDataPacket[]>(
        "SELECT id FROM handover_points WHERE id=? AND is_active=TRUE FOR UPDATE",
        [handoverPointId]
      );
      if (!points.length) return false;
      const [conflicts] = await db.execute<RowDataPacket[]>(
        `SELECT id FROM return_appointments
         WHERE handover_point_id = ?
           AND status IN ('PENDING', 'ACCEPTED', 'RESCHEDULED')
           AND ABS(TIMESTAMPDIFF(MINUTE, proposed_at, ?)) < 15
         LIMIT 1 FOR UPDATE`,
        [handoverPointId, proposedAt]
      );
      return conflicts.length === 0;
    },
    async update(a, time, tx) {
      const db = sqlExecutor(tx);
      const isCompleting = a.status === "COMPLETED";
      const [updateResult] = await db.execute<ResultSetHeader>(
        `UPDATE return_appointments SET status=?,accepted_at=IF(?='ACCEPTED',COALESCE(accepted_at,?),accepted_at),
        finder_confirmed_at=IF(?='CONFIRMED',COALESCE(finder_confirmed_at,?),NULL),owner_confirmed_at=IF(?='CONFIRMED',COALESCE(owner_confirmed_at,?),NULL),
        completed_at=?,updated_at=? WHERE id=?${isCompleting ? " AND status = 'ACCEPTED' AND (completed_at IS NULL OR status <> 'COMPLETED')" : ""}`,
        [a.status,a.status,time,a.finderResponse,time,a.ownerResponse,time,a.completedAt ? new Date(a.completedAt) : null,time,a.id]
      );
      if (isCompleting && updateResult.affectedRows === 0) {
        throw new AppError("conflict", "Lịch hẹn đã được hoàn tất trước đó");
      }
      await db.execute("UPDATE return_appointment_workflows SET version=?,finder_response=?,owner_response=?,no_show_user_id=? WHERE appointment_id=?", [a.version,a.finderResponse,a.ownerResponse,a.noShowUserId,a.id]);
      if (a.status === "COMPLETED") await db.execute(`UPDATE posts p JOIN claims c ON p.id IN (c.post_id,c.lost_post_id,c.source_found_post_id)
        SET p.status='RESOLVED',p.resolved_at=?,p.updated_at=? WHERE c.id=? AND p.deleted_at IS NULL`, [time,time,a.claimId]);
    },
    async event(e, tx) {
      const db=sqlExecutor(tx);
      await db.execute("INSERT INTO appointment_events (id,appointment_id,actor_id,action,request_key,request_hash,note) VALUES (?,?,?,?,?,?,?)", [e.id,e.appointmentId,e.actorId,e.action,e.key ?? null,e.hash ?? null,e.note ?? null]);
      if(e.action === "RETURN_COMPLETED") await db.execute(`INSERT INTO claim_audit_events (id,claim_id,actor_id,action,from_status,to_status)
        SELECT ?,claim_id,?,'DIRECT_RETURN_COMPLETED','ACCEPTED','ACCEPTED' FROM return_appointments WHERE id=?`,[e.id,e.actorId,e.appointmentId]);
    },
    async dueReminders(time,leadMinutes) {
      const [rows] = await pool.execute<RowDataPacket[]>(`SELECT a.id FROM return_appointments a JOIN return_appointment_workflows w ON w.appointment_id=a.id
        WHERE a.status='ACCEPTED' AND a.custody_authorized_at IS NULL AND a.proposed_at>? AND a.proposed_at<=? AND w.reminder_queued_at IS NULL ORDER BY a.proposed_at LIMIT 50`, [time,new Date(time.getTime()+leadMinutes*60_000)]);
      return rows.map(r => r.id);
    },
    async markReminded(id, time, tx) {
      const [r] = await sqlExecutor(tx).execute<ResultSetHeader>("UPDATE return_appointment_workflows SET reminder_queued_at=? WHERE appointment_id=? AND reminder_queued_at IS NULL", [time,id]); return r.affectedRows === 1;
    },
    async findMinutes(appointmentId, tx) {
      const db = sqlExecutor(tx ?? pool);
      const lock = tx ? " FOR UPDATE" : "";
      const [rows] = await db.execute<RowDataPacket[]>(
        `SELECT * FROM direct_handover_minutes WHERE appointment_id=?${lock}`,
        [appointmentId]
      );
      return rows[0] ? mapStoredMinutes(rows[0]) : null;
    },
    async findMinutesPrefill(appointmentId, tx): Promise<HandoverMinutesPrefillData | null> {
      const db = sqlExecutor(tx ?? pool);
      const [rows] = await db.execute<RowDataPacket[]>(
        `SELECT identity_post.title AS item_title,
          COALESCE(hp.name, a.custom_location, '') AS handover_location,
          a.proposed_at AS handover_at,
          finder_u.full_name AS finder_full_name,
          COALESCE(finder_u.phone_number, '') AS finder_phone,
          owner_u.full_name AS owner_full_name,
          COALESCE(owner_u.phone_number, '') AS owner_phone
         FROM return_appointments a
         JOIN claims c ON c.id = a.claim_id
         JOIN posts identity_post ON identity_post.id = c.post_id
         JOIN users finder_u ON finder_u.id = ${finderIdSql}
         JOIN users owner_u ON owner_u.id = ${claimantIdSql}
         LEFT JOIN handover_points hp ON hp.id = a.handover_point_id
         WHERE a.id = ?`,
        [appointmentId]
      );
      const r = rows[0];
      if (!r) return null;
      return {
        itemTitle: String(r.item_title ?? ""),
        handoverLocation: String(r.handover_location ?? ""),
        handoverAt: iso(r.handover_at)!,
        finderFullName: String(r.finder_full_name ?? ""),
        finderPhone: String(r.finder_phone ?? ""),
        ownerFullName: String(r.owner_full_name ?? ""),
        ownerPhone: String(r.owner_phone ?? "")
      };
    },
    async upsertFinderMinutes(input, tx) {
      const db = sqlExecutor(tx);
      await db.execute(
        `INSERT INTO direct_handover_minutes (
           id, appointment_id, document_number, status, version,
           item_title, item_quantity, accessories, condition_notes, handover_content,
           handover_location, handover_at,
           finder_user_id, finder_full_name, finder_phone, finder_cccd_encrypted, finder_cccd_masked, finder_cccd_hash, finder_confirmed_at,
           owner_user_id, dispute_reason, locked_at
         ) VALUES (?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?)
         ON DUPLICATE KEY UPDATE
           status = VALUES(status),
           version = version + 1,
           item_title = VALUES(item_title),
           item_quantity = VALUES(item_quantity),
           accessories = VALUES(accessories),
           condition_notes = VALUES(condition_notes),
           handover_content = VALUES(handover_content),
           handover_location = VALUES(handover_location),
           handover_at = VALUES(handover_at),
           finder_full_name = VALUES(finder_full_name),
           finder_phone = VALUES(finder_phone),
           finder_cccd_encrypted = VALUES(finder_cccd_encrypted),
           finder_cccd_masked = VALUES(finder_cccd_masked),
           finder_cccd_hash = VALUES(finder_cccd_hash),
           finder_confirmed_at = VALUES(finder_confirmed_at),
           owner_confirmed_at = IF(?, NULL, owner_confirmed_at),
           dispute_reason = NULL,
           locked_at = VALUES(locked_at)`,
        [
          input.id, input.appointmentId, input.documentNumber, input.status,
          input.itemTitle, input.itemQuantity, input.accessories, input.conditionNotes, input.handoverContent,
          input.handoverLocation, input.handoverAt,
          input.finderUserId, input.finderFullName, input.finderPhone, input.finderCccdEncrypted, input.finderCccdMasked, input.finderCccdHash, input.finderConfirmedAt,
          input.ownerUserId, input.lockedAt ?? null,
          input.clearOwnerConfirmedAt ? 1 : 0
        ]
      );
    },
    async confirmOwnerMinutes(input, tx) {
      const db = sqlExecutor(tx);
      await db.execute(
        `UPDATE direct_handover_minutes
         SET owner_user_id = ?,
             owner_full_name = ?,
             owner_phone = ?,
             owner_cccd_encrypted = ?,
             owner_cccd_masked = ?,
             owner_cccd_hash = ?,
             owner_confirmed_at = ?,
             status = ?,
             dispute_reason = NULL,
             locked_at = ?,
             version = version + 1
         WHERE appointment_id = ?`,
        [
          input.ownerUserId,
          input.ownerFullName,
          input.ownerPhone,
          input.ownerCccdEncrypted,
          input.ownerCccdMasked,
          input.ownerCccdHash,
          input.ownerConfirmedAt,
          input.status,
          input.lockedAt,
          input.appointmentId
        ]
      );
    },
    async markMinutesDisputed(appointmentId, reason, tx) {
      const db = sqlExecutor(tx);
      await db.execute(
        `UPDATE direct_handover_minutes
         SET status = 'DISPUTED', dispute_reason = ?, version = version + 1
         WHERE appointment_id = ? AND locked_at IS NULL`,
        [reason, appointmentId]
      );
    },
    async markMinutesCancelled(appointmentId, tx) {
      const db = sqlExecutor(tx);
      await db.execute(
        `UPDATE direct_handover_minutes
         SET status = 'CANCELLED', version = version + 1
         WHERE appointment_id = ? AND locked_at IS NULL`,
        [appointmentId]
      );
    },
    async isStaffOrAdmin(userId) {
      const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT 1 FROM user_roles WHERE user_id = ? AND role_code IN ('STAFF', 'ADMIN') LIMIT 1`,
        [userId]
      );
      return rows.length > 0;
    },
    async listDirectHandoversForStaff(filter: StaffDirectHandoverFilter) {
      const page = Math.max(1, Math.trunc(filter.page ?? 1));
      const pageSize = Math.max(1, Math.min(50, Math.trunc(filter.pageSize ?? 12)));
      const offset = (page - 1) * pageSize;

      const baseFrom = `
        FROM return_appointments a
        JOIN claims c ON c.id = a.claim_id
        JOIN posts identity_post ON identity_post.id = c.post_id
        JOIN users finder_u ON finder_u.id = ${finderIdSql}
        JOIN users owner_u ON owner_u.id = ${claimantIdSql}
        LEFT JOIN return_appointment_workflows w ON w.appointment_id = a.id
        LEFT JOIN handover_points hp ON hp.id = a.handover_point_id
        LEFT JOIN direct_handover_minutes m ON m.appointment_id = a.id
        WHERE a.custody_authorized_at IS NULL`;

      const [countStatsRows] = await pool.execute<RowDataPacket[]>(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN a.status = 'ACCEPTED' AND (m.id IS NULL OR m.status = 'DRAFT') AND COALESCE(w.finder_response, 'PENDING') = 'PENDING' AND COALESCE(w.owner_response, 'PENDING') = 'PENDING' THEN 1 ELSE 0 END) AS awaiting,
           SUM(CASE WHEN a.status = 'ACCEPTED' AND (m.status = 'PENDING_OWNER' OR (COALESCE(w.finder_response, 'PENDING') = 'CONFIRMED' AND COALESCE(w.owner_response, 'PENDING') = 'PENDING')) THEN 1 ELSE 0 END) AS pending_owner,
           SUM(CASE WHEN a.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
           SUM(CASE WHEN m.status = 'DISPUTED' OR COALESCE(w.finder_response, 'PENDING') = 'DISPUTED' OR COALESCE(w.owner_response, 'PENDING') = 'DISPUTED' THEN 1 ELSE 0 END) AS disputed
         ${baseFrom}`
      );
      const statsRow = countStatsRows[0] ?? {};
      const counts: StaffDirectHandoverCounts = {
        total: Number(statsRow.total ?? 0),
        awaiting: Number(statsRow.awaiting ?? 0),
        pendingOwner: Number(statsRow.pending_owner ?? 0),
        completed: Number(statsRow.completed ?? 0),
        disputed: Number(statsRow.disputed ?? 0)
      };

      const clauses: string[] = [];
      const values: Array<string> = [];
      if (filter.status === "AWAITING") {
        clauses.push(`a.status = 'ACCEPTED' AND (m.id IS NULL OR m.status = 'DRAFT') AND COALESCE(w.finder_response, 'PENDING') = 'PENDING' AND COALESCE(w.owner_response, 'PENDING') = 'PENDING'`);
      } else if (filter.status === "PENDING_OWNER") {
        clauses.push(`a.status = 'ACCEPTED' AND (m.status = 'PENDING_OWNER' OR (COALESCE(w.finder_response, 'PENDING') = 'CONFIRMED' AND COALESCE(w.owner_response, 'PENDING') = 'PENDING'))`);
      } else if (filter.status === "COMPLETED") {
        clauses.push(`a.status = 'COMPLETED'`);
      } else if (filter.status === "DISPUTED") {
        clauses.push(`(m.status = 'DISPUTED' OR COALESCE(w.finder_response, 'PENDING') = 'DISPUTED' OR COALESCE(w.owner_response, 'PENDING') = 'DISPUTED')`);
      } else if (filter.status === "CANCELLED") {
        clauses.push(`a.status IN ('CANCELLED', 'REJECTED')`);
      }

      if (filter.q?.trim()) {
        const like = `%${filter.q.trim()}%`;
        clauses.push(`(identity_post.title LIKE ? OR COALESCE(m.document_number, '') LIKE ? OR finder_u.full_name LIKE ? OR owner_u.full_name LIKE ?)`);
        values.push(like, like, like, like);
      }

      const extraWhere = clauses.length ? ` AND ${clauses.join(" AND ")}` : "";
      const [filteredCountRows] = await pool.execute<RowDataPacket[]>(
        `SELECT COUNT(*) AS total ${baseFrom}${extraWhere}`,
        values
      );
      const total = Number(filteredCountRows[0]?.total ?? 0);

      const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT
           a.id AS appointment_id,
           a.claim_id,
           a.post_id,
           identity_post.title AS item_title,
           a.status AS appointment_status,
           a.proposed_at,
           COALESCE(hp.name, a.custom_location) AS location,
           finder_u.full_name AS finder_name,
           owner_u.full_name AS owner_name,
           COALESCE(w.finder_response, 'PENDING') AS finder_response,
           COALESCE(w.owner_response, 'PENDING') AS owner_response,
           a.finder_confirmed_at,
           a.owner_confirmed_at,
           a.completed_at,
           m.id AS minutes_id,
           m.document_number,
           m.status AS minutes_status,
           m.finder_cccd_masked,
           m.owner_cccd_masked,
           m.finder_confirmed_at AS minutes_finder_confirmed_at,
           m.owner_confirmed_at AS minutes_owner_confirmed_at,
           m.dispute_reason,
           m.locked_at,
           m.updated_at AS minutes_updated_at
         ${baseFrom}${extraWhere}
         ORDER BY a.proposed_at DESC, a.id DESC
         LIMIT ${pageSize} OFFSET ${offset}`,
        values
      );

      const results: StaffDirectHandoverListItem[] = rows.map(r => ({
        appointmentId: String(r.appointment_id),
        claimId: String(r.claim_id),
        postId: String(r.post_id),
        itemTitle: String(r.item_title),
        appointmentStatus: r.appointment_status,
        proposedAt: iso(r.proposed_at)!,
        location: r.location != null ? String(r.location) : null,
        finderName: String(r.finder_name),
        ownerName: String(r.owner_name),
        finderResponse: r.finder_confirmed_at ? "CONFIRMED" : r.finder_response,
        ownerResponse: r.owner_confirmed_at ? "CONFIRMED" : r.owner_response,
        completedAt: iso(r.completed_at),
        minutes: r.minutes_id ? {
          id: String(r.minutes_id),
          documentNumber: String(r.document_number),
          status: r.minutes_status,
          finderCccdMasked: String(r.finder_cccd_masked),
          ownerCccdMasked: r.owner_cccd_masked != null ? String(r.owner_cccd_masked) : null,
          finderConfirmedAt: iso(r.minutes_finder_confirmed_at),
          ownerConfirmedAt: iso(r.minutes_owner_confirmed_at),
          disputeReason: r.dispute_reason != null ? String(r.dispute_reason) : null,
          lockedAt: iso(r.locked_at),
          updatedAt: iso(r.minutes_updated_at)!
        } : null
      }));

      return { results, total, counts };
    },
    async findDirectHandoverForStaff(appointmentId) {
      const appointment = await repo.find(appointmentId);
      if (!appointment || appointment.custodyAuthorized) return null;
      const minutes = await repo.findMinutes?.(appointmentId) ?? null;
      return { appointment, minutes };
    }
  }; return repo;
}
