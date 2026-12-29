// Analytics suite (2026-12-02) — Overview, Sales, Funnel, Audience, Game day,
// Feedback and Compare, for every event this account runs, plus the same
// screens scoped to one event (opened from that event's overview).
// Scope: project doc claude/atlas-major-analytics-scope.md.
//
// SHARED FILE: atlas-owners-app/src/AnalyticsSuite.jsx and
// atlas-major/src/AnalyticsSuite.jsx are byte-identical copies. Change one,
// copy it to the other (`cmp` them before deploying). Design tokens come in
// through the `ui` prop ({ T, body, mono, display, cond }) so this file
// doesn't depend on either App.jsx.
//
// Data: one one-shot read of every published event's `bookings` and
// `interested` subcollections (replacing the two separate passes the old
// Analytics screen made), the getEventFunnel callable for page views and
// checkouts (counts only), and — only when a section that needs them is
// open — getOwnerFeedback, team names, children's ages, waivers and Pack
// List checks. All computed here, in the browser.
import React, { useEffect, useMemo, useState } from "react";
import DeskSections from "./DeskSections";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { ChevronLeft, TrendingUp, TrendingDown, Minus, Info } from "lucide-react";
import { db, functions } from "./lib/firebase";

const DAY_MS = 86400000;
const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "sales", label: "Sales" },
  { id: "funnel", label: "Funnel" },
  { id: "audience", label: "Audience" },
  { id: "gameday", label: "Game Day" },
  { id: "feedback", label: "Feedback" },
  { id: "compare", label: "Compare" },
];
const RANGES = [
  { id: "30", label: "30 days", days: 30 },
  { id: "90", label: "90 days", days: 90 },
  { id: "365", label: "12 months", days: 365 },
  { id: "all", label: "All time", days: null },
];

