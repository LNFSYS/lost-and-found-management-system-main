import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createAppointmentUseCases } from "./appointment.use-cases.js";
import type { Appointment, AppointmentRepository, StoredHandoverMinutes } from "./appointment.repository.port.js";
import type { TransactionContext } from "../../../shared/application/transaction.js";
import { createPiiCipher } from "../../../shared/infrastructure/security.js";
import type { AdminAuditRepository } from "../../admin/application/index.js";
import type { NotificationEmailQueue, NotificationRepository } from "../../notifications/application/index.js";

function fixture(realtimeDeliveries?: string[]) {
  let time=new Date("2026-10-06T01:00:00Z");let safe=true;let ready=true;let inTransaction=false;
  const a:Appointment={id:"appointment",claimId:"claim",postId:"post",title:"Keys",finderId:"finder",ownerId:"owner",proposerId:"finder",status:"ACCEPTED",
    proposedAt:"2026-10-06T00:30:00Z",handoverPointId:"point",location:"Desk",itemImageUrl:null,version:1,finderResponse:"PENDING",ownerResponse:"PENDING",noShowUserId:null,custodyAuthorized:false,completedAt:null,events:[]};
  const requests=new Map<string,{appointmentId:string;hash:string}>();let updates=0;let reminders=0;const emails:string[]=[];
  const repo:AppointmentRepository={schemaReady:async()=>ready,context:async()=>({claimId:"claim",postId:"post",finderId:"finder",ownerId:"owner",eligible:true,blocked:false}),assertSafe:async()=>safe,
    find:async(_id,tx)=>{assert.ok(!inTransaction||tx,"Never reacquire a pool connection while holding a transaction");return structuredClone(a);},list:async()=>({results:[a],total:1}),replay:async(user,key)=>requests.get(`${user}:${key}`)??null,
    create:async()=>{},active:async()=>false,pointExists:async()=>true,
    update:async(value)=>{Object.assign(a,value);updates++;},event:async e=>{if(e.key)requests.set(`${e.actorId}:${e.key}`,{appointmentId:e.appointmentId,hash:e.hash!});a.events.push({id:e.id,action:e.action,actorId:e.actorId,createdAt:time.toISOString()});},
    dueReminders:async()=>[a.id],markReminded:async()=>{if(reminders)return false;reminders++;return true;}};
  const notifications:NotificationRepository={create:async input=>({id:randomUUID(),type:input.type,title:input.title,body:null,entityType:input.entityType!,entityId:input.entityId!,isRead:false,readAt:null,createdAt:time.toISOString()}),
    listForUser:async()=>[],countUnreadForUser:async()=>0,markRead:async()=>true,markAllRead:async()=>0};
  const emailQueue:NotificationEmailQueue={enqueue:async input=>{emails.push(input.recipientUserId);},cancelForNotification:async()=>0,cancelForRoom:async()=>0,cancelForUser:async()=>0};
  const service=createAppointmentUseCases({repository:repo,transaction:async work=>{inTransaction=true;try{return await work({} as TransactionContext);}finally{inTransaction=false;}},id:randomUUID,hash:x=>x,notifications,emails:emailQueue,now:()=>time,
    realtimeNotifier:realtimeDeliveries ? {publishNotification:input=>{assert.equal(inTransaction,false,"Publish only after the transaction completes");realtimeDeliveries.push(`${input.userId}:${input.notification.type}:${input.workflow}`);}} : undefined});
  return {service,a,repo,emails,updates:()=>updates,setSafe:(v:boolean)=>{safe=v;},setReady:(v:boolean)=>{ready=v;},setTime:(v:string)=>{time=new Date(v);}};
}
test("Only the actual Finder/owner can acknowledge; Staff is not a substitute",async()=>{const f=fixture();await assert.rejects(f.service.act("staff",f.a.id,{action:"CONFIRM",version:1,requestKey:randomUUID(),physicallyChecked:true}),{code:"forbidden"});assert.equal(f.updates(),0);});
test("Finder alone cannot resolve the item; both physical confirmations are required",async()=>{const f=fixture();const first=await f.service.act("finder",f.a.id,{action:"CONFIRM",version:1,requestKey:randomUUID(),physicallyChecked:true});assert.equal(first.status,"ACCEPTED");const second=await f.service.act("owner",f.a.id,{action:"CONFIRM",version:2,requestKey:randomUUID(),physicallyChecked:true});assert.equal(second.status,"COMPLETED");assert.ok(second.events.some(e=>e.action==="RETURN_COMPLETED"));});
test("Conflicting confirmations stay active and preserve the correction history",async()=>{const f=fixture();await f.service.act("finder",f.a.id,{action:"CONFIRM",version:1,requestKey:randomUUID(),physicallyChecked:true});await f.service.act("owner",f.a.id,{action:"DISPUTE",version:2,requestKey:randomUUID()});assert.equal(f.a.status,"ACCEPTED");assert.equal(f.a.completedAt,null);await f.service.act("owner",f.a.id,{action:"CONFIRM",version:3,requestKey:randomUUID(),physicallyChecked:true});assert.equal(f.a.status,"COMPLETED");assert.ok(f.a.events.some(e=>e.action==="OWNER_DISPUTE"));});
test("Lost acknowledgement retry replays one operation without duplicate notification",async()=>{const f=fixture();const input={action:"CONFIRM" as const,version:1,requestKey:randomUUID(),physicallyChecked:true};await f.service.act("finder",f.a.id,input);await f.service.act("finder",f.a.id,input);assert.equal(f.updates(),1);assert.equal(f.emails.length,2);await assert.rejects(f.service.act("finder",f.a.id,{...input,action:"DISPUTE"}),{code:"conflict"});});
test("Stale versions cannot change another participant's decision",async()=>{const f=fixture();f.a.version=2;await assert.rejects(f.service.act("owner",f.a.id,{action:"CONFIRM",version:1,requestKey:randomUUID(),physicallyChecked:true}),{code:"conflict"});assert.equal(f.updates(),0);});
test("No-show is a one-sided observation after grace, not a completed return",async()=>{const f=fixture();f.setTime("2026-10-06T00:40:00Z");await assert.rejects(f.service.act("owner",f.a.id,{action:"NO_SHOW",version:1,requestKey:randomUUID()}),{code:"conflict"});f.setTime("2026-10-06T01:00:00Z");await f.service.act("owner",f.a.id,{action:"NO_SHOW",version:1,requestKey:randomUUID()});assert.equal(f.a.status,"CANCELLED");assert.equal(f.a.noShowUserId,"finder");assert.equal(f.a.completedAt,null);});
test("Custody, legal hold, competing claims or disputes block direct completion",async()=>{const f=fixture();f.setSafe(false);await assert.rejects(f.service.act("finder",f.a.id,{action:"CONFIRM",version:1,requestKey:randomUUID(),physicallyChecked:true}),{code:"conflict"});assert.equal(f.updates(),0);});
test("Confirmed handover cannot be silently cancelled or marked no-show",async()=>{const f=fixture();f.a.finderResponse="CONFIRMED";for(const action of ["CANCEL","NO_SHOW"] as const)await assert.rejects(f.service.act("owner",f.a.id,{action,version:1,requestKey:randomUUID()}),{code:"conflict"});});
test("Photo eligibility does not replace physical review while allowing flexible confirmation once accepted",async()=>{const f=fixture();await assert.rejects(f.service.act("finder",f.a.id,{action:"CONFIRM",version:1,requestKey:randomUUID()}),{code:"invalid_input"});f.a.proposedAt="2026-10-07T00:30:00Z";const confirmed=await f.service.act("finder",f.a.id,{action:"CONFIRM",version:1,requestKey:randomUUID(),physicallyChecked:true});assert.equal(confirmed.finderResponse,"CONFIRMED");});
test("Only the counterpart accepts the proposal",async()=>{const f=fixture();f.a.status="PENDING";f.a.proposedAt="2026-10-07T00:30:00Z";await assert.rejects(f.service.act("finder",f.a.id,{action:"ACCEPT",version:1,requestKey:randomUUID()}),{code:"conflict"});const a=await f.service.act("owner",f.a.id,{action:"ACCEPT",version:1,requestKey:randomUUID()});assert.equal(a.status,"ACCEPTED");});
test("Reminder is queued once for both participants, never after completion",async()=>{const f=fixture();f.a.proposedAt="2026-10-06T01:20:00Z";assert.equal((await f.service.queueReminders()).queued,1);assert.equal((await f.service.queueReminders()).queued,0);assert.deepEqual(f.emails,["finder","owner"]);f.a.status="COMPLETED";assert.equal((await f.service.queueReminders()).queued,0);});
test("Missing forward schema is reported as actionable 503, not ignored",async()=>{const f=fixture();f.setReady(false);await assert.rejects(f.service.list("finder"),{code:"unavailable"});});

