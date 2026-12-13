/// <reference path="../pb_data/types.d.ts" />

// IIJSC stroke registry collections (v2 plan, phase 1) — PocketBase edition.
// Missing-data codes: UNK unknown, ND undocumented, NP not performed, NA not applicable.

const MISSING = ["UNK", "ND", "NP", "NA"];
const PRECISION = ["exact", "estimated", "date_only", "unknown"];
const ENTRY = '(@request.auth.role = "data_entry" || @request.auth.role = "admin")';
const AUTHED = '@request.auth.id != ""';
const PARENT_EDITABLE = '(episode.status = "draft" || episode.status = "returned")';
const PARENT_NOT_UNDER_REVIEW = 'episode.status != "submitted"';

const missingSel = (name, required = false) => ({
  name, type: "select", required, maxSelect: 1, values: MISSING,
});
const precisionSel = (name) => ({
  name, type: "select", required: false, maxSelect: 1, values: PRECISION,
});
const sel = (name, values, required = false) => ({
  name, type: "select", required, maxSelect: 1, values,
});
const num = (name, extra = {}) => ({ name, type: "number", ...extra });
// Clinical scores are nullable text: PocketBase coerces unset number fields to
// 0 in storage, so a real zero and a never-entered score are indistinguishable.
// Text keeps "" vs "0" distinct; the pattern blocks non-numeric input and
// app-side validation enforces ranges.
const score = (name) => ({ name, type: "text", pattern: "^[0-9]{1,3}(\\.[0-9]+)?$" });
const txt = (name, extra = {}) => ({ name, type: "text", ...extra });
const dt = (name) => ({ name, type: "date" });
const rel = (name, collectionId, required = true, cascadeDelete = true) => ({
  name, type: "relation", collectionId, required, cascadeDelete, maxSelect: 1,
});
const ref = (collectionId) => ({
  name: "created_by", type: "relation", collectionId, required: false, cascadeDelete: false, maxSelect: 1,
});
// Collections built with an explicit fields list don't get system autodates
// automatically — the plan requires server timestamps, so append them.
const withTs = (c) => {
  c.fields.add(
    new Field({ name: "created", type: "autodate", onCreate: true, onUpdate: false }),
    new Field({ name: "updated", type: "autodate", onCreate: true, onUpdate: true }),
  );
  return c;
};

