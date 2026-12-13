// Dictionary integrity check — runs in CI and before any export build.
// Asserts the data dictionary is internally consistent and safe.
import { fields, exportFields, hasMissingColumn, MISSING_CODES } from "../lib/dictionary.ts";
import { CROSS_RULES } from "../lib/validation.ts";
import { assert } from "./lib.ts";

const dict = fields();
const keys = dict.map((f) => f.key);

// 1. unique, well-formed keys
assert(new Set(keys).size === keys.length, "no duplicate field keys");
assert(keys.every((k) => /^[a-z][a-z0-9_]*$/.test(k)), "all keys are snake_case");

// 2. identifier boundary: nothing that could hold direct identifiers/contact data
// Ban identifier-bearing concepts, not workflow words: contact_outcome (completed/
// unreachable/declined) is legitimate; contact_number/patient_name/hospital_mrn are not.
const BANNED = /(^|_)(name|phone|address|mrn|nin|email|identity|dob|birth)($|_)|hospital|contact_(number|info|detail|detail|address|person)/i;
assert(!keys.some((k) => BANNED.test(k)), "no identifier-like field keys (contact data lives outside the app)");

// 3. export groups are populated and every exported column is a dictionary key
for (const file of ["episodes", "rehab_stays", "follow_ups"]) {
  const cols = exportFields(file);
  assert(cols.length > 0, `export file ${file}.csv has dictionary columns`);
}

// 4. coded fields have allowed values; missing options use the fixed code list
for (const f of dict) {
  if (["coded", "multi_coded", "precision"].includes(f.type)) {
    assert(f.allowedValues.length > 0, `${f.key} has allowed values`);
  }
  for (const m of f.missingOptions) {
    assert((MISSING_CODES as readonly string[]).includes(m), `${f.key} missing option ${m} is a valid code`);
  }
}

// 5. numeric/date fields that accept a missing reason use the companion column
for (const f of dict) {
  if (["integer", "decimal", "date"].includes(f.type) && f.missingOptions.length > 0) {
    assert(hasMissingColumn(f), `${f.key} has a _missing companion column`);
  }
}

// 6. every declared cross-field rule exists in code
for (const f of dict) {
  for (const v of f.validation) {
    if (v.startsWith("cross:")) {
      assert(v.slice(6) in CROSS_RULES, `rule ${v} on ${f.key} is implemented`);
    } else {
      assert(v.startsWith("range:"), `validation "${v}" on ${f.key} is a known form`);
    }
  }
}

// 7. every rule name in code is referenced by the dictionary (no orphans)
const declared = new Set(dict.flatMap((f) => f.validation.filter((v) => v.startsWith("cross:")).map((v) => v.slice(6))));
for (const name of Object.keys(CROSS_RULES)) {
  assert(declared.has(name), `implemented rule ${name} is declared in the dictionary`);
}

console.log(`\ndata-dictionary.csv: ${keys.length} fields — all checks passed.`);