test("Legacy appointments cannot be modified through a forged API action",async()=>{const f=fixture();f.a.version=0;
  await assert.rejects(f.service.act("finder",f.a.id,{action:"CANCEL",version:0,requestKey:randomUUID(),reason:"Legacy cancellation"}),{code:"conflict"});assert.equal(f.updates(),0);
});
test("Mutual negative review may cancel with reason without fabricating physical receipt",async()=>{const f=fixture();f.a.finderResponse="DISPUTED";f.a.ownerResponse="DISPUTED";
  await f.service.act("owner",f.a.id,{action:"CANCEL",version:1,requestKey:randomUUID(),reason:"Both reviewed: no valid handover"});assert.equal(f.a.status,"CANCELLED");assert.equal(f.a.completedAt,null);
});

test("Custom locations are normalized, stored without a desk and replayed once", async () => {
  const f=fixture();let writes=0;
  f.repo.pointExists=async()=>{throw new Error("Custom location must not require a desk");};
  f.repo.create=async input=>{writes++;f.a.handoverPointId=input.handoverPointId;f.a.location=input.customLocation;};
  const input={claimId:"claim",proposedAt:"2026-10-07T00:30:00Z",customLocation:"  Library entrance  ",requestKey:randomUUID()};
  assert.equal((await f.service.create("finder",input)).location,"Library entrance");
  await f.service.create("finder",{...input,customLocation:"Library entrance"});
  assert.equal(writes,1);assert.equal(f.a.handoverPointId,null);assert.equal(f.emails.length,2);
  await assert.rejects(f.service.create("finder",{...input,customLocation:"Main gate"}),{code:"conflict"});
});

