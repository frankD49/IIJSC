import { readFileSync } from "node:fs";
import path from "node:path";
import { parseCsv } from "./csv.ts";

export const MISSING_CODES = ["UNK", "ND", "NP", "NA"] as const;
export type MissingCode = (typeof MISSING_CODES)[number];

export interface Field {
  key: string;
  form: string;
  exportFile: "episodes" | "rehab_stays" | "follow_ups" | "";
  label: string;
  definition: string;
  type: "generated" | "text" | "integer" | "decimal" | "date" | "datetime" | "precision" | "coded" | "multi_coded";
  allowedValues: string[];
  unit: string;
  source: string;
  requiredStage: "always" | "at_submit" | "on_assessment" | "system";
  essentialAtSubmit: boolean;
  missingOptions: MissingCode[];
  visibilityRule: string; // "" or "other_key=value"
  validation: string[]; // e.g. ["range:0-42", "cross:rehab_order"]
}

export const DICTIONARY_VERSION = "1.0.0";
export const DICTIONARY_EFFECTIVE_DATE = "2026-12-13";

let cache: Field[] | null = null;

export function loadDictionary(): Field[] {
  if (cache) return cache;
  const csvPath = path.join(process.cwd(), "data-dictionary.csv");
  const rows = parseCsv(readFileSync(csvPath, "utf8"));
  const header = rows[0];
  const idx = (name: string) => header.indexOf(name);
  cache = rows.slice(1).map((r) => ({
    key: r[idx("key")],
    form: r[idx("form")],
    exportFile: r[idx("export_file")] as Field["exportFile"],
    label: r[idx("label")],
    definition: r[idx("definition")],
    type: r[idx("type")] as Field["type"],
    allowedValues: r[idx("allowed_values")] ? r[idx("allowed_values")].split("|") : [],
    unit: r[idx("unit")],
    source: r[idx("source")],
    requiredStage: r[idx("required_stage")] as Field["requiredStage"],
    essentialAtSubmit: r[idx("essential_at_submit")] === "yes",
    missingOptions: (r[idx("missing_options")] ? r[idx("missing_options")].split("|") : []) as MissingCode[],
    visibilityRule: r[idx("visibility_rule")],
    validation: r[idx("validation")] ? r[idx("validation")].split(";") : [],
  }));
  return cache;
}

export const fields = () => loadDictionary();
export const formFields = (form: string) => fields().filter((f) => f.form === form);
export const exportFields = (file: string) =>
  fields().filter((f) => f.exportFile === file);
export const fieldByKey = (key: string) => fields().find((f) => f.key === key);

/** Numeric/date fields carry their missing reason in a `<key>_missing` column. */
export const missingKey = (key: string) => `${key}_missing`;

/** Does this field store its missing code in a companion column? */
export function hasMissingColumn(f: Field): boolean {
  return ["integer", "decimal", "date"].includes(f.type) && f.missingOptions.length > 0;
}
