/// <reference path="../pb_data/types.d.ts" />

// IIJSC stroke registry backend logic (PocketBase hooks, goja JS).
// - Workflow transitions via /api/registry/{submit,review} custom endpoints
//   (every transition is recorded in review_events + audit_log atomically).
// - Episode edit guard: direct PATCH is forbidden once status leaves
//   draft/returned — backend-level enforcement tested by scripts/test-rules.ts.
// - Field-level audit on all clinical collections.
// - Follow-up milestone generation and death propagation.
// Shared helpers live in registry-utils.js (required per-callback because
// hook file top-level scope is a separate realm from callback scope).

const AUDITED = ["participants", "stroke_episodes", "acute_outcomes", "rehab_stays", "follow_ups"];

// --- generated codes -------------------------------------------------------
onRecordCreateRequest((e) => {
  try {
    const u = require(__hooks + "/registry-utils.js");
    if (!e.record.getString("participant_code")) {
      e.record.set("participant_code", u.nextCode(e.app, "participant", "P"));
    }
  } catch (err) {
    e.app.logger().error("participant code hook failed", "error", String(err), err && err.stack);
    throw new BadRequestError("participant code generation failed: " + String(err));
  }
  e.next();
}, "participants");

onRecordCreateRequest((e) => {
  const u = require(__hooks + "/registry-utils.js");
  if (!e.record.getString("episode_id")) {
    e.record.set("episode_id", u.nextCode(e.app, "episode", "E"));
  }
  e.next();
}, "stroke_episodes");

// --- users self-edit guard --------------------------------------------------
// Non-admins may update their own record (per the updateRule) but must not
// escalate role or export permission themselves.
onRecordUpdateRequest((e) => {
  if (e.auth && e.auth.collection().name === "_superusers") { e.next(); return; }
  const orig = e.record.original();
  const isAdmin = e.auth && e.auth.getString("role") === "admin";
  if (!isAdmin && (e.record.getString("role") !== orig.getString("role") ||
                   e.record.getBool("can_export") !== orig.getBool("can_export"))) {
    throw new ForbiddenError("cannot change your own role or export permission");
  }
  e.next();
}, "users");

// --- episode edit guard ----------------------------------------------------
// API rules only see the new record state, so the old-status lock lives here.
// requestInfo().data is empty on record events — compare record vs original()
// to detect attempted changes to workflow-managed fields.
onRecordUpdateRequest((e) => {
  if (e.auth && e.auth.collection().name === "_superusers") { e.next(); return; }
  const orig = e.record.original();
  const status = orig.getString("status");
  if (status !== "draft" && status !== "returned") {
    throw new ForbiddenError("episode is locked in status " + status);
  }
  ["status", "episode_id", "submitted_by", "submitted_at"].forEach((f) => {
    if (e.record.getString(f) !== orig.getString(f)) {
      throw new BadRequestError(f + " cannot be changed directly; use the review workflow");
    }
  });
  e.next();
}, "stroke_episodes");

// Child records share the parent's lock: once an episode leaves
// draft/returned, its acute outcome and rehab stays are read-only for
// non-superusers. (follow_ups deliberately stay editable — milestones accrue
// after the episode is approved.)
["acute_outcomes", "rehab_stays"].forEach((coll) => {
  onRecordUpdateRequest((e) => {
    if (e.auth && e.auth.collection().name === "_superusers") { e.next(); return; }
    const ep = e.app.findRecordById("stroke_episodes", e.record.getString("episode"));
    const status = ep.getString("status");
    if (status !== "draft" && status !== "returned") {
      throw new ForbiddenError("parent episode is locked in status " + status);
    }
    e.next();
  }, coll);
});

// participants: generated code is immutable; no edit lock needed.
onRecordUpdateRequest((e) => {
  if (e.auth && e.auth.collection().name === "_superusers") { e.next(); return; }
  if (e.record.getString("participant_code") !== e.record.original().getString("participant_code")) {
    throw new BadRequestError("participant_code cannot be changed");
  }
  e.next();
}, "participants");

// --- review workflow endpoints ---------------------------------------------
routerAdd("POST", "/api/registry/submit", (e) => {
  const auth = e.auth;
  if (!auth) throw new UnauthorizedError("sign in required");
  const role = auth.getString("role");
  if (role !== "data_entry" && role !== "admin") {
    throw new ForbiddenError("only data entry staff may submit");
  }
  const episodeId = e.requestInfo().body.episode;
  const rec = e.app.findRecordById("stroke_episodes", episodeId);
  const status = rec.getString("status");
  if (status !== "draft" && status !== "returned") {
    throw new BadRequestError("cannot submit an episode in status " + status);
  }
  rec.set("status", "submitted");
  rec.set("submitted_by", auth.id);
  rec.set("submitted_at", new Date().toISOString());
  e.app.save(rec);
  const ev = new Record(e.app.findCollectionByNameOrId("review_events"));
  ev.set("episode", rec.id);
  ev.set("event", "submit");
  ev.set("actor", auth.id);
  e.app.save(ev);
  require(__hooks + "/registry-utils.js").audit(e.app, "stroke_episodes", rec.id, "update", "status", status, "submitted", auth.id);
  return e.json(200, { ok: true });
});

