import { useEffect, useState } from "react";
import { collection, collectionGroup, deleteDoc, deleteField, doc, documentId, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { auth, db, functions } from "../lib/firebase";
import { STAFF_AGREEMENT_VERSION } from "../legalText";

// Field Staff Logins (2026-10-27). Staff grants live at
// fields/{fieldId}/staff/{uid} (created only by the acceptStaffInvites Cloud
// Function); pending invites at fields/{fieldId}/staffInvites/{inviteId}
// (created only by inviteStaff). See firestore.rules and the project doc
// claude/atlas-staff-logins-scope.md.

export const STAFF_CAP = 20; // keep in sync with functions/staff.js

// This signed-in user's own staff grants, live — so an owner removing them
// takes effect on their screen right away. `loading` stays true until the
// first answer, so the app never flashes the owner role picker at staff.
export function useMyStaffGrants(uid) {
  const [grants, setGrants] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!uid) {
      setGrants([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      query(collectionGroup(db, "staff"), where("uid", "==", uid)),
      (snap) => {
        // Field crew (fields/{id}/staff) and organizer crew (owners/{id}/staff).
        setGrants(snap.docs.map((d) => {
          const crewKind = d.ref.parent.parent.parent.id === "owners" ? "organizer" : "field";
          const crewId = d.ref.parent.parent.id;
          return { id: d.id, path: d.ref.path, crewKind, crewId, ...(crewKind === "field" ? { fieldId: crewId } : {}), ...d.data() };
        }));
        setLoading(false);
      },
      (err) => {
        console.error("useMyStaffGrants error:", err);
        setGrants([]);
        setLoading(false);
      }
    );
    return unsub;
  }, [uid]);
  return { grants, grantsLoading: loading };
}

// Owner side: a field's staff and pending invites, live.
export function useFieldStaff(fieldId) {
  const [staff, setStaff] = useState([]);
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!fieldId) {
      setStaff([]);
      setInvites([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    let gotStaff = false;
    let gotInvites = false;
    const done = () => { if (gotStaff && gotInvites) setLoading(false); };
    const unsubStaff = onSnapshot(
      collection(db, "fields", fieldId, "staff"),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        setStaff(list);
        gotStaff = true;
        done();
      },
      (err) => { console.error("useFieldStaff staff error:", err); gotStaff = true; done(); }
    );
    const unsubInvites = onSnapshot(
      query(collection(db, "fields", fieldId, "staffInvites"), where("status", "==", "pending")),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setInvites(list);
        gotInvites = true;
        done();
      },
      (err) => { console.error("useFieldStaff invites error:", err); gotInvites = true; done(); }
    );
    return () => { unsubStaff(); unsubInvites(); };
  }, [fieldId]);
  return { staff, invites, staffLoading: loading };
}

export function staffErrorMessage(err) {
  const msg = err?.message || "";
  const code = err?.code || "";
  if (code.startsWith("functions/") && msg && !/^internal$/i.test(msg)) return msg;
  return "Something went wrong — try again, or reach out on Discord if it keeps happening.";
}

export async function inviteStaff(fieldId, name, email) {
  const res = await httpsCallable(functions, "inviteStaff")({ fieldId, name, email });
  return res.data;
}

export async function resendStaffInvite(fieldId, inviteId) {
  const res = await httpsCallable(functions, "inviteStaff")({ fieldId, resendInviteId: inviteId });
  return res.data;
}

export async function removeStaff(fieldId, staffUid) {
  await deleteDoc(doc(db, "fields", fieldId, "staff", staffUid));
}

export async function cancelStaffInvite(fieldId, inviteId) {
  await deleteDoc(doc(db, "fields", fieldId, "staffInvites", inviteId));
}

