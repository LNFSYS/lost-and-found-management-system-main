import type { TransactionContext } from "../../../shared/application/transaction.js";

export type AppointmentStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "COMPLETED" | "RESCHEDULED";
export type HandoverResponse = "PENDING" | "CONFIRMED" | "DISPUTED";
export type HandoverMinutesStatus = "DRAFT" | "PENDING_OWNER" | "CONFIRMED" | "DISPUTED" | "CANCELLED";

export interface PiiCipher {
  encrypt(plain: string): string;
  decrypt(payload: string): string;
  hash(plain: string): string;
}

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

export interface StoredHandoverMinutes {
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
  finderUserId: string;
  finderFullName: string;
  finderPhone: string;
  finderCccdEncrypted: string;
  finderCccdMasked: string;
  finderCccdHash: string;
  finderConfirmedAt: string | null;
  ownerUserId: string;
  ownerFullName: string | null;
  ownerPhone: string | null;
  ownerCccdEncrypted: string | null;
  ownerCccdMasked: string | null;
  ownerCccdHash: string | null;
  ownerConfirmedAt: string | null;
  disputeReason: string | null;
  lockedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HandoverMinutesPrefillData {
  itemTitle: string;
  handoverLocation: string;
  handoverAt: string;
  finderFullName: string;
  finderPhone: string;
  ownerFullName: string;
  ownerPhone: string;
}

export interface HandoverMinutesResponse {
  appointmentId: string;
  appointmentStatus: AppointmentStatus;
  proposedAt: string;
  location: string | null;
  participantRole: "FINDER" | "OWNER";
  minutes: DirectHandoverMinutesDetail | null;
  prefill: HandoverMinutesPrefillData;
}

export interface UpsertFinderMinutesRecord {
  id: string;
  appointmentId: string;
  documentNumber: string;
  status: HandoverMinutesStatus;
  itemTitle: string;
  itemQuantity: number;
  accessories: string | null;
  conditionNotes: string;
  handoverContent: string;
  handoverLocation: string;
  handoverAt: Date;
  finderUserId: string;
  finderFullName: string;
  finderPhone: string;
  finderCccdEncrypted: string;
  finderCccdMasked: string;
  finderCccdHash: string;
  finderConfirmedAt: Date | null;
  ownerUserId: string;
  lockedAt?: Date | null;
  clearOwnerConfirmedAt?: boolean;
}

export interface ConfirmOwnerMinutesRecord {
  appointmentId: string;
  ownerUserId: string;
  ownerFullName: string;
  ownerPhone: string;
  ownerCccdEncrypted: string;
  ownerCccdMasked: string;
  ownerCccdHash: string;
  ownerConfirmedAt: Date | null;
  status: HandoverMinutesStatus;
  lockedAt: Date | null;
}

export interface StaffDirectHandoverFilter {
  status?: "ALL" | "AWAITING" | "PENDING_OWNER" | "COMPLETED" | "DISPUTED" | "CANCELLED";
  q?: string;
  page?: number;
  pageSize?: number;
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
  appointmentStatus: AppointmentStatus;
  proposedAt: string;
  location: string | null;
  finderName: string;
  ownerName: string;
  finderResponse: HandoverResponse;
  ownerResponse: HandoverResponse;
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

export interface Appointment {
  id: string; claimId: string; postId: string; title: string; proposerId: string;
  finderId: string; ownerId: string; status: AppointmentStatus; proposedAt: string;
  handoverPointId: string | null; location: string | null; version: number;
  itemImageUrl: string | null;
  finderResponse: HandoverResponse; ownerResponse: HandoverResponse;
  noShowUserId: string | null; custodyAuthorized: boolean; completedAt: string | null;
  handoverMinutes?: HandoverMinutesSummary | null;
  events: Array<{ id: string; action: string; actorId: string | null; createdAt: string; note?: string | null }>;
}
export interface AppointmentContext {
  claimId: string; postId: string; finderId: string; ownerId: string;
  eligible: boolean; blocked: boolean;
}
export interface AppointmentRepository {
  schemaReady(): Promise<boolean>;
  minutesSchemaReady?(): Promise<boolean>;
  context(claimId: string, tx: TransactionContext): Promise<AppointmentContext | null>;
  assertSafe(context: AppointmentContext, tx: TransactionContext): Promise<boolean>;
  find(id: string, tx?: TransactionContext): Promise<Appointment | null>;
  list(userId: string, page: number, claimId?: string): Promise<{ results: Appointment[]; total: number }>;
  replay(actorId: string, key: string, tx: TransactionContext): Promise<{ appointmentId: string; hash: string } | null>;
  create(input: { id: string; claimId: string; postId: string; proposerId: string; proposedAt: Date; handoverPointId: string | null; customLocation: string | null }, tx: TransactionContext): Promise<void>;
  active(claimId: string, tx: TransactionContext): Promise<boolean>;
  pointExists(id: string, tx: TransactionContext): Promise<boolean>;
  checkSlotAvailability?(handoverPointId: string, proposedAt: Date, tx: TransactionContext): Promise<boolean>;
  update(appointment: Appointment, now: Date, tx: TransactionContext): Promise<void>;
  event(input: { id: string; appointmentId: string; actorId: string | null; action: string; key?: string; hash?: string; note?: string }, tx: TransactionContext): Promise<void>;
  dueReminders(now: Date, leadMinutes: number): Promise<string[]>;
  markReminded(id: string, now: Date, tx: TransactionContext): Promise<boolean>;
  findMinutes?(appointmentId: string, tx?: TransactionContext): Promise<StoredHandoverMinutes | null>;
  findMinutesPrefill?(appointmentId: string, tx?: TransactionContext): Promise<HandoverMinutesPrefillData | null>;
  upsertFinderMinutes?(input: UpsertFinderMinutesRecord, tx: TransactionContext): Promise<void>;
  confirmOwnerMinutes?(input: ConfirmOwnerMinutesRecord, tx: TransactionContext): Promise<void>;
  markMinutesDisputed?(appointmentId: string, reason: string | null, tx: TransactionContext): Promise<void>;
  markMinutesCancelled?(appointmentId: string, tx: TransactionContext): Promise<void>;
  isStaffOrAdmin?(userId: string): Promise<boolean>;
  listDirectHandoversForStaff?(filter: StaffDirectHandoverFilter): Promise<{ results: StaffDirectHandoverListItem[]; total: number; counts: StaffDirectHandoverCounts }>;
  findDirectHandoverForStaff?(appointmentId: string): Promise<{ appointment: Appointment; minutes: StoredHandoverMinutes | null } | null>;
}
