// Independent recalculation of the five Phase 4 summary measures.
//
// Phase 4 acceptance: "Recalculate all five independently from the exported
// CSVs. On agreement, pilot." This script implements each measure a second
// time — its own parsing and its own logic over the exported CSV rows — and
// compares the result against computeMeasures(), the exact code the summary
// page runs over live records. A disagreement means either the page, the
// export, or the recalculation has a bug; all are worth catching.
//
// CSVs inline missing-data codes into the value cell (no *_missing columns),
// so on the CSV side a cell of UNK/ND/NP/NA is the effective value for coded
// fields and means "no usable value" for numeric/datetime fields. This mirrors
// computeMeasures()'s eff() rule: value, else missing code, else "".
import { pbAdmin, assert } from "./lib.ts";
import { buildExport } from "../lib/export.ts";
import { parseCsv } from "../lib/csv.ts";
import { fields } from "../lib/dictionary.ts";
import { computeMeasures, type Measures, type FollowUpRow } from "../lib/measures.ts";

type Row = Record<string, any>;

const MISSING = new Set(["UNK", "ND", "NP", "NA"]);
const NUM = /^\d+(\.\d+)?$/;
const DT = /^\d{4}-\d{2}-\d{2}/;
const PRECISE = new Set(["exact", "estimated"]);

const records = (csv: string): Row[] => {
  const rows = parseCsv(csv);
  const header = rows[0];
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
};

// --- the independent implementation, operating purely on CSV text ----------

function csvMeasures(episodes: Row[], stays: Row[], followUps: Row[], today: string): Measures {
  // 1. stroke case mix — a missing-coded type buckets under its code; a truly
  //    blank cell is "unrecorded" (same bucketing computeMeasures produces).
  const caseMix: Record<string, number> = {};
  for (const e of episodes) {
    const t = e.final_stroke_type || "unrecorded";
    caseMix[t] = (caseMix[t] ?? 0) + 1;
  }

  // 2. arrival-to-imaging — usable requires plausible datetimes, performed
  //    imaging, and precision of exact/estimated on both timestamps.
  const acute = episodes.filter((e) => e.episode_type === "acute");
  const usable = acute.filter(
    (e) =>
      DT.test(e.arrival_datetime) &&
      e.imaging_status === "performed" &&
      DT.test(e.imaging_datetime) &&
      PRECISE.has(e.arrival_datetime_precision) &&
      PRECISE.has(e.imaging_datetime_precision),
  );
  const minutes = usable
    .map(
      (e) =>
        (new Date(e.imaging_datetime.replace(" ", "T")).getTime() -
          new Date(e.arrival_datetime.replace(" ", "T")).getTime()) /
        60000,
    )
    .filter((m) => m >= 0);
  const median = minutes.length
    ? minutes.sort((a, b) => a - b)[Math.floor(minutes.length / 2)]
    : null;

  // 3. acute discharge outcomes — episodes.csv merges outcome fields; a record
  //    exists iff any acute-form cell is non-blank (missing codes count, since
  //    a code is data). vital unknown = anything not definitely alive/deceased.
  const acuteKeys = fields()
    .filter((f) => f.form === "acute" && f.exportFile === "episodes")
    .map((f) => f.key);
  const withOutcome = episodes.filter((e) => acuteKeys.some((k) => e[k] !== ""));
  const dispositions: Record<string, number> = {};
  let vitalUnknown = 0;
  for (const e of withOutcome) {
    const d = e.discharge_disposition;
    dispositions[d] = (dispositions[d] ?? 0) + 1;
    if (!["alive", "deceased"].includes(e.vital_status_discharge)) vitalUnknown++;
  }

  // 4. rehab functional change — discharged stays with a usable numeric pair
  //    plus instrument and version. Missing-coded scores fail NUM and drop out.
  const discharged = stays.filter((s) => DT.test(s.rehab_discharge_date));
  const paired = discharged.filter(
    (s) =>
      NUM.test(s.adl_admission_score) &&
      NUM.test(s.adl_discharge_score) &&
      s.adl_instrument !== "" &&
      !MISSING.has(s.adl_instrument) &&
      s.adl_instrument_version !== "" &&
      !MISSING.has(s.adl_instrument_version),
  );
  const meanChange = paired.length
    ? paired.reduce((a, s) => a + (Number(s.adl_discharge_score) - Number(s.adl_admission_score)), 0) /
      paired.length
    : null;

  // 5. follow-up completion per milestone — due = due_date <= today.
  const fupByMilestone = [30, 90, 180, 270, 360].map((m): FollowUpRow => {
    const rows = followUps.filter(
      (f) => Number(f.milestone) === m && DT.test(f.due_date) && f.due_date.slice(0, 10) <= today,
    );
    const by = (o: string) => rows.filter((f) => f.contact_outcome === o).length;
    return {
      m,
      due: rows.length,
      completed: by("completed"),
      unreachable: by("unreachable"),
      declined: by("declined"),
      na: by("NA"),
      outstanding: rows.filter((f) => f.contact_outcome === "").length,
    };
  });

  return {
    approvedCount: episodes.length,
    caseMix,
    imaging: {
      acute: acute.length,
      usable: usable.length,
      excluded: acute.length - usable.length,
      medianMinutes: median,
    },
    discharge: { withOutcome: withOutcome.length, dispositions, vitalUnknown },
    rehab: { discharged: discharged.length, paired: paired.length, meanChange },
    followUps: fupByMilestone,
  };
}