// Records acceptance of the current staff agreement on every grant that
// doesn't have it yet. Rules allow only these two fields, only by the staff
// member themselves, with the server's own timestamp.
export async function acceptStaffAgreement(grants) {
  const todo = grants.filter((g) => g.agreementVersion !== STAFF_AGREEMENT_VERSION);
  if (todo.length === 0) return;
  const batch = writeBatch(db);
  for (const g of todo) {
    batch.update(g.path ? doc(db, g.path) : doc(db, "fields", g.fieldId, "staff", g.id), {
      agreementVersion: STAFF_AGREEMENT_VERSION,
      agreementAcceptedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

// Runs once per sign-in. { status: "none" | "verify" | "accepted", ... }.
// checkOnly: true for the "I've confirmed it" button — reloads the Auth user
// first (picks up a link clicked on another device) and never re-sends.
export async function runAcceptStaffInvites({ checkOnly = false } = {}) {
  if (checkOnly && auth.currentUser) {
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
  }
  const res = await httpsCallable(functions, "acceptStaffInvites")(checkOnly ? { sendVerification: false } : {});
  return res.data || { status: "none" };
}

// ===========================================================================
// Staff controls (2026-11-29): crews for fields AND organizers, per-event
// assignments, "Can't make it", Pack List check. Rules + triggers are in
// atlas-players-app (firestore.rules, functions/index.js). Project doc
// claude/atlas-major-staff-scope.md. Keep this file identical in the owners
// app and the Major app.
// ===========================================================================

export const STAFF_JOBS = ["checkIn", "packCheck", "chrono"];
// Chrono isn't built yet (decision 29): stored, never shown.
export const VISIBLE_STAFF_JOBS = ["checkIn", "packCheck"];
export const STAFF_JOB_LABELS = { checkIn: "Check-in", packCheck: "Pack List", chrono: "Chrono" };
export const DECLINE_NOTE_MAX = 200;

export function cleanPerms(p, fill = true) {
  const src = p && typeof p === "object" ? p : {};
  const out = {};
  for (const j of STAFF_JOBS) out[j] = typeof src[j] === "boolean" ? src[j] : fill;
  return out;
}

function crewPath(scope) {
  return scope.kind === "organizer" ? ["owners", scope.id] : ["fields", scope.id];
}

// A crew list (people + pending invites), live. scope: { kind, id }.
export function useCrew(scope) {
  const kind = scope?.kind || null;
  const id = scope?.id || null;
  const [staff, setStaff] = useState([]);
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!kind || !id) { setStaff([]); setInvites([]); setLoading(false); return undefined; }
    setLoading(true);
    const [c, cid] = crewPath({ kind, id });
    let a = false;
    let b = false;
    const done = () => { if (a && b) setLoading(false); };
    const u1 = onSnapshot(collection(db, c, cid, "staff"), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((x, y) => (x.name || "").localeCompare(y.name || ""));
      setStaff(list); a = true; done();
    }, (err) => { console.error("useCrew staff error:", err); a = true; done(); });
    const u2 = onSnapshot(query(collection(db, c, cid, "staffInvites"), where("status", "==", "pending")), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((x, y) => (y.createdAt?.toMillis?.() || 0) - (x.createdAt?.toMillis?.() || 0));
      setInvites(list); b = true; done();
    }, (err) => { console.error("useCrew invites error:", err); b = true; done(); });
    return () => { u1(); u2(); };
  }, [kind, id]);
  return { staff, invites, crewLoading: loading };
}

export async function inviteCrew(scope, name, email) {
  const res = await httpsCallable(functions, "inviteStaff")({ scope, name, email });
  return res.data;
}
export async function resendCrewInvite(scope, inviteId) {
  const res = await httpsCallable(functions, "inviteStaff")({ scope, resendInviteId: inviteId });
  return res.data;
}
export async function removeCrewMember(scope, uid) {
  const [c, cid] = crewPath(scope);
  await deleteDoc(doc(db, c, cid, "staff", uid));
}
export async function cancelCrewInvite(scope, inviteId) {
  const [c, cid] = crewPath(scope);
  await deleteDoc(doc(db, c, cid, "staffInvites", inviteId));
}
// Permanent / default jobs (owner only, rules-checked).
export async function setCrewSettings(scope, uid, { permanent, defaultPermissions }) {
  const [c, cid] = crewPath(scope);
  const data = {};
  if (typeof permanent === "boolean") data.permanent = permanent;
  if (defaultPermissions) data.defaultPermissions = cleanPerms(defaultPermissions, false);
  await updateDoc(doc(db, c, cid, "staff", uid), data);
}

