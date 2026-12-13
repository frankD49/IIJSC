import { fields, formFields, hasMissingColumn, missingKey, type Field } from "./dictionary.ts";

export interface FieldIssue {
  field: string;
  message: string;
}

type Row = Record<string, any>;

export interface ValidationResult {
  errors: FieldIssue[];
  warnings: FieldIssue[];
}

const isBlank = (v: any) => v === null || v === undefined || v === "";

/** Named cross-field rules. Dictionary `validation` column references these. */
export const CROSS_RULES: Record<
  string,
  (ctx: { episode: Row; outcome: Row | null; stay?: Row; followUp?: Row }) => FieldIssue[]
> = {
  thrombectomy_requires_imaging: ({ episode, outcome }) =>
    outcome?.thrombectomy === "yes" && episode.imaging_status !== "performed"
      ? [{ field: "thrombectomy", message: "Thrombectomy recorded but brain imaging was not performed" }]
      : [],
  discharge_after_arrival: ({ episode, outcome }) => {
    const d = outcome?.acute_discharge_date;
    const a = episode.arrival_datetime?.slice(0, 10);
    return d && a && d < a
      ? [{ field: "acute_discharge_date", message: "Discharge date is before arrival" }]
      : [];
  },
  disposition_vital_consistent: ({ outcome }) =>
    outcome?.discharge_disposition === "died_in_hospital" && outcome?.vital_status_discharge !== "deceased"
      ? [{ field: "vital_status_discharge", message: "Disposition is died in hospital but vital status is not deceased" }]
      : [],
  mrs6_means_deceased: ({ outcome }) =>
    Number(outcome?.discharge_mrs) === 6 && outcome?.vital_status_discharge !== "deceased"
      ? [{ field: "discharge_mrs", message: "mRS 6 requires vital status deceased" }]
      : [],
  rehab_order: ({ stay }) => {
    if (!stay) return [];
    const { rehab_referral_date: r, rehab_admission_date: a, rehab_discharge_date: d } = stay;
    const issues: FieldIssue[] = [];
    if (a && d && d < a) issues.push({ field: "rehab_discharge_date", message: "Rehab discharge is before admission" });
    if (r && a && a < r) issues.push({ field: "rehab_admission_date", message: "Rehab admission is before referral" });
    return issues;
  },
  assessment_in_window: ({ followUp }) => {
    if (!followUp?.assessment_date || !followUp.window_start || !followUp.window_end) return [];
    const d = followUp.assessment_date;
    return d < followUp.window_start || d > followUp.window_end
      ? [{ field: "assessment_date", message: `Assessment outside permitted window ${followUp.window_start}–${followUp.window_end}` }]
      : [];
  },
  fu_mrs6_means_deceased: ({ followUp }) =>
    Number(followUp?.fu_mrs) === 6 && followUp?.fu_vital_status !== "deceased"
      ? [{ field: "fu_mrs", message: "mRS 6 requires vital status deceased" }]
      : [],
};

function fieldValue(f: Field, source: Row | null): { value: any; missing: any } {
  if (!source) return { value: null, missing: null };
  const missing = hasMissingColumn(f) ? source[missingKey(f.key)] : null;
  const value = source[f.key];
  // For coded text fields a missing code can sit in the value column itself.
  if (!hasMissingColumn(f) && f.missingOptions.includes(value)) {
    return { value: null, missing: value };
  }
  return { value, missing };
}

/** True when a hidden-by-rule field still holds data (conflict to surface). */
function hiddenConflict(f: Field, source: Row | null, all: Row): FieldIssue[] {
  if (!f.visibilityRule || !source) return [];
  const [dep, want] = f.visibilityRule.split("=");
  if (all[dep] === want) return [];
  const { value } = fieldValue(f, source);
  return !isBlank(value)
    ? [{ field: f.key, message: `Entered data is hidden because ${dep} is "${all[dep]}"` }]
    : [];
}

function essentialErrors(f: Field, source: Row | null, applies: boolean): FieldIssue[] {
  if (!f.essentialAtSubmit || !applies) return [];
  const { value, missing } = fieldValue(f, source);
  if (isBlank(value) && isBlank(missing)) {
    return [{ field: f.key, message: `${f.label} is required (or record a missing-data reason)` }];
  }
  return [];
}

export function validateSubmission(
  episode: Row,
  outcome: Row | null,
  stays: Row[],
  followUps: Row[],
  today: string = new Date().toISOString().slice(0, 10),
): ValidationResult {
  const errors: FieldIssue[] = [];
  const warnings: FieldIssue[] = [];
  const dict = fields();

  const merged: Row = { ...episode, ...(outcome ?? {}) };

  // Event + risk-form essentials always apply (both live on the episode row).
  for (const f of formFields("event").concat(formFields("risk"))) {
    errors.push(...essentialErrors(f, episode, true));
    warnings.push(...hiddenConflict(f, episode, merged));
  }

  // Acute outcome essentials apply for acute episodes, or when an outcome
  // record exists at all (rehab-only referrals may carry outside acute data).
  const acuteApplies = episode.episode_type === "acute" || outcome != null;
  for (const f of formFields("acute")) {
    errors.push(...essentialErrors(f, outcome, acuteApplies));
    warnings.push(...hiddenConflict(f, outcome, merged));
  }

  // Range checks on event + risk + acute fields.
  for (const f of dict.filter((f) => ["event", "risk", "acute"].includes(f.form))) {
    const src = f.form === "acute" ? outcome : episode;
    const { value } = fieldValue(f, src);
    const range = f.validation.find((v) => v.startsWith("range:"));
    if (range && !isBlank(value)) {
      const [min, max] = range.slice(6).split("-").map(Number);
      const n = Number(value);
      if (Number.isNaN(n) || n < min || n > max) {
        errors.push({ field: f.key, message: `${f.label} must be between ${min} and ${max}` });
      }
    }
  }

  // Rehab essentials apply when a stay exists.
  for (const stay of stays) {
    for (const f of formFields("rehab")) {
      errors.push(...essentialErrors(f, stay, true));
    }
  }

  // Follow-up: contact outcome required only for milestones already due.
  for (const fu of followUps) {
    const due = fu.due_date && fu.due_date <= today;
    const hasOutcome = !isBlank(fu.contact_outcome);
    if (due && !hasOutcome) {
      warnings.push({
        field: `follow_up_${fu.milestone}`,
        message: `${fu.milestone}-day follow-up is due (${fu.due_date}) with no contact outcome`,
      });
    }
    if (!isBlank(fu.contact_outcome) && fu.contact_outcome !== "NA" && isBlank(fu.assessment_date)) {
      errors.push({ field: `follow_up_${fu.milestone}`, message: `${fu.milestone}-day follow-up has an outcome but no assessment date` });
    }
  }

  // Cross-field rules.
  for (const f of dict) {
    for (const v of f.validation) {
      if (!v.startsWith("cross:")) continue;
      const rule = CROSS_RULES[v.slice(6)];
      if (!rule) continue;
      if (f.form === "follow_up") {
        for (const fu of followUps) {
          const issues = rule({ episode, outcome, followUp: fu });
          (v === "cross:assessment_in_window" ? warnings : errors).push(...issues);
        }
      } else if (f.form === "rehab") {
        for (const stay of stays) errors.push(...rule({ episode, outcome, stay }));
      } else {
        errors.push(...rule({ episode, outcome }));
      }
    }
  }

  return { errors, warnings };
}