routerAdd("POST", "/api/registry/review", (e) => {
  const auth = e.auth;
  if (!auth) throw new UnauthorizedError("sign in required");
  const role = auth.getString("role");
  if (role !== "reviewer" && role !== "admin") {
    throw new ForbiddenError("only reviewers may perform review actions");
  }
  const body = e.requestInfo().body;
  const action = body.action;
  const reason = (body.reason || "").trim();
  if ((action === "return" || action === "reopen") && !reason) {
    throw new BadRequestError("a reason is required to " + action);
  }
  const rec = e.app.findRecordById("stroke_episodes", body.episode);
  const status = rec.getString("status");
  let next = null;
  if (action === "return" && status === "submitted") next = "returned";
  if (action === "approve" && status === "submitted") next = "approved";
  if (action === "reopen" && status === "approved") next = "draft";
  if (!next) throw new BadRequestError("cannot " + action + " an episode in status " + status);
  rec.set("status", next);
  e.app.save(rec);
  const ev = new Record(e.app.findCollectionByNameOrId("review_events"));
  ev.set("episode", rec.id);
  ev.set("event", action);
  ev.set("actor", auth.id);
  ev.set("reason", reason);
  e.app.save(ev);
  require(__hooks + "/registry-utils.js").audit(e.app, "stroke_episodes", rec.id, "update", "status", status, next, auth.id);
  return e.json(200, { ok: true });
});

// --- field-level audit on API edits ----------------------------------------
// actor is only set when the caller is a users record; superusers/other auth
// have no users row and would violate the actor relation.
AUDITED.forEach((name) => {
  onRecordAfterCreateSuccess((e) => {
    const u = require(__hooks + "/registry-utils.js");
    u.audit(e.app, e.record.collection().name, e.record.id, "insert", null, null, null, u.actorId(e));
    e.next();
  }, name);
  onRecordAfterUpdateSuccess((e) => {
    const u = require(__hooks + "/registry-utils.js");
    const coll = e.record.collection().name;
    const orig = e.record.original().publicExport();
    const now = e.record.publicExport();
    Object.keys(now).forEach((k) => {
      if (u.AUDIT_SKIP.has(k)) return;
      const ov = JSON.stringify(orig[k] === undefined ? null : orig[k]);
      const nv = JSON.stringify(now[k] === undefined ? null : now[k]);
      if (ov !== nv) {
        u.audit(e.app, coll, e.record.id, "update", k, orig[k], now[k], u.actorId(e));
      }
    });
    e.next();
  }, name);
});

// --- follow-up generation ---------------------------------------------------
onRecordAfterCreateSuccess((e) => {
  require(__hooks + "/registry-utils.js").ensureFollowUps(e.app, e.record);
  e.next();
}, "stroke_episodes");

onRecordAfterUpdateSuccess((e) => {
  // re-anchor only if anchor fields changed
  const orig = e.record.original();
  const changed =
    orig.getString("last_known_well") !== e.record.getString("last_known_well") ||
    orig.getString("last_known_well_precision") !== e.record.getString("last_known_well_precision") ||
    orig.getString("arrival_datetime") !== e.record.getString("arrival_datetime") ||
    orig.getString("arrival_datetime_precision") !== e.record.getString("arrival_datetime_precision");
  if (changed) require(__hooks + "/registry-utils.js").ensureFollowUps(e.app, e.record);
  e.next();
}, "stroke_episodes");

// a completed follow-up reporting death marks later milestones not-applicable
onRecordAfterUpdateSuccess((e) => {
  if (e.record.getString("fu_vital_status") !== "deceased") {
    e.next();
    return;
  }
  const later = e.app.findRecordsByFilter(
    "follow_ups",
    'episode = "' + e.record.getString("episode") + '" && milestone > ' + e.record.getInt("milestone"),
    "milestone", 0, 0,
  );
  later.forEach((fup) => {
    if (!fup.getString("contact_outcome")) {
      fup.set("contact_outcome", "NA");
      e.app.saveNoValidate(fup);
    }
  });
  e.next();
}, "follow_ups");