// One event's assignments, live: { [uid]: assignment }.
export function useEventAssignments(eventId) {
  const [byUid, setByUid] = useState({});
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!eventId) { setByUid({}); setLoading(false); return undefined; }
    setLoading(true);
    return onSnapshot(collection(db, "events", eventId, "staffAssignments"), (snap) => {
      const out = {};
      snap.docs.forEach((d) => { out[d.id] = { uid: d.id, ...d.data() }; });
      setByUid(out); setLoading(false);
    }, (err) => { console.error("useEventAssignments error:", err); setLoading(false); });
  }, [eventId]);
  return { assignments: byUid, assignmentsLoading: loading };
}

// Several events' assignments at once (crew schedule grid): { [eventId]: { [uid]: a } }.
export function useAssignmentsForEvents(eventIds) {
  const key = (eventIds || []).join(",");
  const [map, setMap] = useState({});
  useEffect(() => {
    const ids = key ? key.split(",") : [];
    setMap({});
    const unsubs = ids.map((eid) => onSnapshot(collection(db, "events", eid, "staffAssignments"), (snap) => {
      const out = {};
      snap.docs.forEach((d) => { out[d.id] = { uid: d.id, ...d.data() }; });
      setMap((m) => ({ ...m, [eid]: out }));
    }, (err) => console.error("useAssignmentsForEvents error:", err)));
    return () => unsubs.forEach((u) => u());
  }, [key]);
  return map;
}

export function assignmentOn(a) {
  return !!a && a.removed !== true && !a.declined;
}

// Owner writes (rules: from the event's own crew, or the venue's crew on a
// hosted Major; updatedBy must be the writer). `existing` keeps who first
// assigned them and the source; a decline is kept only when asked.
export async function saveAssignment(eventId, member, scope, { permissions, removed = false, keepDecline = false }, existing) {
  const me = auth.currentUser?.uid;
  const data = {
    uid: member.id || member.uid,
    name: String(member.name || "Staff").slice(0, 60),
    crewScope: { kind: scope.kind, id: scope.id },
    permissions: cleanPerms(permissions, false),
    source: existing?.source === "permanent" ? "permanent" : "manual",
    removed: !!removed,
    assignedBy: existing?.assignedBy || me,
    updatedBy: me,
    updatedAt: serverTimestamp(),
  };
  if (keepDecline && existing?.declined) data.declined = existing.declined;
  await setDoc(doc(db, "events", eventId, "staffAssignments", data.uid), data);
}

// "I'm running check-in myself" (Needs Attention dismiss).
export async function setStaffNotNeeded(eventId, value) {
  await updateDoc(doc(db, "events", eventId), { staffNotNeeded: value ? true : deleteField() });
}

// The signed-in crew member's own assignments, live, with eventId.
export function useMyAssignments(uid) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!uid) { setList([]); setLoading(false); return undefined; }
    setLoading(true);
    return onSnapshot(query(collectionGroup(db, "staffAssignments"), where("uid", "==", uid)), (snap) => {
      setList(snap.docs.map((d) => ({ eventId: d.ref.parent.parent.id, ...d.data() })));
      setLoading(false);
    }, (err) => { console.error("useMyAssignments error:", err); setList([]); setLoading(false); });
  }, [uid]);
  return { myAssignments: list, myAssignmentsLoading: loading };
}

// Event docs by id, live (staff home). Up to 30 per query.
export function useEventsByIds(ids) {
  const key = [...new Set(ids || [])].sort().join(",");
  const [events, setEvents] = useState({});
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const all = key ? key.split(",") : [];
    if (all.length === 0) { setEvents({}); setLoading(false); return undefined; }
    setLoading(true);
    const chunks = [];
    for (let i = 0; i < all.length; i += 30) chunks.push(all.slice(i, i + 30));
    let pending = chunks.length;
    const unsubs = chunks.map((chunk) => onSnapshot(query(collection(db, "events"), where(documentId(), "in", chunk)), (snap) => {
      setEvents((m) => {
        const next = { ...m };
        chunk.forEach((id) => { delete next[id]; });
        snap.docs.forEach((d) => { next[d.id] = { id: d.id, ...d.data() }; });
        return next;
      });
      pending -= 1; if (pending <= 0) setLoading(false);
    }, (err) => { console.error("useEventsByIds error:", err); setLoading(false); }));
    return () => unsubs.forEach((u) => u());
  }, [key]);
  return { eventsById: events, eventsByIdLoading: loading };
}

