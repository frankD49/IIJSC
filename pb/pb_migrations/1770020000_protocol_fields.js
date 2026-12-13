/// <reference path="../pb_data/types.d.ts" />

// Protocol alignment (dictionary v1.1.0) — SSNAP/GWTG acute-pathway fields and
// SIREN regional risk-factor / stroke-characterisation fields.
// SSNAP: inpatient_at_onset, arrival_mode, first_ward_type, stroke_unit
//   admission+arrival, onset_during_sleep, swallow_screen.
// GWTG: nihss_first_datetime, thrombolysis_not_given_reason,
//   discharge_antithrombotic, discharge_statin.
// SIREN: ethnicity, education_level, heart_failure, dyslipidaemia, CKD, HIV,
//   sickle cell, alcohol, lifestyle/psychosocial factors, family history,
//   hypertension treatment status, admission BP, OCSP, TOAST, SMASH-U,
//   ECG/echo/carotid workup.

const MISSING = ["UNK", "ND", "NP", "NA"];
const PRECISION = ["exact", "estimated", "date_only", "unknown"];
const YNU = ["yes", "no", "UNK", "ND"];

const sel = (name, values, required = false) => ({
  name, type: "select", required, maxSelect: 1, values,
});
const missingSel = (name) => ({
  name, type: "select", required: false, maxSelect: 1, values: MISSING,
});
const precisionSel = (name) => ({
  name, type: "select", required: false, maxSelect: 1, values: PRECISION,
});
const score = (name) => ({ name, type: "text", pattern: "^[0-9]{1,3}(\\.[0-9]+)?$" });
const dt = (name) => ({ name, type: "date" });

const EPISODE_FIELDS = [
  // --- SSNAP / GWTG acute-pathway fields -----------------------------------
  sel("inpatient_at_onset", YNU),
  sel("arrival_mode", ["ambulance", "private_vehicle", "public_transport", "walked", "other", "UNK", "ND"]),
  sel("onset_during_sleep", YNU),
  sel("first_ward_type", ["emergency_observation", "medical_ward", "stroke_unit", "icu_hdu", "other", "UNK", "ND"]),
  sel("stroke_unit_admission", YNU),
  dt("stroke_unit_arrival_datetime"), precisionSel("stroke_unit_arrival_precision"),
  dt("nihss_first_datetime"), precisionSel("nihss_first_precision"),
  sel("imaging_modality", ["ct", "mri", "ct_and_mri", "other", "UNK"]),

  // --- SIREN regional risk factors ------------------------------------------
  sel("ethnicity", ["akan", "ewe", "ga_adangbe", "mole_dagbani", "gurma", "grusi", "mande", "yoruba", "igbo", "hausa_fulani", "other", "UNK", "ND"]),
  sel("education_level", ["none", "primary", "secondary", "tertiary", "UNK", "ND"]),
  sel("heart_failure", YNU),
  sel("dyslipidaemia", YNU),
  sel("chronic_kidney_disease", YNU),
  sel("hiv_status", ["positive", "negative", "UNK", "ND"]),
  sel("sickle_cell_disease", YNU),
  sel("alcohol_use", ["never", "former", "current", "UNK", "ND"]),
  { name: "lifestyle_risk_factors", type: "select", maxSelect: 7, values: ["low_vegetable_diet", "high_red_meat_diet", "added_salt", "sedentary_lifestyle", "substance_abuse", "herbal_medication", "none"] },
  { name: "psychosocial_factors", type: "select", maxSelect: 4, values: ["chronic_stress", "depression", "recent_major_life_event", "none"] },
  sel("family_history_stroke", YNU),
  sel("hypertension_treatment", ["not_on_treatment", "on_treatment", "resistant", "UNK", "ND"]),
  score("admission_sbp"), missingSel("admission_sbp_missing"),
  score("admission_dbp"), missingSel("admission_dbp_missing"),

  // --- SIREN stroke characterisation / workup -------------------------------
  sel("ocsp_classification", ["TACI", "PACI", "LACI", "POCI", "UNK", "ND"]),
  sel("ischemic_etiology", ["large_artery_atherosclerosis", "cardioembolism", "small_vessel_occlusion", "other_determined", "undetermined", "NP", "UNK"]),
  sel("ich_etiology", ["structural_lesion", "medication_related", "amyloid_angiopathy", "systemic_disease", "hypertension", "undetermined", "NP", "UNK"]),
  sel("ecg_performed", ["yes", "no", "NP", "UNK"]),
  sel("echocardiography_status", ["performed", "NP", "UNK"]),
  sel("carotid_imaging_status", ["performed", "NP", "UNK"]),
];

const OUTCOME_FIELDS = [
  sel("swallow_screen", ["yes", "no", "NP", "UNK", "ND"]),
  sel("thrombolysis_not_given_reason", ["outside_time_window", "contraindicated", "mild_or_improving", "patient_declined", "service_unavailable", "other", "UNK", "NA"]),
  sel("discharge_antithrombotic", ["none", "antiplatelet", "anticoagulant", "antiplatelet_and_anticoagulant", "contraindicated", "UNK", "ND"]),
  sel("discharge_statin", ["yes", "no", "contraindicated", "UNK", "ND"]),
];

migrate((app) => {
  const episodes = app.findCollectionByNameOrId("stroke_episodes");
  for (const f of EPISODE_FIELDS) episodes.fields.add(new Field(f));
  app.save(episodes);

  const outcomes = app.findCollectionByNameOrId("acute_outcomes");
  for (const f of OUTCOME_FIELDS) outcomes.fields.add(new Field(f));
  app.save(outcomes);
}, (app) => {
  const episodes = app.findCollectionByNameOrId("stroke_episodes");
  for (const f of EPISODE_FIELDS) episodes.fields.removeByName(f.name);
  app.save(episodes);

  const outcomes = app.findCollectionByNameOrId("acute_outcomes");
  for (const f of OUTCOME_FIELDS) outcomes.fields.removeByName(f.name);
  app.save(outcomes);
});