test("Custom location cannot bypass eligibility, authorization or active appointment gates", async () => {
  const input={claimId:"claim",proposedAt:"2026-10-07T00:30:00Z",customLocation:"Library entrance",requestKey:randomUUID()};
  const f=fixture();await assert.rejects(f.service.create("staff",input),{code:"forbidden"});
  f.setSafe(false);await assert.rejects(f.service.create("finder",input),{code:"conflict"});
  f.setSafe(true);f.repo.active=async()=>true;await assert.rejects(f.service.create("finder",input),{code:"conflict"});
});

test("Proposal requires exactly one valid location and preserves existing point payloads", async () => {
  const f=fixture();let writes=0;
  f.repo.create=async input=>{writes++;assert.equal(input.customLocation,null);assert.equal(input.handoverPointId,"point");};
  const base={claimId:"claim",proposedAt:"2026-10-07T00:30:00Z",requestKey:randomUUID()};
  for(const location of [{},{customLocation:"  "},{customLocation:"ab"},{customLocation:"x".repeat(256)},
    {customLocation:"Library\nentrance"},{handoverPointId:"point",customLocation:"Library entrance"}]){
    await assert.rejects(f.service.create("finder",{...base,...location}),{code:"invalid_input"});
  }
  await f.service.create("finder",{...base,handoverPointId:"point"});assert.equal(writes,1);
});

for (const location of [{handoverPointId:"point"},{customLocation:"Library entrance"}]) {
  test(`Proposal with ${"customLocation" in location ? "custom location" : "handover point"} publishes once after commit`, async () => {
    const deliveries:string[]=[];
    const f=fixture(deliveries);let writes=0;
    f.repo.create=async input=>{writes++;f.a.handoverPointId=input.handoverPointId;f.a.location=input.customLocation ?? "Desk";};
    const input={claimId:"claim",proposedAt:"2026-10-07T00:30:00Z",requestKey:randomUUID(),...location};
    const first=await f.service.create("finder",input);
    assert.equal(first.handoverPointId,"handoverPointId" in location ? "point" : null);
    assert.equal(first.location,"customLocation" in location ? "Library entrance" : "Desk");
    assert.deepEqual(deliveries,["finder:APPOINTMENT_PROPOSED:APPOINTMENT","owner:APPOINTMENT_PROPOSED:APPOINTMENT"]);
    await f.service.create("finder",input);
    assert.equal(writes,1);assert.equal(deliveries.length,2);assert.equal(f.emails.length,2);
  });
}