// "Can't make it" (staff only, before the event's day).
export async function declineAssignment(eventId, note) {
  const me = auth.currentUser?.uid;
  await updateDoc(doc(db, "events", eventId, "staffAssignments", me), {
    declined: { at: serverTimestamp(), note: String(note || "").slice(0, DECLINE_NOTE_MAX) },
    updatedBy: me,
    updatedAt: serverTimestamp(),
  });
}
export async function undoDecline(eventId) {
  const me = auth.currentUser?.uid;
  await updateDoc(doc(db, "events", eventId, "staffAssignments", me), { declined: deleteField(), updatedBy: me, updatedAt: serverTimestamp() });
}

// Is the event's staff day open now? Stored window, else its local dates.
export function staffDayOpenClient(ev, nowMs = Date.now()) {
  const s = ev?.staffWindow?.startAt?.toMillis?.();
  const e = ev?.staffWindow?.endAt?.toMillis?.();
  if (typeof s === "number" && typeof e === "number") return nowMs >= s && nowMs < e;
  const d = new Date(nowMs);
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return !!ev?.date && ev.date <= today && today <= (ev.endDate || ev.date);
}
export function staffDayStartedClient(ev, nowMs = Date.now()) {
  const s = ev?.staffWindow?.startAt?.toMillis?.();
  if (typeof s === "number") return nowMs >= s;
  const d = new Date(nowMs);
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return !!ev?.date && ev.date <= today;
}

// Pack List check (server callables).
export async function loadPackCheck(eventId, uid) {
  const res = await httpsCallable(functions, "getPackCheck")({ eventId, uid });
  return res.data;
}
// 2026-12-18 rework: sends the green (seen) required items; `missing` too,
// so a server that hasn't been redeployed yet still records it correctly.
export async function savePackCheck(eventId, uid, attendeeKey, status, verified = [], missing = []) {
  const res = await httpsCallable(functions, "recordPackCheck")({ eventId, uid, attendeeKey, status, verified, missing });
  return res.data;
}

// Needs Attention items from the server-kept staffSummary (decision 20, 27):
// events on sale (published, upcoming). onOpen(ev) opens the Staff tab.
export function staffAttentionItems(events, onOpen, todayStr) {
  const out = [];
  for (const ev of events || []) {
    if (!ev || ev.draft || ev.deleted || ev.canceled || !ev.date || (ev.endDate || ev.date) < todayStr) continue;
    const s = ev.staffSummary || { assigned: 0, checkIn: 0, packCheck: 0, notReady: [], declined: [] };
    const title = ev.title || "Event";
    if ((s.assigned || 0) === 0 && ev.staffNotNeeded !== true) {
      out.push({ key: `crew-none-${ev.id}`, kind: "none", ev, title: `No crew yet: ${title}`, sub: "Put your crew on it, or mark that you're running check-in yourself" });
    }
    for (const d of s.declined || []) {
      out.push({ key: `crew-decl-${ev.id}-${d.uid}`, kind: "declined", ev, title: `${d.name || "A crew member"} can't make it: ${title}`, sub: d.note ? `"${d.note}"` : "Put someone else on, or put them back" });
    }
    if ((s.notReady || []).length > 0) {
      const names = s.notReady.map((n) => n.name).filter(Boolean);
      out.push({ key: `crew-ready-${ev.id}`, kind: "notReady", ev, title: `${names.length === 1 ? names[0] + " isn't" : `${names.length} crew aren't`} set up: ${title}`, sub: "They need to sign in, confirm their email and accept the staff agreement" });
    }
    const hasPack = Array.isArray(ev.packingList?.sections) && ev.packingList.sections.some((x) => (x.items || []).length > 0);
    if (hasPack && (s.assigned || 0) > 0 && (s.packCheck || 0) === 0) {
      out.push({ key: `crew-pack-${ev.id}`, kind: "job", ev, title: `Nobody has the Pack List job: ${title}`, sub: "Give someone on the crew the Pack List job" });
    }
  }
  return out.map((i) => ({ ...i, onClick: () => onOpen(i.ev) }));
}
