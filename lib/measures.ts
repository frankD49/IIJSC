// The five Phase 4 summary measures. Shared by the summary page (over live
// records) and scripts/recalc-summary.ts, which recomputes the same Measures
// shape independently from the exported CSVs and asserts agreement.
type Row = Record<string, any>;

const PRECISE = ["exact", "estimated"];

/** Effective value of a field: the value, else its missing-data code, else "". */
const eff = (row: Row, key: string) => row[key] || row[`${key}_missing`] || "";

export interface FollowUpRow {
  m: number;
  due: number;
  completed: number;
  unreachable: number;
  declined: number;
  na: number;
  outstanding: number;
}

export interface Measures {
  approvedCount: number;
  caseMix: Record<string, number>;
  imaging: { acute: number; usable: number; excluded: number; medianMinutes: number | null };
  discharge: { withOutcome: number; dispositions: Record<string, number>; vitalUnknown: number };
  rehab: { discharged: number; paired: number; meanChange: number | null };
  followUps: FollowUpRow[];
}

export function computeMeasures(input: {
  episodes: Row[];
  outcomes: Row[];
  stays: Row[];
  followUps: Row[];
  today: string; // "YYYY-MM-DD"
}): Measures {
  const { episodes, outcomes, stays, followUps, today } = input;
  const outcomeByEp = new Map(outcomes.map((o) => [o.episode, o]));

  // 1. stroke case mix
  const caseMix: Record<string, number> = {};
  for (const e of episodes) {
    const t = eff(e, "final_stroke_type") || "unrecorded";
    caseMix[t] = (caseMix[t] ?? 0) + 1;
  }

  // 2. arrival-to-imaging (eligible acute presentations, usable timestamps)
  const acute = episodes.filter((e) => e.episode_type === "acute");
  const usable = acute.filter(
    (e) =>
      e.arrival_datetime &&
      e.imaging_status === "performed" &&
      e.imaging_datetime &&
      PRECISE.includes(e.arrival_datetime_precision) &&
      PRECISE.includes(e.imaging_datetime_precision),
  );
  const minutes = usable
    .map(
      (e) =>
        (new Date(String(e.imaging_datetime).replace(" ", "T")).getTime() -
          new Date(String(e.arrival_datetime).replace(" ", "T")).getTime()) /
        60000,
    )
    .filter((m) => m >= 0);
  const median = minutes.length
    ? minutes.sort((a, b) => a - b)[Math.floor(minutes.length / 2)]
    : null;

  // 3. acute discharge outcomes
  const withOutcome = episodes.filter((e) => outcomeByEp.has(e.id));
  const dispositions: Record<string, number> = {};
  let vitalUnknown = 0;
  for (const e of withOutcome) {
    const o = outcomeByEp.get(e.id)!;
    const d = eff(o, "discharge_disposition");
    dispositions[d] = (dispositions[d] ?? 0) + 1;
    if (!["alive", "deceased"].includes(eff(o, "vital_status_discharge"))) vitalUnknown++;
  }

  // 4. rehab functional change (paired scores, same stay, same instrument+version)
  const discharged = stays.filter((s) => s.rehab_discharge_date);
  const paired = discharged.filter(
    (s) =>
      String(s.adl_admission_score ?? "") !== "" &&
      String(s.adl_discharge_score ?? "") !== "" &&
      s.adl_instrument &&
      s.adl_instrument_version,
  );
  const meanChange = paired.length
    ? paired.reduce(
        (a: number, s) => a + (Number(s.adl_discharge_score) - Number(s.adl_admission_score)),
        0,
      ) / paired.length
    : null;

  // 5. follow-up completion per milestone (due = due_date <= today)
  const fupByMilestone = [30, 90, 180, 270, 360].map((m) => {
    const rows = followUps.filter(
      (f) => Number(f.milestone) === m && f.due_date && String(f.due_date).slice(0, 10) <= today,
    );
    const by = (o: string) => rows.filter((f) => f.contact_outcome === o).length;
    const outstanding = rows.filter((f) => !f.contact_outcome).length;
    return {
      m,
      due: rows.length,
      completed: by("completed"),
      unreachable: by("unreachable"),
      declined: by("declined"),
      na: by("NA"),
      outstanding,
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