test("Failed proposal transaction does not publish realtime notifications", async () => {
  const deliveries:string[]=[];
  const f=fixture(deliveries);
  f.repo.create=async()=>{throw new Error("Controlled transaction failure");};
  await assert.rejects(f.service.create("finder",{claimId:"claim",proposedAt:"2026-10-07T00:30:00Z",customLocation:"Library entrance",requestKey:randomUUID()}),/Controlled transaction failure/);
  assert.deepEqual(deliveries,[]);assert.deepEqual(f.emails,[]);
});

test("Proposal rejects overlapping time slot when handover point slot is already booked", async () => {
  const f = fixture();
  f.repo.checkSlotAvailability = async () => false;
  const input = {
    claimId: "claim",
    proposedAt: "2026-10-07T00:30:00Z",
    handoverPointId: "desk-alpha",
    requestKey: randomUUID()
  };
  await assert.rejects(
    f.service.create("finder", input),
    (error: unknown) => error instanceof Error && "code" in error && error.code === "conflict"
  );
});

function minutesFixture() {
  let time = new Date("2026-10-06T01:00:00Z");
  let inTransaction = false;
  let storedMinutes: StoredHandoverMinutes | null = null;
  const auditLogs: Array<Parameters<AdminAuditRepository["record"]>[0]> = [];
  const cipher = createPiiCipher("unit-test-minutes-secret");

  const a: Appointment = {
    id: "11111111-1111-4111-8111-111111111111",
    claimId: "claim",
    postId: "post",
    title: "Ví da màu nâu",
    finderId: "finder",
    ownerId: "owner",
    proposerId: "finder",
    status: "ACCEPTED",
    proposedAt: "2026-10-06T00:30:00Z",
    handoverPointId: null,
    location: "Sảnh thư viện Gamma",
    itemImageUrl: null,
    version: 1,
    finderResponse: "PENDING",
    ownerResponse: "PENDING",
    noShowUserId: null,
    custodyAuthorized: false,
    completedAt: null,
    events: []
  };

  const requests = new Map<string, { appointmentId: string; hash: string }>();
  const repo: AppointmentRepository = {
    schemaReady: async () => true,
    minutesSchemaReady: async () => true,
    context: async () => ({ claimId: "claim", postId: "post", finderId: "finder", ownerId: "owner", eligible: true, blocked: false }),
    assertSafe: async () => true,
    find: async () => structuredClone(a),
    list: async () => ({ results: [a], total: 1 }),
    replay: async (user, key) => requests.get(`${user}:${key}`) ?? null,
    create: async () => {},
    active: async () => false,
    pointExists: async () => true,
    update: async (value) => { Object.assign(a, value); },
    event: async (e) => {
      if (e.key) requests.set(`${e.actorId}:${e.key}`, { appointmentId: e.appointmentId, hash: e.hash! });
      a.events.push({ id: e.id, action: e.action, actorId: e.actorId, createdAt: time.toISOString(), note: e.note ?? null });
    },
    dueReminders: async () => [],
    markReminded: async () => false,
    findMinutes: async () => (storedMinutes ? structuredClone(storedMinutes) : null),
    findMinutesPrefill: async () => ({
      itemTitle: "Ví da màu nâu",
      handoverLocation: "Sảnh thư viện Gamma",
      handoverAt: a.proposedAt,
      finderFullName: "Nguyễn Văn Nhặt",
      finderPhone: "0905111222",
      ownerFullName: "Trần Thị Mất",
      ownerPhone: "0905333444"
    }),
    upsertFinderMinutes: async (input) => {
      storedMinutes = {
        id: input.id,
        appointmentId: input.appointmentId,
        documentNumber: input.documentNumber,
        status: input.status,
        version: (storedMinutes?.version ?? 0) + 1,
        itemTitle: input.itemTitle,
        itemQuantity: input.itemQuantity,
        accessories: input.accessories,
        conditionNotes: input.conditionNotes,
        handoverContent: input.handoverContent,
        handoverLocation: input.handoverLocation,
        handoverAt: input.handoverAt.toISOString(),
        finderUserId: input.finderUserId,
        finderFullName: input.finderFullName,
        finderPhone: input.finderPhone,
        finderCccdEncrypted: input.finderCccdEncrypted,
        finderCccdMasked: input.finderCccdMasked,
        finderCccdHash: input.finderCccdHash,
        finderConfirmedAt: input.finderConfirmedAt ? input.finderConfirmedAt.toISOString() : null,
        ownerUserId: input.ownerUserId,
        ownerFullName: storedMinutes?.ownerFullName ?? null,
        ownerPhone: storedMinutes?.ownerPhone ?? null,
        ownerCccdEncrypted: storedMinutes?.ownerCccdEncrypted ?? null,
        ownerCccdMasked: storedMinutes?.ownerCccdMasked ?? null,
        ownerCccdHash: storedMinutes?.ownerCccdHash ?? null,
        ownerConfirmedAt: input.clearOwnerConfirmedAt ? null : (storedMinutes?.ownerConfirmedAt ?? null),
        disputeReason: null,
        lockedAt: input.lockedAt ? input.lockedAt.toISOString() : null,
        createdAt: storedMinutes?.createdAt ?? time.toISOString(),
        updatedAt: time.toISOString()
      };
    },
    confirmOwnerMinutes: async (input) => {
      assert.ok(storedMinutes);
      storedMinutes = {
        ...storedMinutes,
        ownerFullName: input.ownerFullName,
        ownerPhone: input.ownerPhone,
        ownerCccdEncrypted: input.ownerCccdEncrypted,
        ownerCccdMasked: input.ownerCccdMasked,
        ownerCccdHash: input.ownerCccdHash,
        ownerConfirmedAt: input.ownerConfirmedAt ? input.ownerConfirmedAt.toISOString() : null,
        status: input.status,
        disputeReason: null,
        lockedAt: input.lockedAt ? input.lockedAt.toISOString() : null,
        version: storedMinutes.version + 1,
        updatedAt: time.toISOString()
      };
    },
    markMinutesDisputed: async (_id, reason) => {
      if (storedMinutes) {
        storedMinutes.status = "DISPUTED";
        storedMinutes.disputeReason = reason;
      }
    },
    isStaffOrAdmin: async (userId) => userId === "staff",
    listDirectHandoversForStaff: async () => ({
      results: storedMinutes
        ? [{
            appointmentId: a.id,
            claimId: a.claimId,
            postId: a.postId,
            itemTitle: a.title,
            appointmentStatus: a.status,
            proposedAt: a.proposedAt,
            location: a.location,
            finderName: storedMinutes.finderFullName,
            ownerName: storedMinutes.ownerFullName ?? "Trần Thị Mất",
            finderResponse: a.finderResponse,
            ownerResponse: a.ownerResponse,
            completedAt: a.completedAt,
            minutes: {
              id: storedMinutes.id,
              documentNumber: storedMinutes.documentNumber,
              status: storedMinutes.status,
              finderCccdMasked: storedMinutes.finderCccdMasked,
              ownerCccdMasked: storedMinutes.ownerCccdMasked,
              finderConfirmedAt: storedMinutes.finderConfirmedAt,
              ownerConfirmedAt: storedMinutes.ownerConfirmedAt,
              disputeReason: storedMinutes.disputeReason,
              lockedAt: storedMinutes.lockedAt,
              updatedAt: storedMinutes.updatedAt
            }
          }]
        : [],
      total: storedMinutes ? 1 : 0,
      counts: { total: 1, awaiting: 0, pendingOwner: 0, completed: 1, disputed: 0 }
    }),
    findDirectHandoverForStaff: async () => ({ appointment: structuredClone(a), minutes: storedMinutes ? structuredClone(storedMinutes) : null })
  };

  const notifications: NotificationRepository = {
    create: async (input) => ({ id: randomUUID(), type: input.type, title: input.title, body: null, entityType: input.entityType!, entityId: input.entityId!, isRead: false, readAt: null, createdAt: time.toISOString() }),
    listForUser: async () => [],
    countUnreadForUser: async () => 0,
    markRead: async () => true,
    markAllRead: async () => 0
  };
  const emails: NotificationEmailQueue = { enqueue: async () => {}, cancelForNotification: async () => 0, cancelForRoom: async () => 0, cancelForUser: async () => 0 };

  const chatMessages: Array<{ claimId: string; senderId: string; content: string; published: boolean }> = [];
  const service = createAppointmentUseCases({
    repository: repo,
    transaction: async (work) => { inTransaction = true; try { return await work({} as TransactionContext); } finally { inTransaction = false; } },
    id: randomUUID,
    hash: (x) => x,
    notifications,
    emails,
    piiCipher: cipher,
    adminAuditRepository: { record: async (entry) => { auditLogs.push(entry); } },
    chatMessenger: {
      async postSystemMessage(input) {
        const entry = { claimId: input.claimId, senderId: input.senderId, content: input.content, published: false };
        chatMessages.push(entry);
        return { roomId: "room-1", message: entry };
      },
      async publishMessage(_roomId, message) {
        (message as { published: boolean }).published = true;
      }
    },
    now: () => time
  });

  return { service, a, auditLogs, chatMessages, getStored: () => storedMinutes, setTime: (iso: string) => { time = new Date(iso); } };
}