migrate((app) => {
  // --- extend the built-in users auth collection --------------------------
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(
    new Field({ name: "role", type: "select", required: true, maxSelect: 1, values: ["data_entry", "reviewer", "admin"] }),
    new Field({ name: "can_export", type: "bool" }),
  );
  users.listRule = AUTHED;
  users.viewRule = AUTHED;
  users.createRule = '@request.auth.role = "admin"';
  users.updateRule = '@request.auth.role = "admin" || @request.auth.id = id'; // role/can_export self-edits blocked in pb_hooks
  app.save(users);

  // --- counters for generated codes ---------------------------------------
  app.save(withTs(new Collection({
    type: "base",
    name: "counters",
    fields: [txt("name", { required: true }), num("value", { required: true })],
    listRule: AUTHED, viewRule: AUTHED,
    createRule: null, updateRule: null, deleteRule: null,
    indexes: ["CREATE UNIQUE INDEX counters_name ON counters (name)"],
  })));

  // --- participants --------------------------------------------------------
  app.save(withTs(new Collection({
    type: "base",
    name: "participants",
    fields: [txt("participant_code") /* set by pb_hooks; unique index enforces integrity */, ref(users.id)],
    listRule: AUTHED, viewRule: AUTHED,
    createRule: ENTRY, updateRule: ENTRY, deleteRule: null,
    indexes: ["CREATE UNIQUE INDEX participants_code ON participants (participant_code)"],
  })));

  // --- stroke_episodes -----------------------------------------------------
  const participants = app.findCollectionByNameOrId("participants");
  app.save(withTs(new Collection({
    type: "base",
    name: "stroke_episodes",
    fields: [
      txt("episode_id") /* set by pb_hooks; unique index enforces integrity */,
      rel("participant", participants.id, true, false),
      txt("client_request_id"),
      sel("episode_type", ["acute", "rehab_referral"]),
      sel("ascertainment_source", ["ward_admission", "emergency", "outpatient", "referral_external", "other", "UNK"]),
      score("age_at_stroke"),
      missingSel("age_at_stroke_missing"),
      sel("sex", ["male", "female", "UNK", "ND"]),
      sel("first_or_recurrent", ["first", "recurrent", "UNK"]),
      sel("referral_source", ["emergency", "outpatient", "inpatient_transfer", "community", "other", "UNK", "ND"]),
      dt("last_known_well"), precisionSel("last_known_well_precision"),
      sel("witnessed_onset", ["yes", "no", "UNK", "NA"]),
      dt("arrival_datetime"), precisionSel("arrival_datetime_precision"),
      sel("final_stroke_type", ["ischaemic", "intracerebral_haemorrhage", "subarachnoid_haemorrhage", "undetermined"]),
      sel("imaging_status", ["performed", "NP", "UNK"]),
      dt("imaging_datetime"), precisionSel("imaging_datetime_precision"),
      score("nihss_initial"), missingSel("nihss_initial_missing"),
      score("pre_stroke_mrs"), missingSel("pre_stroke_mrs_missing"),
      sel("hypertension", ["yes", "no", "UNK", "ND"]),
      sel("diabetes", ["yes", "no", "UNK", "ND"]),
      sel("atrial_fibrillation", ["yes", "no", "UNK", "ND"]),
      sel("smoking_status", ["never", "former", "current", "UNK", "ND"]),
      sel("status", ["draft", "submitted", "returned", "approved"], true),
      { name: "submitted_by", type: "relation", collectionId: users.id, required: false, cascadeDelete: false, maxSelect: 1 },
      dt("submitted_at"),
      ref(users.id),
    ],
    listRule: AUTHED, viewRule: AUTHED,
    createRule: `${ENTRY} && status = "draft"`,
    updateRule: ENTRY, // status/field constraints enforced in pb_hooks
    deleteRule: null,
    indexes: [
      "CREATE UNIQUE INDEX episodes_id ON stroke_episodes (episode_id)",
      "CREATE UNIQUE INDEX episodes_client_request ON stroke_episodes (client_request_id) WHERE client_request_id != ''",
      "CREATE INDEX episodes_participant ON stroke_episodes (participant)",
      "CREATE INDEX episodes_status ON stroke_episodes (status)",
    ],
  })));

  // --- acute_outcomes -------------------------------------------------------
  const episodes = app.findCollectionByNameOrId("stroke_episodes");
  app.save(withTs(new Collection({
    type: "base",
    name: "acute_outcomes",
    fields: [
      rel("episode", episodes.id),
      sel("thrombolysis", ["yes", "no", "NP", "NA"]),
      sel("thrombectomy", ["yes", "no", "NP", "NA"]),
      { name: "complications", type: "select", maxSelect: 8, values: ["pneumonia", "uti", "pressure_injury", "dvt_pe", "malignant_infarction", "haemorrhagic_transformation", "other", "none"] },
      dt("acute_discharge_date"), missingSel("acute_discharge_date_missing"),
      sel("discharge_disposition", ["home", "inpatient_rehab", "transfer_other_facility", "died_in_hospital", "left_ama", "UNK"]),
      sel("vital_status_discharge", ["alive", "deceased", "UNK"]),
      score("discharge_mrs"), missingSel("discharge_mrs_missing"),
    ],
    listRule: AUTHED, viewRule: AUTHED,
    createRule: `${ENTRY} && ${PARENT_EDITABLE}`,
    updateRule: `${ENTRY} && ${PARENT_EDITABLE}`,
    deleteRule: `${ENTRY} && ${PARENT_EDITABLE}`,
    indexes: ["CREATE UNIQUE INDEX outcomes_episode ON acute_outcomes (episode)"],
  })));

  // --- rehab_stays ----------------------------------------------------------
  app.save(withTs(new Collection({
    type: "base",
    name: "rehab_stays",
    fields: [
      rel("episode", episodes.id),
      dt("rehab_referral_date"), dt("rehab_admission_date"), dt("rehab_discharge_date"),
      sel("adl_instrument", ["barthel", "fim", "other"]),
      txt("adl_instrument_version"),
      score("adl_admission_score"), missingSel("adl_admission_score_missing"),
      score("adl_discharge_score"), missingSel("adl_discharge_score_missing"),
      sel("rehab_discharge_destination", ["home", "acute_ward", "other_facility", "died", "ongoing", "UNK"]),
    ],
    listRule: AUTHED, viewRule: AUTHED,
    createRule: `${ENTRY} && ${PARENT_EDITABLE}`,
    updateRule: `${ENTRY} && ${PARENT_EDITABLE}`,
    deleteRule: `${ENTRY} && ${PARENT_EDITABLE}`,
    indexes: ["CREATE INDEX stays_episode ON rehab_stays (episode)"],
  })));

  // --- follow_ups -----------------------------------------------------------
  app.save(withTs(new Collection({
    type: "base",
    name: "follow_ups",
    fields: [
      rel("episode", episodes.id),
      num("milestone", { required: true, onlyInt: true }),
      sel("anchor_used", ["last_known_well", "arrival", "none"]),
      dt("due_date"), dt("window_start"), dt("window_end"),
      dt("assessment_date"),
      sel("contact_outcome", ["completed", "unreachable", "declined", "NA"]),
      sel("respondent", ["patient", "proxy", "clinical_record", "NA"]),
      sel("fu_vital_status", ["alive", "deceased", "UNK"]),
      score("fu_mrs"), missingSel("fu_mrs_missing"),
      sel("fu_recurrent_stroke", ["yes", "no", "UNK"]),
      sel("fu_readmission", ["yes", "no", "UNK"]),
    ],
    listRule: AUTHED, viewRule: AUTHED,
    // milestones accrue after initial approval; frozen only while under review
    createRule: `${ENTRY} && ${PARENT_NOT_UNDER_REVIEW}`,
    updateRule: `${ENTRY} && ${PARENT_NOT_UNDER_REVIEW}`,
    deleteRule: null,
    indexes: [
      "CREATE UNIQUE INDEX fups_episode_milestone ON follow_ups (episode, milestone)",
      "CREATE INDEX fups_episode ON follow_ups (episode)",
    ],
  })));

  // --- review_events / audit_log / export_events ----------------------------
  app.save(withTs(new Collection({
    type: "base",
    name: "review_events",
    fields: [
      rel("episode", episodes.id),
      sel("event", ["submit", "return", "approve", "reopen"], true),
      { name: "actor", type: "relation", collectionId: users.id, required: false, cascadeDelete: false, maxSelect: 1 },
      txt("reason"),
    ],
    listRule: AUTHED, viewRule: AUTHED,
    createRule: null, updateRule: null, deleteRule: null, // written by hooks only
    indexes: ["CREATE INDEX review_episode ON review_events (episode)"],
  })));

  app.save(withTs(new Collection({
    type: "base",
    name: "audit_log",
    fields: [
      txt("table_name", { required: true }),
      txt("record_id", { required: true }),
      sel("action", ["insert", "update", "delete"], true),
      txt("field"), txt("old_value"), txt("new_value"),
      { name: "actor", type: "relation", collectionId: users.id, required: false, cascadeDelete: false, maxSelect: 1 },
    ],
    listRule: '(@request.auth.role = "reviewer" || @request.auth.role = "admin")',
    viewRule: '(@request.auth.role = "reviewer" || @request.auth.role = "admin")',
    createRule: null, updateRule: null, deleteRule: null,
    indexes: ["CREATE INDEX audit_record ON audit_log (table_name, record_id)"],
  })));

  app.save(withTs(new Collection({
    type: "base",
    name: "export_events",
    fields: [
      { name: "exported_by", type: "relation", collectionId: users.id, required: false, cascadeDelete: false, maxSelect: 1 },
      txt("dataset_version", { required: true }),
      { name: "filters", type: "json" },
      { name: "row_counts", type: "json" },
    ],
    listRule: '(@request.auth.can_export = true || @request.auth.role = "admin")',
    viewRule: '(@request.auth.can_export = true || @request.auth.role = "admin")',
    createRule: '@request.auth.can_export = true',
    updateRule: null, deleteRule: null,
  })));
}, (app) => {
  for (const name of ["export_events", "audit_log", "review_events", "follow_ups", "rehab_stays", "acute_outcomes", "stroke_episodes", "participants", "counters"]) {
    app.delete(app.findCollectionByNameOrId(name));
  }
});