/* ---------- small pure helpers ---------- */
function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function toMs(v) {
  if (!v) return null;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.toDate === "function") return v.toDate().getTime();
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number") return v;
  return null;
}
const money = (cents) => {
  const v = (cents || 0) / 100;
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: v % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
};
const pct = (num, den) => (den > 0 ? (num / den) * 100 : null);
const fmtPct = (v) => (v == null ? "—" : `${v.toFixed(0)}%`);
const sum = (xs, f) => xs.reduce((a, x) => a + (f ? f(x) : x), 0);
const eventEndDay = (ev) => ev.endDate || ev.date || "";
const shortDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const longDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "No date");
const venueWaiverOn = (ev) => ev?.isMajor === true && typeof ev?.venueWaiver?.text === "string" && ev.venueWaiver.text.trim().length > 0;
const hasPackList = (ev) => Array.isArray(ev?.packingList?.sections) && ev.packingList.sections.some((s) => (s.items || []).length > 0);
const packItems = (ev) => (ev?.packingList?.sections || []).flatMap((s) => s.items || []);
const capacityOf = (ev) => {
  const c = typeof ev.maxCapacity === "number" ? ev.maxCapacity : parseInt(ev.maxCapacity, 10);
  return Number.isFinite(c) && c > 0 ? c : null;
};
function ageOn(dob, onDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob || "");
  const e = /^(\d{4})-(\d{2})-(\d{2})$/.exec(onDate || "");
  if (!m || !e) return null;
  let age = Number(e[1]) - Number(m[1]);
  if (Number(e[2]) < Number(m[2]) || (Number(e[2]) === Number(m[2]) && Number(e[3]) < Number(m[3]))) age -= 1;
  return age >= 0 && age < 30 ? age : null;
}
function downloadCsv(filename, headers, rows) {
  const esc = (val) => {
    const s = val == null ? "" : String(val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// The money in one paid booking, from what the webhook stored. Players' share
// of fees is derived from the real amounts (paid − tickets − add-ons) rather
// than from the fee model, so it stays right for events whose model changed.
function bookingMoney(b) {
  if (!b.paid || typeof b.amountPaidCents !== "number") return null;
  const gross = b.amountPaidCents;
  const atlasFee = typeof b.bookingFeeCents === "number" ? b.bookingFeeCents : 0;
  const skins = typeof b.skinCents === "number" ? b.skinCents : 0; // goes to Atlas, not the organizer
  const rentals = sum(Array.isArray(b.selectedRentals) ? b.selectedRentals : [], (r) => (Number(r.priceCents) || 0) * (Number.isInteger(r.qty) && r.qty > 0 ? r.qty : 1));
  const heads = headcountOf(b);
  let playerFees;
  if (typeof b.ticketsTotalCents === "number") {
    // Per-ticket bookings: the tickets' own sum (prices can differ).
    playerFees = Math.max(0, gross - b.ticketsTotalCents - rentals - skins);
  } else if (typeof b.entryPriceCents === "number") {
    playerFees = Math.max(0, gross - b.entryPriceCents * heads - rentals - skins);
  } else {
    playerFees = b.feeModel === "split_processing" ? (b.passedFeeCents || 0) : 0;
  }
  const tickets = Math.max(0, gross - rentals - skins - playerFees);
  return { gross, atlasFee, skins, rentals, playerFees, tickets, absorbed: Math.max(0, atlasFee - playerFees), net: gross - atlasFee - skins };
}
function headcountOf(b) {
  return typeof b.attendeeCount === "number" && b.attendeeCount > 0 ? b.attendeeCount : 1;
}
function partyOf(b) {
  const list = Array.isArray(b.attendees) ? b.attendees : null;
  if (!list) return { adults: 1, minors: 0 };
  const minors = list.filter((a) => a.kind === "minor").length;
  return { adults: list.length - minors, minors };
}

/* ---------- data ---------- */
// One-shot read of every published event's bookings + interested lists.
function useBookingsFor(events) {
  const [state, setState] = useState({ loading: true, bookingsByEvent: {}, interestedByEvent: {} });
  const key = events.map((e) => e.id).sort().join(",");
  useEffect(() => {
    if (events.length === 0) {
      setState({ loading: false, bookingsByEvent: {}, interestedByEvent: {} });
      return undefined;
    }
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    Promise.all(events.map((e) => Promise.all([
      getDocs(collection(db, "events", e.id, "bookings")),
      getDocs(collection(db, "events", e.id, "interested")).catch(() => null),
    ]).then(([b, i]) => ({ id: e.id, b, i }))))
      .then((results) => {
        if (!alive) return;
        const bookingsByEvent = {};
        const interestedByEvent = {};
        results.forEach(({ id, b, i }) => {
          bookingsByEvent[id] = b.docs.map((d) => ({ ...d.data(), uid: d.data().uid || d.id })).filter((x) => !x.isTest);
          interestedByEvent[id] = i ? i.docs.map((d) => d.data().uid || d.id) : [];
        });
        setState({ loading: false, bookingsByEvent, interestedByEvent });
      })
      .catch((err) => {
        console.error("Analytics bookings load failed:", err);
        if (alive) setState((s) => ({ ...s, loading: false, error: true }));
      });
    return () => { alive = false; };
    // key, not events — events is a fresh array every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

function useFunnel(eventIds) {
  const [state, setState] = useState({ loading: true, byEvent: {}, error: false });
  const key = [...eventIds].sort().join(",");
  useEffect(() => {
    if (eventIds.length === 0) {
      setState({ loading: false, byEvent: {}, error: false });
      return undefined;
    }
    let alive = true;
    const chunks = [];
    for (let i = 0; i < eventIds.length; i += 200) chunks.push(eventIds.slice(i, i + 200));
    const call = httpsCallable(functions, "getEventFunnel");
    Promise.all(chunks.map((ids) => call({ eventIds: ids })))
      .then((rs) => {
        if (!alive) return;
        const byEvent = {};
        rs.forEach((r) => Object.assign(byEvent, r.data?.events || {}));
        setState({ loading: false, byEvent, error: false });
      })
      .catch((err) => {
        console.error("getEventFunnel failed:", err);
        if (alive) setState({ loading: false, byEvent: {}, error: true });
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

function useOwnerFeedbackData(enabled) {
  const [state, setState] = useState({ loading: false, events: null, error: false });
  useEffect(() => {
    if (!enabled || state.events || state.loading) return undefined;
    let alive = true;
    setState({ loading: true, events: null, error: false });
    httpsCallable(functions, "getOwnerFeedback")()
      .then((r) => { if (alive) setState({ loading: false, events: r.data?.events || [], error: false }); })
      .catch((err) => { console.error("getOwnerFeedback failed:", err); if (alive) setState({ loading: false, events: [], error: true }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  return state;
}

// Where players come from (Audience). Totals only, from getAudienceAreas —
// players' approximate home areas are server-only.
function useAudienceAreas(eventIds, enabled) {
  const [state, setState] = useState({ loading: false, data: null, error: false, key: "" });
  const key = [...eventIds].sort().join(",");
  useEffect(() => {
    if (!enabled || !key || state.key === key) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    httpsCallable(functions, "getAudienceAreas")({ eventIds: eventIds.slice(0, 200) })
      .then((r) => { if (alive) setState({ loading: false, data: r.data || null, error: false, key }); })
      .catch((err) => { console.error("getAudienceAreas failed:", err); if (alive) setState({ loading: false, data: null, error: true, key }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return state;
}

const STATE_LABELS = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia",
};
const DISTANCE_LABELS = [["lt25", "Under 25 mi"], ["25to50", "25–50 mi"], ["50to100", "50–100 mi"], ["100to250", "100–250 mi"], ["250plus", "250+ mi"]];

// Team names for the Audience section (teams are public docs).
function useTeamNames(teamIds, enabled) {
  const [names, setNames] = useState({});
  const key = teamIds.join(",");
  useEffect(() => {
    if (!enabled) return undefined;
    const missing = teamIds.filter((id) => !(id in names));
    if (missing.length === 0) return undefined;
    let alive = true;
    Promise.all(missing.map((id) => getDoc(doc(db, "teams", id)).then((s) => [id, s.exists() ? s.data().name || "Unnamed team" : "Team no longer exists"]).catch(() => [id, "Team"])))
      .then((pairs) => { if (alive) setNames((prev) => ({ ...prev, ...Object.fromEntries(pairs) })); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return names;
}

// Children's ages (private attendeeDetails, owner-readable). Capped so a
// very large account doesn't fire hundreds of reads at once.
const AGE_LOOKUP_CAP = 150;
function useChildAges(minorBookings, enabled) {
  const [state, setState] = useState({ loading: false, ages: [], key: "" });
  const key = minorBookings.slice(0, AGE_LOOKUP_CAP).map((b) => `${b.eventId}/${b.uid}`).join(",");
  useEffect(() => {
    if (!enabled || !key || state.key === key) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    Promise.all(minorBookings.slice(0, AGE_LOOKUP_CAP).map((b) =>
      getDocs(collection(db, "events", b.eventId, "bookings", b.uid, "attendeeDetails"))
        .then((snap) => snap.docs.map((d) => ageOn(d.data().dob, b.eventDate)).filter((a) => a != null))
        .catch(() => [])))
      .then((lists) => { if (alive) setState({ loading: false, ages: lists.flat(), key }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return { ...state, capped: minorBookings.length > AGE_LOOKUP_CAP };
}

// Waivers + Pack List checks for one event (Game Day, single-event scope).
function useGameDayExtras(ev, enabled) {
  const [state, setState] = useState({ loading: false, signatures: null, packing: null, id: null });
  useEffect(() => {
    if (!enabled || !ev || state.id === ev.id) return undefined;
    let alive = true;
    setState({ loading: true, signatures: null, packing: null, id: null });
    const sigQuery = ev.hostOwnerId
      ? query(collection(db, "waiverSignatures"), where("eventId", "==", ev.id), where("hostOwnerId", "==", ev.hostOwnerId))
      : ev.fieldId
        ? query(collection(db, "waiverSignatures"), where("eventId", "==", ev.id), where("fieldId", "==", ev.fieldId))
        : null;
    Promise.all([
      sigQuery && (ev.waiver || venueWaiverOn(ev)) ? getDocs(sigQuery).then((s) => s.docs.map((d) => d.data())).catch(() => null) : Promise.resolve(null),
      ev.hostOwnerId && hasPackList(ev) ? getDocs(collection(db, "events", ev.id, "packing")).then((s) => s.docs.map((d) => d.data())).catch(() => null) : Promise.resolve(null),
    ]).then(([signatures, packing]) => { if (alive) setState({ loading: false, signatures, packing, id: ev.id }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ev?.id, enabled]);
  return state;
}

/* ---------- metrics ---------- */
function buildRows(events, bookingsByEvent) {
  const rows = [];
  events.forEach((ev) => {
    (bookingsByEvent[ev.id] || []).forEach((b) => {
      const party = partyOf(b);
      rows.push({
        ...b,
        eventId: ev.id,
        ev,
        eventDate: ev.date || "",
        eventEnd: eventEndDay(ev),
        bookedAtMs: toMs(b.bookedAt),
        checkedInAtMs: toMs(b.checkedInAt),
        heads: headcountOf(b),
        adults: party.adults,
        minors: party.minors,
        childOnly: b.guardianPlaying === false,
        money: bookingMoney(b),
      });
    });
  });
  return rows;
}

// Returning = this player booked any of your events before, or booked more
// than one event in this period. Per distinct player, not per booking (the
// old screen counted per booking, which weighed toward frequent bookers).
function returningSplit(scopeRows, allRows) {
  const firstEver = {};
  allRows.forEach((r) => {
    if (r.bookedAtMs == null) return;
    if (firstEver[r.uid] == null || r.bookedAtMs < firstEver[r.uid]) firstEver[r.uid] = r.bookedAtMs;
  });
  const firstInScope = {};
  const eventsInScope = {};
  scopeRows.forEach((r) => {
    if (r.bookedAtMs == null) return;
    if (firstInScope[r.uid] == null || r.bookedAtMs < firstInScope[r.uid]) firstInScope[r.uid] = r.bookedAtMs;
    (eventsInScope[r.uid] || (eventsInScope[r.uid] = new Set())).add(r.eventId);
  });
  let returning = 0, fresh = 0;
  Object.keys(firstInScope).forEach((uid) => {
    if (firstEver[uid] < firstInScope[uid] || eventsInScope[uid].size > 1) returning += 1; else fresh += 1;
  });
  return { returning, fresh, total: returning + fresh, rate: pct(returning, returning + fresh) };
}

function moneyTotals(rows) {
  const t = { gross: 0, atlasFee: 0, skins: 0, rentals: 0, playerFees: 0, tickets: 0, absorbed: 0, net: 0, paidBookings: 0 };
  rows.forEach((r) => {
    if (!r.money) return;
    t.paidBookings += 1;
    Object.keys(r.money).forEach((k) => { t[k] += r.money[k]; });
  });
  return t;
}

function funnelTotals(eventIds, byEvent, interestedByEvent, bookingsByEvent) {
  const t = { tracked: 0, views: 0, uniqueViewers: 0, viewersWhoBooked: 0, checkoutsStarted: 0, checkoutsCompleted: 0, checkoutsAbandoned: 0, interested: 0, booked: 0, since: null, days: {} };
  eventIds.forEach((id) => {
    t.interested += (interestedByEvent[id] || []).length;
    t.booked += (bookingsByEvent[id] || []).length;
    const f = byEvent[id];
    if (!f) return;
    if (f.tracking) t.tracked += 1;
    t.views += f.views;
    t.uniqueViewers += f.uniqueViewers;
    t.viewersWhoBooked += f.viewersWhoBooked;
    t.checkoutsStarted += f.checkoutsStarted;
    t.checkoutsCompleted += f.checkoutsCompleted;
    t.checkoutsAbandoned += f.checkoutsAbandoned;
    if (f.trackingSince && (!t.since || f.trackingSince < t.since)) t.since = f.trackingSince;
    (f.days || []).forEach((d) => {
      const x = t.days[d.date] || (t.days[d.date] = { date: d.date, views: 0, newViewers: 0, checkoutsStarted: 0 });
      x.views += d.views;
      x.newViewers += d.newViewers;
      x.checkoutsStarted += d.checkoutsStarted;
    });
  });
  return t;
}

// Bars for a time series: daily for ≤45 days, weekly to ~6 months, else monthly.
function timeBuckets(items, getMs, getValue, startMs, endMs) {
  const spanDays = Math.max(1, Math.ceil((endMs - startMs) / DAY_MS));
  const unit = spanDays <= 45 ? "day" : spanDays <= 190 ? "week" : "month";
  const keyOf = (ms) => {
    const d = new Date(ms);
    if (unit === "day") return localDateStr(d);
    if (unit === "week") {
      const s = new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
      return localDateStr(s);
    }
    return localDateStr(d).slice(0, 7);
  };
  const keys = [];
  const cursor = new Date(startMs);
  if (unit === "week") cursor.setDate(cursor.getDate() - cursor.getDay());
  if (unit === "month") cursor.setDate(1);
  while (cursor.getTime() <= endMs && keys.length < 60) {
    keys.push(keyOf(cursor.getTime()));
    if (unit === "day") cursor.setDate(cursor.getDate() + 1);
    else if (unit === "week") cursor.setDate(cursor.getDate() + 7);
    else cursor.setMonth(cursor.getMonth() + 1);
  }
  const totals = Object.fromEntries(keys.map((k) => [k, 0]));
  items.forEach((it) => {
    const ms = getMs(it);
    if (ms == null || ms < startMs || ms > endMs) return;
    const k = keyOf(ms);
    if (k in totals) totals[k] += getValue(it);
  });
  const label = (k) => {
    if (unit === "month") return new Date(`${k}-01T12:00:00`).toLocaleDateString("en-US", { month: "short" });
    return shortDate(k);
  };
  return { unit, buckets: keys.map((k) => ({ key: k, label: label(k), value: totals[k] })) };
}

/* ---------- presentational pieces ---------- */
function makeStyles(ui) {
  const { T } = ui;
  return {
    card: { background: T.panel, borderRadius: T.rCard, boxShadow: T.shadowMd },
    label: { ...ui.mono, color: T.ashFaint, letterSpacing: "0.04em" },
  };
}

function Eyebrow({ ui, children, right }) {
  return (
    <div className="flex items-center justify-between mb-2 mt-1">
      <div className="text-[10px] font-semibold uppercase" style={{ ...ui.mono, color: ui.T.ashFaint, letterSpacing: "0.1em" }}>{children}</div>
      {right}
    </div>
  );
}

function CsvButton({ ui, onClick }) {
  return (
    <button onClick={onClick} className="text-[11px] font-semibold transition-transform duration-100 active:scale-95" style={{ ...ui.body, color: ui.T.accent }}>
      Export CSV
    </button>
  );
}

function Stat({ ui, label, value, sub, tone, trend, span2 }) {
  const { T } = ui;
  const s = makeStyles(ui);
  const color = tone === "accent" ? T.accent : tone === "good" ? T.good : tone === "alert" ? T.alert : T.ash;
  const TrendIcon = trend == null ? null : trend > 0 ? TrendingUp : trend < 0 ? TrendingDown : Minus;
  return (
    <div className={`p-3.5${span2 ? " col-span-2" : ""}`} style={s.card}>
      <div className="text-[10px] font-semibold uppercase mb-1" style={s.label}>{label}</div>
      <div className="flex items-baseline gap-1.5">
        <div className="text-[22px] font-semibold leading-tight" style={{ ...ui.display, color }}>{value}</div>
        {TrendIcon && <TrendIcon size={14} color={trend > 0 ? T.good : trend < 0 ? T.alert : T.ashFaint} />}
      </div>
      {sub && <div className="text-[10px] mt-0.5 leading-snug" style={{ ...ui.body, color: T.ashFaint }}>{sub}</div>}
    </div>
  );
}

function Note({ ui, children }) {
  return (
    <div className="flex gap-1.5 items-start text-[10px] leading-snug mb-4 -mt-2" style={{ ...ui.body, color: ui.T.ashFaint }}>
      <Info size={11} color={ui.T.ashFaint} style={{ flexShrink: 0, marginTop: 1 }} />
      <span>{children}</span>
    </div>
  );
}

function Empty({ ui, children }) {
  return (
    <div className="p-4 mb-5 text-[12px] text-center" style={{ ...makeStyles(ui).card, ...ui.body, color: ui.T.ashFaint }}>{children}</div>
  );
}

function Bars({ ui, buckets, format = (v) => String(v), ariaLabel, height = 120 }) {
  const { T } = ui;
  const W = 320, padTop = 16, baseline = height - 22;
  const max = Math.max(1, ...buckets.map((b) => b.value));
  const slotW = W / Math.max(1, buckets.length);
  const barW = Math.max(2, Math.min(36, slotW * 0.6));
  const labelEvery = Math.max(1, Math.ceil(buckets.length / 7));
  const valueLabels = buckets.length <= 12;
  return (
    <svg viewBox={`0 0 ${W} ${height}`} width="100%" height={height} role="img" aria-label={ariaLabel}>
      <line x1={0} y1={baseline} x2={W} y2={baseline} stroke={T.line} strokeWidth={1} />
      {buckets.map((b, i) => {
        const h = b.value > 0 ? Math.max(3, (b.value / max) * (baseline - padTop)) : 0;
        const x = i * slotW + (slotW - barW) / 2;
        return (
          <g key={b.key || b.label + i}>
            {h > 0 && <rect x={x} y={baseline - h} width={barW} height={h} rx={Math.min(3, barW / 2)} fill={T.accent} />}
            {valueLabels && b.value > 0 && (
              <text x={x + barW / 2} y={baseline - h - 4} textAnchor="middle" style={{ ...ui.mono, fontSize: 9, fill: T.ashDim }}>{format(b.value)}</text>
            )}
            {i % labelEvery === 0 && (
              <text x={x + barW / 2} y={baseline + 14} textAnchor="middle" style={{ ...ui.body, fontSize: 9, fill: T.ashFaint }}>{b.label}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// Cumulative line (sales curve), with an optional dashed capacity line.
function Curve({ ui, points, capacity, ariaLabel }) {
  const { T } = ui;
  const W = 320, H = 130, padTop = 14, baseline = 108, padX = 4;
  if (points.length === 0) return null;
  const max = Math.max(1, capacity || 0, ...points.map((p) => p.value));
  const x = (i) => padX + (points.length === 1 ? (W - 2 * padX) / 2 : (i / (points.length - 1)) * (W - 2 * padX));
  const y = (v) => baseline - (v / max) * (baseline - padTop);
  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ");
  const area = `${x(0)},${baseline} ${line} ${x(points.length - 1)},${baseline}`;
  const labelIdx = [0, Math.floor((points.length - 1) / 2), points.length - 1].filter((v, i, a) => a.indexOf(v) === i);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={ariaLabel}>
      <line x1={0} y1={baseline} x2={W} y2={baseline} stroke={T.line} strokeWidth={1} />
      {capacity ? (
        <>
          <line x1={0} y1={y(capacity)} x2={W} y2={y(capacity)} stroke={T.ashFaint} strokeWidth={1} strokeDasharray="4 4" />
          <text x={W - 2} y={y(capacity) - 4} textAnchor="end" style={{ ...ui.mono, fontSize: 9, fill: T.ashFaint }}>Cap {capacity}</text>
        </>
      ) : null}
      <polygon points={area} fill={T.tint} />
      <polyline points={line} fill="none" stroke={T.accent} strokeWidth={2} strokeLinejoin="round" />
      <text x={x(points.length - 1)} y={y(points[points.length - 1].value) - 6} textAnchor="end" style={{ ...ui.mono, fontSize: 10, fill: T.ash, fontWeight: 600 }}>{points[points.length - 1].value}</text>
      {labelIdx.map((i) => (
        <text key={i} x={x(i)} y={baseline + 14} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} style={{ ...ui.body, fontSize: 9, fill: T.ashFaint }}>{points[i].label}</text>
      ))}
    </svg>
  );
}

// Ranked list with proportional bars.
function RankList({ ui, items, format = (v) => String(v), max: maxProp }) {
  const { T } = ui;
  const max = maxProp || Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="p-3 mb-5 flex flex-col gap-2.5" style={makeStyles(ui).card}>
      {items.map((it) => (
        <div key={it.key || it.label}>
          <div className="flex items-center justify-between text-[12px] mb-1" style={{ ...ui.body, color: T.ashDim }}>
            <span className="truncate pr-2">{it.label}</span>
            <span style={{ ...ui.mono, color: T.ash, fontWeight: 600 }}>{format(it.value)}{it.extra ? <span style={{ color: T.ashFaint, fontWeight: 500 }}>{` ${it.extra}`}</span> : null}</span>
          </div>
          <div style={{ height: 5, background: T.panelAlt, borderRadius: 999 }}>
            <div style={{ height: 5, width: `${Math.min(100, (it.value / max) * 100)}%`, background: it.tone === "good" ? T.good : it.tone === "alert" ? T.alert : T.accent, borderRadius: 999 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// Two-part split bar (e.g. new vs returning, adults vs children).
function Split({ ui, parts }) {
  const { T } = ui;
  const total = sum(parts, (p) => p.value);
  const colors = [T.accent, T.good, T.ashFaint, T.alert];
  return (
    <div className="p-3.5 mb-5" style={makeStyles(ui).card}>
      <div className="flex w-full overflow-hidden mb-2.5" style={{ height: 8, borderRadius: 999, background: T.panelAlt }}>
        {total > 0 && parts.map((p, i) => <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: colors[i % colors.length] }} />)}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {parts.map((p, i) => (
          <div key={p.label} className="flex items-center gap-1.5 text-[12px]" style={{ ...ui.body, color: T.ashDim }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: colors[i % colors.length], display: "inline-block" }} />
            {p.label} <span style={{ ...ui.mono, color: T.ash, fontWeight: 600 }}>{p.value}</span>
            {total > 0 && <span style={{ color: T.ashFaint }}>({((p.value / total) * 100).toFixed(0)}%)</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Pills({ ui, options, value, onChange, small }) {
  const { T } = ui;
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            className={`${small ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-[12px]"} font-semibold whitespace-nowrap transition-transform duration-100 active:scale-95`}
            style={{ ...ui.body, borderRadius: T.rPill, background: on ? T.accent : T.panel, color: on ? T.onAccent : T.ashDim, border: `1px solid ${on ? T.accent : T.line}` }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- the screen ---------- */
// props: events (all of this account's events), eventsLoading, ui, myFields,
// initialEventId + onBack (per-event mode, opened from an event's overview).
export default function AnalyticsSuite({ events, eventsLoading, ui, myFields = [], initialEventId = null, onBack = null }) {
  const { T } = ui;
  const s = makeStyles(ui);
  const published = useMemo(() => (events || []).filter((e) => !e.draft && !e.deleted), [events]);
  const sortedEvents = useMemo(() => [...published].sort((a, b) => (b.date || "").localeCompare(a.date || "")), [published]);
  const [section, setSection] = useState("overview");
  const [scopeId, setScopeId] = useState(initialEventId || "all");
  const [range, setRange] = useState(initialEventId ? "all" : "90");
  const [compareIds, setCompareIds] = useState(null);

  const { loading, bookingsByEvent, interestedByEvent, error } = useBookingsFor(published);
  const funnel = useFunnel(useMemo(() => published.map((e) => e.id), [published]));
  const feedback = useOwnerFeedbackData(section === "feedback" || section === "compare");

  const today = localDateStr();
  const nowMs = Date.now();
  const rangeDays = RANGES.find((r) => r.id === range)?.days ?? null;
  const allRows = useMemo(() => buildRows(published, bookingsByEvent), [published, bookingsByEvent]);
  const scopedEvents = scopeId === "all" ? published : published.filter((e) => e.id === scopeId);
  const scopeEvent = scopeId === "all" ? null : scopedEvents[0] || null;
  const scopeIds = new Set(scopedEvents.map((e) => e.id));
  const firstBookingMs = Math.min(nowMs, ...allRows.filter((r) => scopeIds.has(r.eventId) && r.bookedAtMs != null).map((r) => r.bookedAtMs));
  const rangeStartMs = rangeDays ? nowMs - rangeDays * DAY_MS : firstBookingMs;
  const inRange = (ms) => ms != null && ms >= rangeStartMs && ms <= nowMs + DAY_MS;
  // Sales-side rows: bookings made in the range, for events in scope.
  const salesRows = allRows.filter((r) => scopeIds.has(r.eventId) && (rangeDays == null || inRange(r.bookedAtMs)));
  // Game-day rows: events in scope that have already happened, by event date.
  const rangeStartDay = localDateStr(new Date(rangeStartMs));
  const pastScopedEvents = scopedEvents.filter((e) => eventEndDay(e) && eventEndDay(e) < today && (rangeDays == null || eventEndDay(e) >= rangeStartDay));
  const pastIds = new Set(pastScopedEvents.map((e) => e.id));
  const gameRows = allRows.filter((r) => pastIds.has(r.eventId));

  // Lazy extras, gated to the section that shows them.
  const minorRows = salesRows.filter((r) => r.minors > 0);
  const childAges = useChildAges(minorRows, section === "audience");
  const teamIdsAll = [...new Set(salesRows.map((r) => r.teamId).filter(Boolean))];
  const teamCounts = {};
  salesRows.forEach((r) => { if (r.teamId) teamCounts[r.teamId] = (teamCounts[r.teamId] || 0) + r.heads; });
  const topTeamIds = teamIdsAll.sort((a, b) => teamCounts[b] - teamCounts[a]).slice(0, 12);
  const teamNames = useTeamNames(topTeamIds, section === "audience");
  const extras = useGameDayExtras(scopeEvent, section === "gameday" && !!scopeEvent);
  const areas = useAudienceAreas(scopedEvents.map((e) => e.id), section === "audience");

  if (eventsLoading || loading) {
    return (
      <Shell ui={ui} onBack={onBack} title={scopeEvent ? scopeEvent.title : "Analytics"}>
        <div className="text-[13px] py-10 text-center" style={{ ...ui.body, color: T.ashFaint }}>Crunching your numbers…</div>
      </Shell>
    );
  }
  if (published.length === 0) {
    return (
      <Shell ui={ui} onBack={onBack} title="Analytics">
        <Empty ui={ui}>Publish your first event and its numbers will show up here.</Empty>
      </Shell>
    );
  }

  if (initialEventId && !scopeEvent) {
    return (
      <Shell ui={ui} onBack={onBack} title="Analytics">
        <Empty ui={ui}>Analytics show up here once this event is published.</Empty>
      </Shell>
    );
  }

  /* ----- shared numbers ----- */
  const totals = moneyTotals(salesRows);
  const ticketsSold = sum(salesRows, (r) => r.heads);
  const last7 = sum(allRows.filter((r) => scopeIds.has(r.eventId) && r.bookedAtMs != null && r.bookedAtMs > nowMs - 7 * DAY_MS), (r) => r.heads);
  const prev7 = sum(allRows.filter((r) => scopeIds.has(r.eventId) && r.bookedAtMs != null && r.bookedAtMs <= nowMs - 7 * DAY_MS && r.bookedAtMs > nowMs - 14 * DAY_MS), (r) => r.heads);
  const upcoming = scopedEvents.filter((e) => !e.canceled && (eventEndDay(e) || "9999") >= today);
  const upcomingCapped = upcoming.filter((e) => capacityOf(e));
  const upcomingSold = sum(upcomingCapped, (e) => sum(bookingsByEvent[e.id] || [], headcountOf));
  const upcomingCap = sum(upcomingCapped, (e) => capacityOf(e));
  const gameCheckedIn = gameRows.filter((r) => r.checkedIn).length;
  const checkInRate = pct(gameCheckedIn, gameRows.length);
  const ret = returningSplit(salesRows, allRows);
  const scopeFunnel = funnelTotals(scopedEvents.map((e) => e.id), funnel.byEvent, interestedByEvent, bookingsByEvent);
  const viewConv = pct(scopeFunnel.viewersWhoBooked, scopeFunnel.uniqueViewers);
  const rangeLabel = RANGES.find((r) => r.id === range)?.label.toLowerCase();
  const scopeLabel = scopeEvent ? "this event" : "all events";

  const header = (
    <div className="mb-4">
      {!initialEventId && (
        <select
          value={scopeId}
          onChange={(e) => setScopeId(e.target.value)}
          className="w-full mb-2 px-3 py-2 text-[13px] font-medium"
          style={{ ...ui.body, background: T.panel, color: T.ash, border: `1px solid ${T.line}`, borderRadius: T.rTight, colorScheme: T.scheme }}
        >
          <option value="all">All events ({published.length})</option>
          {sortedEvents.map((e) => (
            <option key={e.id} value={e.id}>{e.title || "Untitled"} · {longDate(e.date)}</option>
          ))}
        </select>
      )}
      <div className="mb-2"><Pills ui={ui} small options={RANGES} value={range} onChange={setRange} /></div>
      <Pills ui={ui} options={SECTIONS} value={section} onChange={setSection} />
    </div>
  );

  let content = null;

  /* ----- Overview ----- */
  if (section === "overview") {
    const paceTrend = last7 === prev7 ? 0 : last7 > prev7 ? 1 : -1;
    const salesSeries = timeBuckets(salesRows, (r) => r.bookedAtMs, (r) => r.heads, rangeStartMs, nowMs);
    content = (
      <>
        <div data-full className="grid grid-cols-2 gap-2.5 mb-5 desk-stats">
          <Stat ui={ui} label="Sold vs capacity" value={upcomingCap ? fmtPct(pct(upcomingSold, upcomingCap)) : "—"} tone="accent"
            sub={upcomingCap ? `${upcomingSold} of ${upcomingCap} spots, ${upcomingCapped.length} upcoming event${upcomingCapped.length === 1 ? "" : "s"}` : "No upcoming events with a player cap"} />
          <Stat ui={ui} label="Net revenue" value={money(totals.net)} tone="good" sub={`Your share, ${rangeLabel}`} />
          <Stat ui={ui} label="Sales pace" value={`${last7}`} trend={last7 || prev7 ? paceTrend : null}
            sub={`Tickets in the last 7 days · ${prev7} the week before`} />
          <Stat ui={ui} label="View → booking" value={fmtPct(viewConv)}
            sub={scopeFunnel.uniqueViewers ? `${scopeFunnel.viewersWhoBooked} of ${scopeFunnel.uniqueViewers} viewers booked` : funnel.error ? "Page views aren't live yet" : "No page views counted yet"} />
          <Stat ui={ui} label="Check-in rate" value={fmtPct(checkInRate)}
            sub={gameRows.length ? `${gameCheckedIn} of ${gameRows.length} bookings, past events` : "No past events in this range"} />
          <Stat ui={ui} label="Returning players" value={fmtPct(ret.rate)}
            sub={ret.total ? `${ret.returning} of ${ret.total} players came back for another event` : "No bookings in this range"} />
        </div>

        <Eyebrow ui={ui}>Tickets sold · {rangeLabel}</Eyebrow>
        <div className="p-3.5 mb-5" style={s.card}>
          <div className="text-[22px] font-semibold" style={{ ...ui.display, color: T.ash }}>{ticketsSold}</div>
          <div className="text-[10px] mb-2" style={{ ...ui.body, color: T.ashFaint }}>Players booked (each child on a party booking counts), by {salesSeries.unit}</div>
          <Bars ui={ui} buckets={salesSeries.buckets} ariaLabel="Tickets sold over time" />
        </div>

        {upcoming.length > 0 && (
          <>
            <Eyebrow ui={ui}>Upcoming events</Eyebrow>
            <RankList
              ui={ui}
              max={1}
              items={upcoming
                .sort((a, b) => (a.date || "").localeCompare(b.date || ""))
                .slice(0, 8)
                .map((e) => {
                  const sold = sum(bookingsByEvent[e.id] || [], headcountOf);
                  const cap = capacityOf(e);
                  return { key: e.id, label: `${e.title || "Untitled"} · ${shortDate(e.date)}`, value: cap ? Math.min(1, sold / cap) : 0, extra: cap ? `${sold}/${cap}` : `${sold} booked`, tone: cap && sold >= cap ? "good" : undefined };
                })}
              format={(v) => (v ? `${Math.round(v * 100)}%` : "")}
            />
          </>
        )}
      </>
    );
  }

  /* ----- Sales ----- */
  if (section === "sales") {
    const tierCounts = { prepay: 0, day_of: 0 };
    salesRows.forEach((r) => { if (r.priceTier === "prepay" || r.priceTier === "day_of") tierCounts[r.priceTier] += r.heads; });
    const rentalAgg = {};
    salesRows.forEach((r) => (Array.isArray(r.selectedRentals) ? r.selectedRentals : []).forEach((x) => {
      const qty = Number.isInteger(x.qty) && x.qty > 0 ? x.qty : 1;
      const a = rentalAgg[x.name] || (rentalAgg[x.name] = { units: 0, cents: 0 });
      a.units += qty;
      a.cents += (Number(x.priceCents) || 0) * qty;
    }));
    const choiceAgg = {};
    salesRows.forEach((r) => { if (r.selectedChoiceLabel) choiceAgg[r.selectedChoiceLabel] = (choiceAgg[r.selectedChoiceLabel] || 0) + r.heads; });
    const parties = salesRows.filter((r) => r.heads > 1);
    const avgParty = salesRows.length ? ticketsSold / salesRows.length : null;
    const voucherRedeemed = salesRows.filter((r) => r.voucherRedeemedId).length;
    const voucherIssued = salesRows.filter((r) => r.voucherIssuedId).length;
    const freeBookings = salesRows.filter((r) => !r.money && !r.voucherRedeemedId).length;
    const byEvent = {};
    salesRows.forEach((r) => {
      const x = byEvent[r.eventId] || (byEvent[r.eventId] = { key: r.eventId, label: r.ev.title || "Untitled", value: 0, heads: 0 });
      x.value += r.money ? r.money.net : 0;
      x.heads += r.heads;
    });
    const byField = {};
    if (myFields.length > 1) {
      salesRows.forEach((r) => {
        if (!r.money) return;
        const k = r.ev.fieldId || "other";
        const x = byField[k] || (byField[k] = { key: k, label: r.ev.fieldId ? (r.ev.fieldName || "Field") : "Other venues", value: 0 });
        x.value += r.money.net;
      });
    }
    const revenueSeries = timeBuckets(salesRows.filter((r) => r.money), (r) => r.bookedAtMs, (r) => r.money.net, rangeStartMs, nowMs);

    // Single event: cumulative sales curve + team/role fill.
    let curve = null;
    let fill = null;
    if (scopeEvent) {
      const evRows = allRows.filter((r) => r.eventId === scopeEvent.id && r.bookedAtMs != null).sort((a, b) => a.bookedAtMs - b.bookedAtMs);
      if (evRows.length > 0) {
        const start = new Date(evRows[0].bookedAtMs);
        start.setHours(0, 0, 0, 0);
        const endDay = eventEndDay(scopeEvent) && eventEndDay(scopeEvent) < today ? new Date(`${eventEndDay(scopeEvent)}T23:59:59`) : new Date();
        const days = Math.max(1, Math.ceil((endDay - start) / DAY_MS));
        const step = Math.max(1, Math.ceil(days / 60));
        const points = [];
        let running = 0, idx = 0;
        for (let d = 0; d <= days; d += step) {
          const cutoff = start.getTime() + (d + step) * DAY_MS;
          while (idx < evRows.length && evRows[idx].bookedAtMs < cutoff) { running += evRows[idx].heads; idx += 1; }
          points.push({ label: shortDate(localDateStr(new Date(start.getTime() + d * DAY_MS))), value: running });
        }
        curve = { points, capacity: capacityOf(scopeEvent) };
      }
      const groups = Array.isArray(scopeEvent.selectionGroups) ? scopeEvent.selectionGroups.filter((g) => g && Array.isArray(g.choices) && g.choices.length) : [];
      if (groups.length) {
        const evBookings = bookingsByEvent[scopeEvent.id] || [];
        fill = groups.map((g) => ({
          id: g.id,
          label: g.label || "Choice",
          choices: g.choices.map((c) => {
            const taken = sum(evBookings.filter((b) => (b.selections || []).some((x) => x.groupId === g.id && x.choiceId === c.id)), headcountOf);
            const cap = typeof c.capacity === "number" && c.capacity > 0 ? c.capacity : null;
            return { key: c.id, label: c.label || "Option", value: taken, cap };
          }),
        }));
      }
    }

    content = (
      <>
        <div data-full className="grid grid-cols-2 gap-2.5 mb-5 desk-stats">
          <Stat ui={ui} label="Tickets sold" value={ticketsSold} sub={`${salesRows.length} booking${salesRows.length === 1 ? "" : "s"}, ${rangeLabel}`} />
          <Stat ui={ui} label="Net revenue" value={money(totals.net)} tone="good" sub="What lands in your Stripe account" />
          <Stat ui={ui} label="Avg party size" value={avgParty == null ? "—" : avgParty.toFixed(1)} sub={`${parties.length} group booking${parties.length === 1 ? "" : "s"}`} />
          <Stat ui={ui} label="Avg net / player" value={totals.paidBookings ? money(Math.round(totals.net / Math.max(1, sum(salesRows.filter((r) => r.money), (r) => r.heads)))) : "—"} sub="Paid bookings only" />
        </div>

        {curve && (
          <>
            <Eyebrow ui={ui}>Sales curve</Eyebrow>
            <div className="p-3.5 mb-5" style={s.card}>
              <div className="text-[10px] mb-1" style={{ ...ui.body, color: T.ashFaint }}>Players booked since tickets went on sale</div>
              <Curve ui={ui} points={curve.points} capacity={curve.capacity} ariaLabel="Cumulative tickets sold" />
            </div>
          </>
        )}

        <Eyebrow ui={ui} right={<CsvButton ui={ui} onClick={() => exportBookings(salesRows, scopeEvent)} />}>Sales breakdown</Eyebrow>
        <div className="p-3.5 mb-5" style={s.card}>
          {[
            ["Tickets", totals.tickets, T.ashDim],
            ["Rentals & add-ons", totals.rentals, T.ashDim],
            ["Your net", totals.net, T.good],
          ].filter(([l, v]) => v !== 0 || l !== "Rentals & add-ons").map(([l, v, col]) => (
            <div key={l} className="flex items-center justify-between text-[12px]" style={{ ...ui.body, color: T.ashDim, borderTop: l === "Your net" ? `1px solid ${T.line}` : "none", marginTop: l === "Your net" ? 4 : 0, paddingTop: l === "Your net" ? 8 : 4, paddingBottom: 4 }}>
              <span>{l}</span>
              <span style={{ ...ui.mono, color: col, fontWeight: 600 }}>{money(v)}</span>
            </div>
          ))}
          <div className="text-[10px] mt-2" style={{ ...ui.body, color: T.ashFaint }}>Your net is what lands in your connected Stripe account.</div>
        </div>

        {revenueSeries.buckets.some((b) => b.value > 0) && (
          <>
            <Eyebrow ui={ui}>Net revenue by {revenueSeries.unit}</Eyebrow>
            <div className="p-3.5 mb-5" style={s.card}>
              <Bars ui={ui} buckets={revenueSeries.buckets} format={(v) => `$${Math.round(v / 100)}`} ariaLabel="Net revenue over time" />
            </div>
          </>
        )}

        {(tierCounts.prepay > 0 || tierCounts.day_of > 0) && (
          <>
            <Eyebrow ui={ui}>Prepay vs day-of</Eyebrow>
            <Split ui={ui} parts={[{ label: "Prepay", value: tierCounts.prepay }, { label: "Day-of", value: tierCounts.day_of }]} />
          </>
        )}

        {fill && fill.map((g) => (
          <React.Fragment key={g.id}>
            <Eyebrow ui={ui}>{g.label} fill</Eyebrow>
            <RankList ui={ui} items={g.choices.map((c) => ({ ...c, value: c.value, extra: c.cap ? `/ ${c.cap}` : "", tone: c.cap && c.value >= c.cap ? "good" : undefined }))} max={Math.max(1, ...g.choices.map((c) => c.cap || c.value))} />
          </React.Fragment>
        ))}
        {!scopeEvent && published.some((e) => Array.isArray(e.selectionGroups) && e.selectionGroups.length) && (
          <Note ui={ui}>Pick a single event above to see how each team and role is filling.</Note>
        )}

        {Object.keys(choiceAgg).length > 0 && (
          <>
            <Eyebrow ui={ui}>Price options chosen</Eyebrow>
            <RankList ui={ui} items={Object.entries(choiceAgg).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }))} />
          </>
        )}

        {Object.keys(rentalAgg).length > 0 && (
          <>
            <Eyebrow ui={ui}>Rentals & add-ons</Eyebrow>
            <RankList ui={ui} items={Object.entries(rentalAgg).sort((a, b) => b[1].cents - a[1].cents).map(([label, a]) => ({ label, value: a.cents, extra: `· ${a.units} rented` }))} format={money} />
          </>
        )}

        {!scopeEvent && Object.keys(byEvent).length > 1 && (
          <>
            <Eyebrow ui={ui}>Net revenue by event</Eyebrow>
            <RankList ui={ui} items={Object.values(byEvent).sort((a, b) => b.value - a.value).slice(0, 8).map((x) => ({ ...x, extra: `· ${x.heads} players` }))} format={money} />
          </>
        )}
        {Object.keys(byField).length > 1 && (
          <>
            <Eyebrow ui={ui}>Net revenue by field</Eyebrow>
            <RankList ui={ui} items={Object.values(byField).sort((a, b) => b.value - a.value)} format={money} />
          </>
        )}

        <Eyebrow ui={ui}>Vouchers & free entries</Eyebrow>
        <div data-full className="grid grid-cols-3 gap-2.5 mb-5 desk-stats">
          <Stat ui={ui} label="Paid with voucher" value={voucherRedeemed} />
          <Stat ui={ui} label="Vouchers issued" value={voucherIssued} sub="From cancellations" />
          <Stat ui={ui} label="Free bookings" value={freeBookings} />
        </div>
      </>
    );
  }

  /* ----- Funnel ----- */
  if (section === "funnel") {
    const f = scopeFunnel;
    const steps = [
      { label: "Viewed the page", value: f.uniqueViewers, sub: `${f.views} view${f.views === 1 ? "" : "s"} total` },
      { label: "Marked interested", value: f.interested },
      { label: "Started checkout", value: f.checkoutsStarted },
      { label: "Booked", value: f.booked },
    ];
    const daySeries = (() => {
      const days = Object.values(f.days).sort((a, b) => a.date.localeCompare(b.date));
      if (!days.length) return null;
      const startMs = Math.max(rangeStartMs, new Date(`${days[0].date}T00:00:00`).getTime());
      const byKey = Object.fromEntries(days.map((d) => [d.date, d]));
      const out = [];
      for (let ms = startMs; ms <= nowMs && out.length < 120; ms += DAY_MS) {
        const k = localDateStr(new Date(ms));
        out.push({ key: k, label: shortDate(k), value: byKey[k]?.views || 0 });
      }
      return out;
    })();
    content = funnel.error ? (
      <Empty ui={ui}>Page views and checkout tracking start once this update is live on the server. Interest and bookings below still work.</Empty>
    ) : (
      <>
        <div data-full className="grid grid-cols-2 gap-2.5 mb-3 desk-stats">
          <Stat ui={ui} label="Unique viewers" value={f.uniqueViewers} sub={`${f.views} page views`} />
          <Stat ui={ui} label="View → booking" value={fmtPct(viewConv)} tone="accent" sub={`${f.viewersWhoBooked} viewers booked`} />
          <Stat ui={ui} label="Checkouts started" value={f.checkoutsStarted} sub={`${f.checkoutsCompleted} finished paying`} />
          <Stat ui={ui} label="Abandoned checkouts" value={f.checkoutsAbandoned} tone={f.checkoutsAbandoned ? "alert" : undefined} sub={fmtPct(pct(f.checkoutsAbandoned, f.checkoutsStarted)) + " of checkouts started"} />
        </div>
        <Note ui={ui}>
          {f.since ? `Counting since ${longDate(f.since)}. ` : "Nothing counted yet. "}
          A view is one signed-in player opening the event page on a given day. Interested and Booked include players who never opened the page after tracking began, and free or voucher bookings skip checkout, so the steps can run past 100%.
        </Note>

        <Eyebrow ui={ui}>Funnel · {scopeLabel}</Eyebrow>
        <div className="p-3.5 mb-5 flex flex-col gap-3" style={s.card}>
          {steps.map((st, i) => {
            const ofViewers = i > 0 && steps[0].value > 0 ? pct(st.value, steps[0].value) : null;
            const top = Math.max(1, steps[0].value, ...steps.map((x) => x.value));
            return (
              <div key={st.label}>
                <div className="flex items-center justify-between text-[12px] mb-1" style={{ ...ui.body, color: T.ashDim }}>
                  <span>{st.label}</span>
                  <span style={{ ...ui.mono, color: T.ash, fontWeight: 600 }}>
                    {st.value}
                    {ofViewers != null ? <span style={{ color: T.ashFaint, fontWeight: 500 }}>{` · ${fmtPct(ofViewers)} of viewers`}</span> : null}
                  </span>
                </div>
                <div style={{ height: 10, background: T.panelAlt, borderRadius: 999 }}>
                  <div style={{ height: 10, width: `${Math.min(100, (st.value / top) * 100)}%`, background: T.accent, borderRadius: 999, opacity: 1 - i * 0.15 }} />
                </div>
                {st.sub && <div className="text-[10px] mt-0.5" style={{ ...ui.body, color: T.ashFaint }}>{st.sub}</div>}
              </div>
            );
          })}
        </div>

        {daySeries && (
          <>
            <Eyebrow ui={ui} right={<CsvButton ui={ui} onClick={() => downloadCsv("Atlas Page Views.csv", ["Date", "Views", "New viewers", "Checkouts started"], Object.values(f.days).sort((a, b) => a.date.localeCompare(b.date)).map((d) => [d.date, d.views, d.newViewers, d.checkoutsStarted]))} />}>Views by day</Eyebrow>
            <div className="p-3.5 mb-5" style={s.card}>
              <Bars ui={ui} buckets={daySeries} ariaLabel="Page views by day" />
            </div>
          </>
        )}

        {!scopeEvent && (
          <>
            <Eyebrow ui={ui}>By event</Eyebrow>
            <RankList
              ui={ui}
              items={scopedEvents
                .map((e) => ({ e, f: funnel.byEvent[e.id] }))
                .filter((x) => x.f && x.f.uniqueViewers > 0)
                .sort((a, b) => b.f.uniqueViewers - a.f.uniqueViewers)
                .slice(0, 10)
                .map(({ e, f: ef }) => ({ key: e.id, label: e.title || "Untitled", value: ef.uniqueViewers, extra: `viewers · ${fmtPct(pct(ef.viewersWhoBooked, ef.uniqueViewers))} booked` }))}
            />
          </>
        )}
      </>
    );
  }

  /* ----- Audience ----- */
  if (section === "audience") {
    const adults = sum(salesRows, (r) => r.adults);
    const minors = sum(salesRows, (r) => r.minors);
    const childOnly = salesRows.filter((r) => r.childOnly).length;
    const bands = [
      { label: "Under 10", test: (a) => a < 10 },
      { label: "10–12", test: (a) => a >= 10 && a <= 12 },
      { label: "13–15", test: (a) => a >= 13 && a <= 15 },
      { label: "16–17", test: (a) => a >= 16 && a <= 17 },
    ].map((b) => ({ label: b.label, value: childAges.ages.filter(b.test).length }));
    // Leaderboard across everything this account has run (not just range).
    const players = {};
    allRows.filter((r) => scopeIds.has(r.eventId)).forEach((r) => {
      const p = players[r.uid] || (players[r.uid] = { uid: r.uid, callsign: r.callsign || "Player", booked: 0, attended: 0, lastMs: 0 });
      p.booked += 1;
      if (r.checkedIn) p.attended += 1;
      if ((r.bookedAtMs || 0) > p.lastMs) { p.lastMs = r.bookedAtMs || 0; p.callsign = r.callsign || p.callsign; }
    });
    const leaders = Object.values(players).sort((a, b) => b.attended - a.attended || b.booked - a.booked).slice(0, 10);
    const repeaters = Object.values(players).filter((p) => p.booked >= 2).length;
    const playerCount = Object.keys(players).length;
    const teamRows = topTeamIds.map((id) => ({ key: id, label: teamNames[id] || "…", value: teamCounts[id] }));
    const soloHeads = sum(salesRows.filter((r) => !r.teamId), (r) => r.heads);
    content = (
      <>
        <div data-full className="grid grid-cols-2 gap-2.5 mb-5 desk-stats">
          <Stat ui={ui} label="Players" value={ret.total} sub={`Booked ${rangeLabel}`} />
          <Stat ui={ui} label="Returning" value={fmtPct(ret.rate)} tone="accent" sub={`${ret.returning} came back for another event`} />
          <Stat ui={ui} label="Repeat players" value={repeaters} sub={`Of ${playerCount} who've ever booked ${scopeEvent ? "it" : "with you"}`} />
          <Stat ui={ui} label="Teams represented" value={teamIdsAll.length} sub={`${soloHeads} player${soloHeads === 1 ? "" : "s"} with no team`} />
        </div>

        <Eyebrow ui={ui}>New vs returning</Eyebrow>
        <Split ui={ui} parts={[{ label: "New", value: ret.fresh }, { label: "Returning", value: ret.returning }]} />

        <Eyebrow ui={ui}>Adults vs children</Eyebrow>
        <Split ui={ui} parts={[{ label: "Adults", value: adults }, { label: "Children", value: minors }]} />
        {minors > 0 && (
          <>
            <Eyebrow ui={ui}>Children's ages</Eyebrow>
            {childAges.loading ? (
              <Empty ui={ui}>Loading ages…</Empty>
            ) : (
              <RankList ui={ui} items={bands} />
            )}
            <Note ui={ui}>
              Age on the event date, from {childAges.ages.length} child profile{childAges.ages.length === 1 ? "" : "s"}.
              {childOnly > 0 ? ` ${childOnly} booking${childOnly === 1 ? " was" : "s were"} children only (parent not playing).` : ""}
              {childAges.capped ? ` Based on the first ${AGE_LOOKUP_CAP} family bookings.` : ""}
            </Note>
          </>
        )}

        {teamRows.length > 0 && (
          <>
            <Eyebrow ui={ui}>Top teams</Eyebrow>
            <RankList ui={ui} items={teamRows} format={(v) => `${v}`} />
          </>
        )}

        <Eyebrow
          ui={ui}
          right={leaders.length > 0 ? <CsvButton ui={ui} onClick={() => downloadCsv("Atlas Players.csv", ["Callsign", "Events booked", "Events attended"], Object.values(players).sort((a, b) => b.attended - a.attended || b.booked - a.booked).map((p) => [p.callsign, p.booked, p.attended]))} /> : null}
        >
          Most loyal players
        </Eyebrow>
        {leaders.length === 0 ? (
          <Empty ui={ui}>No bookings yet.</Empty>
        ) : (
          <div className="mb-5" style={s.card}>
            {leaders.map((p, i) => (
              <div key={p.uid} className="flex items-center gap-3 px-3.5 py-2.5" style={{ borderTop: i ? `1px solid ${T.line}` : "none" }}>
                <span className="text-[12px] w-5 text-right" style={{ ...ui.mono, color: i < 3 ? T.accent : T.ashFaint, fontWeight: 600 }}>{i + 1}</span>
                <span className="flex-1 text-[13px] font-medium truncate" style={{ ...ui.body, color: T.ash }}>{p.callsign}</span>
                <span className="text-[11px]" style={{ ...ui.mono, color: T.ashDim }}>{p.attended} attended · {p.booked} booked</span>
              </div>
            ))}
          </div>
        )}
        <Eyebrow ui={ui}>Where players come from</Eyebrow>
        {areas.loading || (!areas.data && !areas.error) ? (
          <Empty ui={ui}>Loading locations…</Empty>
        ) : areas.error ? (
          <Empty ui={ui}>Player locations start showing here once this update is live on the server.</Empty>
        ) : !areas.data.known ? (
          <Empty ui={ui}>No locations yet. Players' approximate areas are saved when they allow location in the Atlas app.</Empty>
        ) : (
          <>
            {areas.data.distanceKnown > 0 && (
              <>
                <div data-full className="grid grid-cols-2 gap-2.5 mb-3 desk-stats">
                  <Stat ui={ui} label="Avg distance" value={`${areas.data.avgMiles} mi`} sub="Home to the event, straight line" />
                  <Stat ui={ui} label="Within 50 mi" value={fmtPct(pct((areas.data.distance.lt25 || 0) + (areas.data.distance["25to50"] || 0), areas.data.distanceKnown))} sub={`Of ${areas.data.distanceKnown} bookings with a location`} />
                </div>
                <RankList ui={ui} items={DISTANCE_LABELS.map(([id, label]) => ({ key: id, label, value: areas.data.distance[id] || 0 }))} />
              </>
            )}
            {Object.keys(areas.data.byState).length > 0 && (
              <RankList ui={ui} items={Object.entries(areas.data.byState).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([code, value]) => ({ key: code, label: STATE_LABELS[code] || code, value }))} />
            )}
            <Note ui={ui}>Based on {areas.data.known} of {areas.data.players} players who've shared their location (all time, not filtered by date). Areas are rounded to about 7 miles; you never see who lives where.</Note>
          </>
        )}
      </>
    );
  }

  /* ----- Game day ----- */
  if (section === "gameday") {
    const noShows = gameRows.length - gameCheckedIn;
    const walkUps = gameRows.filter((r) => r.bookedAtMs != null && localDateStr(new Date(r.bookedAtMs)) >= r.eventDate && localDateStr(new Date(r.bookedAtMs)) <= r.eventEnd);
    const methods = {};
    gameRows.filter((r) => r.checkedIn).forEach((r) => {
      const m = r.checkInMethod === "code" ? "Typed code" : r.checkInMethod === "scan" || r.checkInMethod === "qr" ? "QR scan" : r.checkInMethod ? "Manual" : "Manual";
      methods[m] = (methods[m] || 0) + 1;
    });
    // Arrivals by 15-minute slot of the day (all past events in scope combined).
    const slots = {};
    gameRows.forEach((r) => {
      if (r.checkedInAtMs == null) return;
      const d = new Date(r.checkedInAtMs);
      const slot = d.getHours() * 4 + Math.floor(d.getMinutes() / 15);
      slots[slot] = (slots[slot] || 0) + 1;
    });
    const slotKeys = Object.keys(slots).map(Number).sort((a, b) => a - b);
    const arrivals = [];
    if (slotKeys.length) {
      const lo = slotKeys[0];
      const hi = Math.min(slotKeys[slotKeys.length - 1], lo + 47);
      for (let k = lo; k <= hi; k += 1) {
        const h = Math.floor(k / 4), m = (k % 4) * 15;
        const label = `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")}${h < 12 ? "a" : "p"}`;
        arrivals.push({ key: String(k), label, value: slots[k] || 0 });
      }
    }
    const peak = arrivals.reduce((best, a) => (a.value > (best?.value || 0) ? a : best), null);
    const perEvent = pastScopedEvents
      .map((e) => {
        const rs = gameRows.filter((r) => r.eventId === e.id);
        return { key: e.id, label: `${e.title || "Untitled"} · ${shortDate(e.date)}`, value: pct(rs.filter((r) => r.checkedIn).length, rs.length) ?? 0, extra: `· ${rs.filter((r) => r.checkedIn).length}/${rs.length}`, n: rs.length };
      })
      .filter((x) => x.n > 0)
      .sort((a, b) => b.key.localeCompare(a.key));

    // Waivers + Pack List (single event only).
    let waiverBlock = null;
    let packBlock = null;
    if (scopeEvent && extras.id === scopeEvent.id) {
      const evBookings = bookingsByEvent[scopeEvent.id] || [];
      if (extras.signatures) {
        const needEvent = !!scopeEvent.waiver;
        const needVenue = venueWaiverOn(scopeEvent);
        const ev1 = new Set(), ven = new Set(), any = new Set();
        extras.signatures.forEach((sg) => {
          if (!sg?.uid) return;
          any.add(sg.uid);
          if (sg.dependentId) return;
          if (sg.waiverKind === "venue") ven.add(sg.uid);
          else if (sg.guardianAbsent !== true) ev1.add(sg.uid);
        });
        const complete = evBookings.filter((b) => (b.guardianPlaying === false ? any.has(b.uid) : (!needEvent || ev1.has(b.uid)) && (!needVenue || ven.has(b.uid)))).length;
        const minorSigs = extras.signatures.filter((sg) => sg.dependentId).length;
        waiverBlock = (
          <>
            <Eyebrow ui={ui}>Waivers</Eyebrow>
            <div data-full className="grid grid-cols-2 gap-2.5 mb-5 desk-stats">
              <Stat ui={ui} label="Bookings fully signed" value={fmtPct(pct(complete, evBookings.length))} tone="good" sub={`${complete} of ${evBookings.length}`} />
              {needEvent && <Stat ui={ui} label="Event waiver" value={ev1.size} sub="Adult signatures" />}
              {needVenue && <Stat ui={ui} label="Venue waiver" value={ven.size} sub={scopeEvent.venueWaiver?.venueName || scopeEvent.venueName || "Venue"} />}
              {minorSigs > 0 && <Stat ui={ui} label="Signed for children" value={minorSigs} />}
            </div>
          </>
        );
      }
      if (extras.packing) {
        const items = packItems(scopeEvent);
        const byId = Object.fromEntries(items.map((it) => [it.id, it.label]));
        const required = items.filter((it) => it.required);
        let checked = 0, passed = 0, ready = 0, people = 0;
        const missed = {};
        extras.packing.forEach((p) => {
          Object.values(p.staffCheck || {}).forEach((rec) => {
            checked += 1;
            if (rec.status === "passed") passed += 1;
            (rec.missing || []).forEach((id) => { missed[id] = (missed[id] || 0) + 1; });
          });
          Object.values(p.attendees || {}).forEach((ticks) => {
            people += 1;
            if (required.every((it) => ticks?.[it.id] === true)) ready += 1;
          });
        });
        packBlock = (
          <>
            <Eyebrow ui={ui}>Pack List</Eyebrow>
            <div data-full className="grid grid-cols-2 gap-2.5 mb-5 desk-stats">
              <Stat ui={ui} label="Passed gear check" value={fmtPct(pct(passed, checked))} tone="good" sub={`${passed} of ${checked} checked by staff`} />
              <Stat ui={ui} label="Packed before arriving" value={fmtPct(pct(ready, people))} sub={`${ready} of ${people} ticked every required item`} />
            </div>
            {Object.keys(missed).length > 0 && (
              <>
                <Eyebrow ui={ui}>Most-missed items</Eyebrow>
                <RankList ui={ui} items={Object.entries(missed).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, value]) => ({ key: id, label: byId[id] || "Removed item", value, tone: "alert" }))} />
              </>
            )}
          </>
        );
      }
    }

    content = (
      <>
        {gameRows.length === 0 ? (
          <Empty ui={ui}>{scopeEvent ? (eventEndDay(scopeEvent) >= today ? "Game-day numbers fill in after the event." : "No bookings for this event.") : `No past events with bookings in the last ${rangeLabel}.`}</Empty>
        ) : (
          <>
            <div data-full className="grid grid-cols-2 gap-2.5 mb-5 desk-stats">
              <Stat ui={ui} label="Check-in rate" value={fmtPct(checkInRate)} tone="good" sub={`${gameCheckedIn} of ${gameRows.length} bookings`} />
              <Stat ui={ui} label="No-shows" value={noShows} tone={noShows ? "alert" : undefined} sub={fmtPct(pct(noShows, gameRows.length)) + " of bookings"} />
              <Stat ui={ui} label="Booked on game day" value={walkUps.length} sub="Walk-ups who booked at the gate" />
              <Stat ui={ui} label="Peak arrivals" value={peak ? peak.label : "—"} sub={peak ? `${peak.value} checked in that 15 min` : "No check-in times yet"} />
            </div>

            {arrivals.length > 0 && (
              <>
                <Eyebrow ui={ui}>Arrivals per 15 min</Eyebrow>
                <div className="p-3.5 mb-5" style={s.card}>
                  {!scopeEvent && <div className="text-[10px] mb-1" style={{ ...ui.body, color: T.ashFaint }}>All {pastScopedEvents.length} past events combined, by time of day</div>}
                  <Bars ui={ui} buckets={arrivals} ariaLabel="Check-ins per 15 minutes" />
                </div>
              </>
            )}

            {Object.keys(methods).length > 0 && (
              <>
                <Eyebrow ui={ui}>How players checked in</Eyebrow>
                <Split ui={ui} parts={Object.entries(methods).map(([label, value]) => ({ label, value }))} />
              </>
            )}

            {!scopeEvent && perEvent.length > 1 && (
              <>
                <Eyebrow ui={ui}>Check-in rate by event</Eyebrow>
                <RankList ui={ui} items={perEvent.slice(0, 10)} format={(v) => `${Math.round(v)}%`} max={100} />
              </>
            )}
          </>
        )}

        {scopeEvent && extras.loading && <Empty ui={ui}>Loading waivers and gear checks…</Empty>}
        {waiverBlock}
        {packBlock}
        {!scopeEvent && <Note ui={ui}>Pick a single event above for its waiver completion and Pack List results.</Note>}

        {gameRows.length > 0 && (
          <div className="flex justify-end mb-5 -mt-2">
            <CsvButton ui={ui} onClick={() => downloadCsv("Atlas Check-Ins.csv", ["Event", "Event date", "Callsign", "Players", "Booked at", "Checked in", "Checked in at", "Method"], gameRows.map((r) => [r.ev.title || "", r.eventDate, r.callsign || "", r.heads, r.bookedAtMs ? new Date(r.bookedAtMs).toLocaleString() : "", r.checkedIn ? "Yes" : "No", r.checkedInAtMs ? new Date(r.checkedInAtMs).toLocaleString() : "", r.checkInMethod || ""]))} />
          </div>
        )}
      </>
    );
  }

  /* ----- Feedback ----- */
  if (section === "feedback") {
    const list = (feedback.events || []).filter((e) => scopeIds.has(e.eventId));
    const responses = sum(list, (e) => e.responses);
    const avg = responses ? sum(list, (e) => e.average * e.responses) / responses : null;
    content = feedback.loading || feedback.events === null ? (
      <Empty ui={ui}>Loading feedback…</Empty>
    ) : feedback.error ? (
      <Empty ui={ui}>Couldn't load feedback right now.</Empty>
    ) : list.length === 0 ? (
      <Empty ui={ui}>No ratings yet. The day after each event, checked-in players are asked to rate it — their answers show up here, without names.</Empty>
    ) : (
      <>
        <div data-full className="grid grid-cols-2 gap-2.5 mb-5 desk-stats">
          <Stat ui={ui} label="Average rating" value={avg == null ? "—" : `${avg.toFixed(1)} ★`} tone="accent" sub={`${responses} rating${responses === 1 ? "" : "s"}`} />
          <Stat ui={ui} label="Comments" value={sum(list, (e) => e.comments.length)} sub={`${list.length} event${list.length === 1 ? "" : "s"} rated`} />
        </div>
        <Eyebrow ui={ui}>By event</Eyebrow>
        {list.map((e) => (
          <div key={e.eventId} className="p-3.5 mb-2.5" style={s.card}>
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-[13px] font-medium truncate" style={{ ...ui.body, color: T.ash }}>{e.eventTitle}</div>
                <div className="text-[10px]" style={{ ...ui.body, color: T.ashFaint }}>{longDate(e.eventDate)} · {e.responses} rating{e.responses === 1 ? "" : "s"}</div>
              </div>
              <div className="text-[15px] font-semibold" style={{ ...ui.mono, color: T.accent }}>{e.average.toFixed(1)} ★</div>
            </div>
            {e.comments.slice(0, 5).map((c, i) => (
              <div key={i} className="text-[12px] mt-2 pl-2.5 leading-snug" style={{ ...ui.body, color: T.ashDim, borderLeft: `2px solid ${T.line}` }}>
                <span style={{ ...ui.mono, color: T.ashFaint }}>{c.rating}★ </span>{c.text}
              </div>
            ))}
            {e.comments.length > 5 && <div className="text-[10px] mt-1.5" style={{ ...ui.body, color: T.ashFaint }}>+{e.comments.length - 5} more comments</div>}
          </div>
        ))}
      </>
    );
  }

  /* ----- Compare ----- */
  if (section === "compare") {
    const defaultIds = sortedEvents.filter((e) => (bookingsByEvent[e.id] || []).length > 0).slice(0, 3).map((e) => e.id);
    const picked = (compareIds || defaultIds).filter((id) => published.some((e) => e.id === id));
    const toggle = (id) => {
      const cur = compareIds || defaultIds;
      if (cur.includes(id)) setCompareIds(cur.filter((x) => x !== id));
      else if (cur.length < 4) setCompareIds([...cur, id]);
    };
    const fbBy = Object.fromEntries((feedback.events || []).map((e) => [e.eventId, e]));
    const cols = picked.map((id) => {
      const e = published.find((x) => x.id === id);
      const rs = allRows.filter((r) => r.eventId === id);
      const mt = moneyTotals(rs);
      const heads = sum(rs, (r) => r.heads);
      const cap = capacityOf(e);
      const isPast = eventEndDay(e) < today;
      const fn = funnel.byEvent[id];
      const rt = returningSplit(rs, allRows);
      const fb = fbBy[id];
      return {
        e,
        cells: [
          ["Date", longDate(e.date)],
          ["Players", String(heads)],
          ["Capacity filled", cap ? fmtPct(pct(heads, cap)) : "No cap"],
          ["Net revenue", money(mt.net)],
          ["Net / player", heads && mt.paidBookings ? money(Math.round(mt.net / heads)) : "—"],
          ["Page viewers", fn?.tracking ? String(fn.uniqueViewers) : "—"],
          ["View → booking", fn?.uniqueViewers ? fmtPct(pct(fn.viewersWhoBooked, fn.uniqueViewers)) : "—"],
          ["Interested", String((interestedByEvent[id] || []).length)],
          ["Check-in rate", isPast ? fmtPct(pct(rs.filter((r) => r.checkedIn).length, rs.length)) : "Upcoming"],
          ["No-shows", isPast ? String(rs.filter((r) => !r.checkedIn).length) : "—"],
          ["Returning players", fmtPct(rt.rate)],
          ["Children", String(sum(rs, (r) => r.minors))],
          ["Rating", fb ? `${fb.average.toFixed(1)} ★ (${fb.responses})` : "—"],
        ],
      };
    });
    const rowLabels = cols[0]?.cells.map((c) => c[0]) || [];
    content = (
      <>
        <Eyebrow ui={ui}>Pick 2–4 events</Eyebrow>
        <div className="flex flex-wrap gap-1.5 mb-5">
          {sortedEvents.slice(0, 30).map((e) => {
            const on = picked.includes(e.id);
            return (
              <button
                key={e.id}
                onClick={() => toggle(e.id)}
                className="px-2.5 py-1 text-[11px] font-medium transition-transform duration-100 active:scale-95"
                style={{ ...ui.body, borderRadius: T.rPill, background: on ? T.tint : T.panel, color: on ? T.accent : T.ashDim, border: `1px solid ${on ? T.accent : T.line}`, opacity: !on && picked.length >= 4 ? 0.5 : 1 }}
              >
                {e.title || "Untitled"} · {shortDate(e.date)}
              </button>
            );
          })}
        </div>
        {cols.length < 2 ? (
          <Empty ui={ui}>Pick at least two events to compare them side by side.</Empty>
        ) : (
          <>
            <div className="mb-3 overflow-x-auto" style={s.card}>
              <table className="w-full text-[12px]" style={{ ...ui.body, borderCollapse: "collapse", minWidth: 120 + cols.length * 110 }}>
                <thead>
                  <tr>
                    <th className="text-left px-3 py-2.5" style={{ color: T.ashFaint, fontWeight: 500 }} />
                    {cols.map((c) => (
                      <th key={c.e.id} className="text-left px-3 py-2.5" style={{ color: T.ash, fontWeight: 600, verticalAlign: "bottom" }}>{c.e.title || "Untitled"}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rowLabels.map((label, ri) => (
                    <tr key={label} style={{ borderTop: `1px solid ${T.line}` }}>
                      <td className="px-3 py-2" style={{ color: T.ashFaint, whiteSpace: "nowrap" }}>{label}</td>
                      {cols.map((c) => (
                        <td key={c.e.id} className="px-3 py-2" style={{ ...ui.mono, color: T.ash, whiteSpace: "nowrap" }}>{c.cells[ri][1]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-between items-center mb-5">
              <span className="text-[10px]" style={{ ...ui.body, color: T.ashFaint }}>All-time numbers for each event; the date range doesn't apply here.</span>
              <CsvButton ui={ui} onClick={() => downloadCsv("Atlas Event Comparison.csv", ["Metric", ...cols.map((c) => c.e.title || "Untitled")], rowLabels.map((l, ri) => [l, ...cols.map((c) => c.cells[ri][1])]))} />
            </div>
          </>
        )}
      </>
    );
  }

  return (
    <Shell ui={ui} onBack={onBack} title={scopeEvent && initialEventId ? scopeEvent.title || "Event" : "Analytics"} subtitle={initialEventId ? "Event analytics" : null}>
      {header}
      {error && <Empty ui={ui}>Some bookings couldn't be loaded. Numbers may be incomplete.</Empty>}
      <DeskSections desktop={ui.isDesktop} heads={[Eyebrow]} maxColumns={3} minWidth={380}>{content}</DeskSections>
    </Shell>
  );
}

function exportBookings(rows, scopeEvent) {
  downloadCsv(
    scopeEvent ? `Atlas Sales - ${(scopeEvent.title || "Event").replace(/[^\w -]/g, "")}.csv` : "Atlas Sales.csv",
    ["Event", "Event date", "Field / venue", "Booked at", "Callsign", "Players", "Children", "Price tier", "Tickets", "Rentals", "Your net", "Paid with voucher", "Checked in"],
    rows.map((r) => [
      r.ev.title || "",
      r.eventDate,
      r.ev.fieldName || r.ev.venueName || "",
      r.bookedAtMs ? new Date(r.bookedAtMs).toLocaleString() : "",
      r.callsign || "",
      r.heads,
      r.minors,
      r.priceTier || "",
      r.money ? (r.money.tickets / 100).toFixed(2) : "0.00",
      r.money ? (r.money.rentals / 100).toFixed(2) : "0.00",
      r.money ? (r.money.net / 100).toFixed(2) : "0.00",
      r.voucherRedeemedId ? "Yes" : "",
      r.checkedIn ? "Yes" : "",
    ])
  );
}

function Shell({ ui, onBack, title, subtitle, children }) {
  const { T } = ui;
  return (
    <div className="h-full overflow-y-auto pb-24" style={{ background: T.void }}>
      <div className="px-6 pt-6 pb-3 flex items-center gap-3">
        {onBack && (
          <button onClick={onBack} aria-label="Back" className="flex items-center justify-center transition-transform duration-100 active:scale-90 shrink-0" style={{ width: 40, height: 40, borderRadius: 12, background: T.panel, border: `1px solid ${T.line}` }}>
            <ChevronLeft size={20} color={T.ash} />
          </button>
        )}
        <div className="min-w-0">
          {subtitle && <div className="text-[10px] font-semibold uppercase" style={{ ...ui.mono, color: T.accent, letterSpacing: "0.08em" }}>{subtitle}</div>}
          <div className="text-[30px] font-bold uppercase leading-none truncate" style={{ ...ui.cond, color: T.ash }}>{title}</div>
        </div>
      </div>
      <div className="px-6">{children}</div>
    </div>
  );
}
