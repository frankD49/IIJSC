// Seed synthetic cases covering the plan's required edge cases, plus staff users.
// Run after `pocketbase serve` is up and a superuser exists:
//   PB_ADMIN_EMAIL=... PB_ADMIN_PASSWORD=... node scripts/seed.ts
import { pbAdmin, assert } from "./lib.ts";

const pw = "registry-staff-123";

async function main() {
  const pb = await pbAdmin();

  // --- staff users ---
  const users: [string, string, boolean][] = [
    ["entrant@iijsc.test", "data_entry", false],
    ["reviewer@iijsc.test", "reviewer", false],
    ["exporter@iijsc.test", "admin", true],
  ];
  for (const [email, role, canExport] of users) {
    const existing = await pb.collection("users").getFirstListItem(`email = "${email}"`).catch(() => null);
    if (existing) {
      await pb.collection("users").update(existing.id, { role, can_export: canExport });
    } else {
      await pb.collection("users").create({
        email, password: pw, passwordConfirm: pw, role, can_export: canExport, emailVisibility: true,
      });
    }
    console.log(`user: ${email} (${role}${canExport ? ", can_export" : ""})`);
  }

  // idempotent seed marker: skip if any participant exists
  const existing = await pb.collection("participants").getFullList({ requestKey: "seed-check" }).catch(() => []);
  if (existing.length) {
    console.log(`participants already exist (${existing.length}) — skipping case seeding`);
    return;
  }

  const ago = (days: number) => new Date(Date.now() - days * 86400000);
  const d = (days: number) => ago(days).toISOString().slice(0, 10);
  const ts = (days: number, h = 9, m = 0) =>
    `${d(days)} ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;

  async function mkEpisode(participant: string, fields: Record<string, any>) {
    const rec = await pb.collection("stroke_episodes").create({ participant, status: "draft", ...fields });
    return rec;
  }
  const approve = async (id: string) =>
    pb.collection("stroke_episodes").update(id, { status: "approved" });

  // 1. ischaemic acute, complete -> approved. Onset 45 days ago -> 30d milestone due.
  const p1 = await pb.collection("participants").create({});
  const e1 = await mkEpisode(p1.id, {
    episode_type: "acute", ascertainment_source: "ward_admission",
    age_at_stroke: "62", sex: "male", first_or_recurrent: "first",
    referral_source: "emergency",
    last_known_well: ts(45, 6), last_known_well_precision: "exact", witnessed_onset: "no",
    arrival_datetime: ts(45, 10, 30), arrival_datetime_precision: "exact",
    final_stroke_type: "ischaemic", imaging_status: "performed",
    imaging_datetime: ts(45, 11, 15), imaging_datetime_precision: "exact",
    nihss_initial: "9", pre_stroke_mrs: "0",
    hypertension: "yes", diabetes: "no", atrial_fibrillation: "no", smoking_status: "former",
    // SSNAP/GWTG pathway fields
    inpatient_at_onset: "no", arrival_mode: "ambulance", onset_during_sleep: "no",
    first_ward_type: "stroke_unit", stroke_unit_admission: "yes",
    stroke_unit_arrival_datetime: ts(45, 12), stroke_unit_arrival_precision: "estimated",
    nihss_first_datetime: ts(45, 10, 45), nihss_first_precision: "exact",
    imaging_modality: "ct",
    // SIREN risk factors + characterisation
    ethnicity: "akan", education_level: "secondary", heart_failure: "no",
    dyslipidaemia: "yes", chronic_kidney_disease: "no", hiv_status: "negative",
    sickle_cell_disease: "no", alcohol_use: "former",
    lifestyle_risk_factors: ["added_salt", "sedentary_lifestyle"],
    psychosocial_factors: ["chronic_stress"], family_history_stroke: "yes",
    hypertension_treatment: "on_treatment",
    admission_sbp: "168", admission_dbp: "95",
    ocsp_classification: "PACI", ischemic_etiology: "small_vessel_occlusion",
    ecg_performed: "yes", echocardiography_status: "NP", carotid_imaging_status: "performed",
  });
  await pb.collection("acute_outcomes").create({
    episode: e1.id, thrombolysis: "no", thrombectomy: "no",
    thrombolysis_not_given_reason: "outside_time_window",
    swallow_screen: "yes", discharge_antithrombotic: "antiplatelet", discharge_statin: "yes",
    complications: ["pneumonia"], acute_discharge_date: d(38),
    discharge_disposition: "inpatient_rehab", vital_status_discharge: "alive", discharge_mrs: "3",
  });
  // same episode carries TWO rehab stays (export check: once in episodes.csv, twice in rehab_stays.csv)
  await pb.collection("rehab_stays").create({
    episode: e1.id, rehab_referral_date: d(39), rehab_admission_date: d(38), rehab_discharge_date: d(24),
    adl_instrument: "barthel", adl_instrument_version: "v1",
    adl_admission_score: "40", adl_discharge_score: "75", rehab_discharge_destination: "home",
  });
  await pb.collection("rehab_stays").create({
    episode: e1.id, rehab_referral_date: d(20), rehab_admission_date: d(19), rehab_discharge_date: d(5),
    adl_instrument: "barthel", adl_instrument_version: "v1",
    adl_admission_score: "78", adl_discharge_score: "90", rehab_discharge_destination: "home",
  });
  await approve(e1.id);

  // 2. haemorrhagic stroke -> draft, deliberately partial (missing NIHSS)
  const p2 = await pb.collection("participants").create({});
  await mkEpisode(p2.id, {
    episode_type: "acute", ascertainment_source: "emergency",
    age_at_stroke: "55", sex: "female",
    referral_source: "inpatient_transfer",
    arrival_datetime: ts(10, 14), arrival_datetime_precision: "estimated",
    final_stroke_type: "intracerebral_haemorrhage", imaging_status: "performed",
    imaging_datetime: ts(10, 15), imaging_datetime_precision: "estimated",
    nihss_initial_missing: "ND", // undocumented, NOT zero
    pre_stroke_mrs: "0",
    // ICH subtyping (SMASH-U) + partial risk factors
    ich_etiology: "hypertension", hypertension: "yes", hypertension_treatment: "not_on_treatment",
    ethnicity: "ewe", admission_sbp: "210", admission_dbp: "118", ecg_performed: "yes",
  });

  // 3. unknown onset time — follow-ups anchor to arrival instead
  const p3 = await pb.collection("participants").create({});
  const e3 = await mkEpisode(p3.id, {
    episode_type: "acute", ascertainment_source: "ward_admission",
    age_at_stroke: "70", sex: "female", first_or_recurrent: "first",
    referral_source: "community",
    last_known_well_precision: "unknown", witnessed_onset: "no",
    arrival_datetime: ts(50, 8), arrival_datetime_precision: "date_only",
    final_stroke_type: "ischaemic", imaging_status: "performed",
    imaging_datetime: ts(50, 10), imaging_datetime_precision: "estimated",
    nihss_initial: "6", pre_stroke_mrs: "1",
    onset_during_sleep: "yes", // unknown-onset case woke with symptoms
    ocsp_classification: "POCI", ischemic_etiology: "undetermined",
    ethnicity: "ga_adangbe", smoking_status: "current", alcohol_use: "current",
    admission_sbp: "172", admission_dbp: "98", ecg_performed: "yes",
    carotid_imaging_status: "performed",
  });
  await pb.collection("acute_outcomes").create({
    episode: e3.id, acute_discharge_date: d(42),
    discharge_disposition: "home", vital_status_discharge: "alive", discharge_mrs: "2",
    discharge_antithrombotic: "antiplatelet", discharge_statin: "yes", swallow_screen: "yes",
  });
  await approve(e3.id);

  // 4. rehabilitation-only referral
  const p4 = await pb.collection("participants").create({});
  const e4 = await mkEpisode(p4.id, {
    episode_type: "rehab_referral", ascertainment_source: "referral_external",
    age_at_stroke: "48", sex: "male", first_or_recurrent: "first",
    referral_source: "inpatient_transfer",
    arrival_datetime: ts(30), arrival_datetime_precision: "date_only",
    final_stroke_type: "undetermined", imaging_status: "UNK",
    nihss_initial_missing: "NA", pre_stroke_mrs_missing: "UNK",
  });
  await pb.collection("rehab_stays").create({
    episode: e4.id, rehab_referral_date: d(30), rehab_admission_date: d(28), rehab_discharge_date: d(7),
    adl_instrument: "fim", adl_instrument_version: "v3",
    adl_admission_score: "62", adl_discharge_score: "91", rehab_discharge_destination: "home",
  });
  await approve(e4.id);

  // 5. recurrent stroke — SECOND episode for p1 (export check: 1 participant, 2 episodes)
  const e5 = await mkEpisode(p1.id, {
    episode_type: "acute", ascertainment_source: "emergency",
    age_at_stroke: "62", sex: "male", first_or_recurrent: "recurrent",
    referral_source: "emergency",
    last_known_well: ts(3, 22), last_known_well_precision: "estimated", witnessed_onset: "yes",
    arrival_datetime: ts(3, 8), arrival_datetime_precision: "exact",
    final_stroke_type: "ischaemic", imaging_status: "performed",
    imaging_datetime: ts(3, 8, 40), imaging_datetime_precision: "exact",
    nihss_initial: "4", pre_stroke_mrs: "3",
  });
  await approve(e5.id);

  // 6. unreachable follow-up: episode approved long ago, 30d milestone attempted but unreachable
  const p6 = await pb.collection("participants").create({});
  const e6 = await mkEpisode(p6.id, {
    episode_type: "acute", ascertainment_source: "outpatient",
    age_at_stroke: "58", sex: "female", first_or_recurrent: "first",
    referral_source: "outpatient",
    last_known_well: ts(40, 12), last_known_well_precision: "date_only",
    arrival_datetime: ts(40, 16), arrival_datetime_precision: "exact",
    final_stroke_type: "subarachnoid_haemorrhage", imaging_status: "performed",
    imaging_datetime: ts(40, 18), imaging_datetime_precision: "exact",
    nihss_initial: "12", pre_stroke_mrs: "0",
  });
  await pb.collection("acute_outcomes").create({
    episode: e6.id, acute_discharge_date: d(33),
    discharge_disposition: "home", vital_status_discharge: "alive", discharge_mrs: "4",
  });
  await approve(e6.id);
  const fup30 = await pb.collection("follow_ups").getFirstListItem(`episode = "${e6.id}" && milestone = 30`);
  await pb.collection("follow_ups").update(fup30.id, {
    contact_outcome: "unreachable", assessment_date: fup30.due_date.slice(0, 10),
  });

  console.log("seeded 6 episodes across 5 participants");
  assert(true, "seed complete");
}

main().catch((e) => {
  console.error(e?.response ?? e);
  process.exit(1);
});