// --- comparison --------------------------------------------------------------

function compare(page: Measures, csv: Measures) {
  const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const fmt = (m: Measures) => ({
    approved: m.approvedCount,
    caseMix: m.caseMix,
    imaging: { ...m.imaging, medianMinutes: m.imaging.medianMinutes === null ? null : Math.round(m.imaging.medianMinutes) },
    discharge: m.discharge,
    rehab: { ...m.rehab, meanChange: m.rehab.meanChange === null ? null : Number(m.rehab.meanChange.toFixed(6)) },
    followUps: m.followUps,
  });
  const a = fmt(page);
  const b = fmt(csv);

  assert(a.approved === b.approved, `approved count: page ${a.approved} vs csv ${b.approved}`);
  assert(eq(a.caseMix, b.caseMix), `case mix: page ${JSON.stringify(a.caseMix)} vs csv ${JSON.stringify(b.caseMix)}`);
  assert(eq(a.imaging, b.imaging), `arrival-to-imaging: page ${JSON.stringify(a.imaging)} vs csv ${JSON.stringify(b.imaging)}`);
  assert(eq(a.discharge, b.discharge), `discharge outcomes: page ${JSON.stringify(a.discharge)} vs csv ${JSON.stringify(b.discharge)}`);
  assert(eq(a.rehab, b.rehab), `rehab change: page ${JSON.stringify(a.rehab)} vs csv ${JSON.stringify(b.rehab)}`);
  assert(eq(a.followUps, b.followUps), `follow-up completion: page ${JSON.stringify(a.followUps)} vs csv ${JSON.stringify(b.followUps)}`);

  console.log("  ok: approved episode count agrees");
  console.log(`  ok: case mix agrees — ${JSON.stringify(a.caseMix)}`);
  console.log(`  ok: arrival-to-imaging agrees — ${a.imaging.usable}/${a.imaging.acute} usable, median ${a.imaging.medianMinutes ?? "—"} min`);
  console.log(`  ok: discharge outcomes agree — ${a.discharge.withOutcome} outcomes, ${a.discharge.vitalUnknown} vital unknown`);
  console.log(`  ok: rehab functional change agrees — ${a.rehab.paired}/${a.rehab.discharged} paired, mean ${a.rehab.meanChange ?? "—"}`);
  console.log(`  ok: follow-up completion agrees — ${a.followUps.map((r) => `${r.m}d:${r.completed}/${r.due}`).join(" ")}`);
}

async function main() {
  const pb = await pbAdmin();
  const today = new Date().toISOString().slice(0, 10);

  // Side A: the page's computation over live records.
  const episodes = await pb.collection("stroke_episodes").getFullList({ filter: 'status = "approved"' });
  const epIds = episodes.map((e: Row) => e.id);
  const epFilter = epIds.map((id: string) => `episode = "${id}"`).join(" || ") || 'id = ""';
  const [outcomes, stays, followUps] = epIds.length
    ? await Promise.all([
        pb.collection("acute_outcomes").getFullList({ filter: epFilter }),
        pb.collection("rehab_stays").getFullList({ filter: epFilter }),
        pb.collection("follow_ups").getFullList({ filter: epFilter }),
      ])
    : [[], [], []];
  const page = computeMeasures({ episodes, outcomes, stays, followUps, today });

  // Side B: the independent implementation over exported CSV text.
  const { files } = await buildExport(pb, "recalc-summary-script", { status: "approved" });
  const get = (name: string) => files.find((f) => f.name === name)!.content;
  const csv = csvMeasures(records(get("episodes.csv")), records(get("rehab_stays.csv")), records(get("follow_ups.csv")), today);

  compare(page, csv);
  console.log("\nsummary recalculation agrees with exported CSVs.");
}

main().catch((e) => {
  console.error(e?.response?.data ?? e);
  process.exit(1);
});