test("Direct handover minutes: draft before meeting, CCCD encryption, dual confirmation, lock and Staff audit", async () => {
  const f = minutesFixture();
  // Before meeting time, Finder can save a draft
  f.a.proposedAt = "2026-10-06T02:00:00Z";
  const draft = await f.service.saveMinutesDraft("finder", f.a.id, {
    itemTitle: "Ví da màu nâu",
    itemQuantity: 1,
    accessories: "Có thẻ sinh viên bên trong",
    conditionNotes: "Nguyên vẹn, không rách",
    handoverContent: "Hai bên thống nhất bàn giao trực tiếp tại sảnh thư viện Gamma.",
    handoverLocation: "Sảnh thư viện Gamma",
    finderFullName: "Nguyễn Văn Nhặt",
    finderPhone: "0905111222",
    finderCccd: "048203001234",
    version: 1
  });
  assert.equal(draft.minutes?.status, "DRAFT");
  assert.equal(draft.minutes?.finder.cccdMasked, "********1234");
  assert.ok(!f.getStored()!.finderCccdEncrypted.includes("048203001234"));

  // Invalid 11-digit CCCD is rejected
  await assert.rejects(f.service.saveMinutesDraft("finder", f.a.id, {
    itemTitle: "Ví da màu nâu",
    conditionNotes: "Nguyên vẹn, không rách",
    handoverContent: "Hai bên thống nhất bàn giao trực tiếp tại sảnh thư viện Gamma.",
    handoverLocation: "Sảnh thư viện Gamma",
    finderFullName: "Nguyễn Văn Nhặt",
    finderPhone: "0905111222",
    finderCccd: "04820300123"
  }), { code: "invalid_input" });

  // Both Finder and Owner can draft info first (without signing yet), then either side can sign later
  const ownerDraft = await f.service.saveMinutesDraft("owner", f.a.id, {
    ownerFullName: "Trần Thị Mất",
    ownerPhone: "0905333444",
    ownerCccd: "048203005678",
    version: 1
  });
  assert.equal(ownerDraft.minutes?.status, "DRAFT");
  assert.equal(ownerDraft.minutes?.owner.cccdMasked, "********5678");
  assert.equal(ownerDraft.minutes?.finder.confirmedAt, null);
  assert.equal(ownerDraft.minutes?.owner.confirmedAt, null);

  // Finder confirms using already-saved minutes + CCCD
  const step1 = await f.service.confirmMinutes("finder", f.a.id, {
    version: 1,
    requestKey: randomUUID(),
    physicallyChecked: true
  });
  assert.equal(step1.appointment.status, "ACCEPTED");
  assert.equal(step1.appointment.finderResponse, "CONFIRMED");
  assert.equal(step1.minutes.minutes?.status, "PENDING_OWNER");

  // Owner signs using already-saved Owner info -> COMPLETED + LOCKED
  const step2 = await f.service.confirmMinutes("owner", f.a.id, {
    version: step1.appointment.version,
    requestKey: randomUUID(),
    physicallyChecked: true
  });
  assert.equal(step2.appointment.status, "COMPLETED");
  assert.equal(step2.minutes.minutes?.status, "CONFIRMED");
  assert.equal(f.chatMessages.length, 4);
  assert.ok(f.chatMessages.every(m => m.published));
  assert.match(f.chatMessages[0].content, /Người nhặt đã lập thông tin biên bản/);
  assert.match(f.chatMessages[1].content, /Người mất đã điền thông tin Bên nhận/);
  assert.match(f.chatMessages[2].content, /Người nhặt đã ký xác nhận đã giao đồ/);
  assert.match(f.chatMessages[3].content, /Người mất đã ký xác nhận đã nhận đồ/);
  assert.equal(step2.minutes.minutes?.owner.cccdMasked, "********5678");
  assert.equal(step2.minutes.minutes?.finder.cccd, "048203001234");
  assert.equal(step2.minutes.minutes?.owner.cccd, "048203005678");
  assert.ok(step2.minutes.minutes?.lockedAt);

  // Staff list sees masked CCCDs only; inspect requires reason and records audit log
  await assert.rejects(f.service.listDirectHandoversForStaff("outsider", {}), { code: "forbidden" });
  const staffList = await f.service.listDirectHandoversForStaff("staff", {});
  assert.equal(staffList.total, 1);
  assert.ok(!JSON.stringify(staffList).includes("048203001234"));
  assert.ok(!JSON.stringify(staffList).includes("048203005678"));
  assert.equal(staffList.results[0].minutes?.finderCccdMasked, "********1234");

  await assert.rejects(f.service.inspectDirectHandoverForStaff("staff", f.a.id, "short"), { code: "invalid_input" });
  const inspected = await f.service.inspectDirectHandoverForStaff("staff", f.a.id, "Kiểm tra đối soát theo phản ánh tại quầy DVSV");
  assert.equal(inspected.minutes?.finder.cccd, "048203001234");
  assert.equal(inspected.minutes?.owner.cccd, "048203005678");
  assert.equal(f.auditLogs.length, 1);
  assert.equal(f.auditLogs[0].action, "STAFF_DIRECT_HANDOVER_ACCESSED");
});

