// Shared helpers for main.pb.js. PocketBase evaluates each hook file's
// top-level code in a separate realm from hook callbacks, so shared code
// must live in a required module (see https://pocketbase.io/jsvm).
const MILESTONES = [
  { milestone: 30, minus: 7, plus: 7 },
  { milestone: 90, minus: 14, plus: 30 },
  { milestone: 180, minus: 30, plus: 30 },
  { milestone: 270, minus: 30, plus: 30 },
  { milestone: 360, minus: 30, plus: 30 },
];
const DAY = 86400000;
const AUDIT_SKIP = new Set(["id", "collectionId", "collectionName", "created", "updated", "expand"]);

function addDays(dateStr, days) {
  return new Date(new Date(dateStr + "T00:00:00Z").getTime() + days * DAY).toISOString().slice(0, 10);
}

function audit(app, table, recordId, action, field, oldValue, newValue, actorId) {
  const log = new Record(app.findCollectionByNameOrId("audit_log"));
  log.set("table_name", table);
  log.set("record_id", recordId);
  log.set("action", action);
  log.set("field", field || "");
  log.set("old_value", oldValue == null ? "" : String(oldValue));
  log.set("new_value", newValue == null ? "" : String(newValue));
  log.set("actor", actorId || "");
  app.saveNoValidate(log);
}

function nextCode(app, name, prefix) {
  let counter;
  try {
    counter = app.findFirstRecordByFilter("counters", 'name = "' + name + '"');
  } catch (_) {
    counter = new Record(app.findCollectionByNameOrId("counters"));
    counter.set("name", name);
    counter.set("value", 0);
  }
  const n = counter.getInt("value") + 1;
  counter.set("value", n);
  app.save(counter);
  return prefix + "-" + String(n).padStart(6, "0");
}

function episodeAnchor(rec) {
  const lkw = rec.getString("last_known_well");
  const lkwP = rec.getString("last_known_well_precision");
  if (lkw && lkwP && lkwP !== "unknown") return { date: lkw.slice(0, 10), used: "last_known_well" };
  const arr = rec.getString("arrival_datetime");
  const arrP = rec.getString("arrival_datetime_precision");
  if (arr && arrP && arrP !== "unknown") return { date: arr.slice(0, 10), used: "arrival" };
  return null;
}

function ensureFollowUps(app, episode) {
  const anchor = episodeAnchor(episode);
  const existing = app.findRecordsByFilter(
    "follow_ups", 'episode = "' + episode.id + '"', "milestone", 0, 0,
  );
  MILESTONES.forEach((m) => {
    const row = existing.find((r) => r.getInt("milestone") === m.milestone);
    if (!anchor) return;
    const dates = {
      anchor_used: anchor.used,
      due_date: addDays(anchor.date, m.milestone),
      window_start: addDays(anchor.date, m.milestone - m.minus),
      window_end: addDays(anchor.date, m.milestone + m.plus),
    };
    if (!row) {
      const fup = new Record(app.findCollectionByNameOrId("follow_ups"));
      fup.set("episode", episode.id);
      fup.set("milestone", m.milestone);
      fup.set("anchor_used", dates.anchor_used);
      fup.set("due_date", dates.due_date);
      fup.set("window_start", dates.window_start);
      fup.set("window_end", dates.window_end);
      app.saveNoValidate(fup);
    } else if (!row.getString("contact_outcome")) {
      // re-anchor milestones not yet attempted
      row.set("anchor_used", dates.anchor_used);
      row.set("due_date", dates.due_date);
      row.set("window_start", dates.window_start);
      row.set("window_end", dates.window_end);
      app.saveNoValidate(row);
    }
  });
}

// actor is only set when the caller is a users record; superusers/other auth
// have no users row and would violate the actor relation.
function actorId(e) {
  return e.auth && e.auth.collection().name === "users" ? e.auth.id : "";
}

module.exports = { MILESTONES, AUDIT_SKIP, addDays, audit, nextCode, episodeAnchor, ensureFollowUps, actorId };