test("Direct handover minutes: Owner dispute unlocks Finder revision and resets responses", async () => {
  const f = minutesFixture();
  const s1 = await f.service.confirmMinutes("finder", f.a.id, {
    version: 1,
    requestKey: randomUUID(),
    physicallyChecked: true,
    itemTitle: "Ví da màu nâu",
    conditionNotes: "Nguyên vẹn",
    handoverContent: "Bàn giao tại sảnh thư viện.",
    handoverLocation: "Sảnh thư viện Gamma",
    finderFullName: "Nguyễn Văn Nhặt",
    finderPhone: "0905111222",
    finderCccd: "048203001234"
  });
  const disputed = await f.service.act("owner", f.a.id, {
    action: "DISPUTE",
    version: s1.appointment.version,
    requestKey: randomUUID(),
    reason: "Thiếu thẻ ngân hàng bên trong ví"
  });
  assert.equal(disputed.ownerResponse, "DISPUTED");
  assert.equal(f.getStored()?.status, "DISPUTED");

  const revised = await f.service.saveMinutesDraft("finder", f.a.id, {
    itemTitle: "Ví da màu nâu",
    accessories: "Không kèm thẻ ngân hàng",
    conditionNotes: "Nguyên vẹn, chỉ còn giấy tờ xe",
    handoverContent: "Đã đối chiếu lại cùng người mất, chỉ có giấy tờ xe.",
    handoverLocation: "Sảnh thư viện Gamma",
    finderFullName: "Nguyễn Văn Nhặt",
    finderPhone: "0905111222",
    finderCccd: "048203001234",
    version: disputed.version
  });
  assert.equal(revised.minutes?.status, "DRAFT");
  assert.equal(f.a.finderResponse, "PENDING");
  assert.equal(f.a.ownerResponse, "PENDING");
});
