import { Fragment } from "react";
import { serverClient } from "@/lib/pb";

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border rounded-lg bg-white p-4">
      <h2 className="font-semibold mb-2 text-sm">{title}</h2>
      {children}
    </section>
  );
}

const Row = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="flex justify-between text-sm py-0.5">
    <span className="text-gray-600">{label}</span>
    <span className="font-mono">{value}</span>
  </div>
);

const PRECISE = ["exact", "estimated"];

export default async function SummaryPage() {
  const pb = await serverClient();
  const today = new Date().toISOString().slice(0, 10);

  const episodes = await pb.collection("stroke_episodes").getFullList({
    filter: 'status = "approved"',
    expand: "participant",
  });
  const epIds = episodes.map((e: any) => e.id);
  const epFilter = epIds.map((id: string) => `episode = "${id}"`).join(" || ") || 'id = ""';
  const [outcomes, stays, followUps] = epIds.length
    ? await Promise.all([
        pb.collection("acute_outcomes").getFullList({ filter: epFilter }),
        pb.collection("rehab_stays").getFullList({ filter: epFilter }),
        pb.collection("follow_ups").getFullList({ filter: epFilter }),
      ])
    : [[], [], []];
  const outcomeByEp = new Map(outcomes.map((o: any) => [o.episode, o]));

  // 1. stroke case mix
  const caseMix: Record<string, number> = {};
  for (const e of episodes) {
    const t = e.final_stroke_type || "unrecorded";
    caseMix[t] = (caseMix[t] ?? 0) + 1;
  }

  // 2. arrival-to-imaging (eligible acute presentations, usable timestamps)
  const acute = episodes.filter((e: any) => e.episode_type === "acute");
  const usable = acute.filter(
    (e: any) =>
      e.arrival_datetime &&
      e.imaging_status === "performed" &&
      e.imaging_datetime &&
      PRECISE.includes(e.arrival_datetime_precision) &&
      PRECISE.includes(e.imaging_datetime_precision),
  );
  const minutes = usable
    .map((e: any) => (new Date(e.imaging_datetime.replace(" ", "T")).getTime() - new Date(e.arrival_datetime.replace(" ", "T")).getTime()) / 60000)
    .filter((m) => m >= 0);
  const median = minutes.length
    ? minutes.sort((a, b) => a - b)[Math.floor(minutes.length / 2)]
    : null;

  // 3. acute discharge outcomes
  const withOutcome = episodes.filter((e: any) => outcomeByEp.has(e.id));
  const count = (fn: (o: any) => boolean) =>
    withOutcome.filter((e: any) => fn(outcomeByEp.get(e.id))).length;

  // 4. rehab functional change (paired scores, same stay, same instrument+version)
  const discharged = stays.filter((s: any) => s.rehab_discharge_date);
  const paired = discharged.filter(
    (s: any) => String(s.adl_admission_score ?? "") !== "" && String(s.adl_discharge_score ?? "") !== "" && s.adl_instrument && s.adl_instrument_version,
  );
  const meanChange = paired.length
    ? paired.reduce((a: number, s: any) => a + (Number(s.adl_discharge_score) - Number(s.adl_admission_score)), 0) / paired.length
    : null;

  // 5. follow-up completion per milestone (due = due_date <= today)
  const fupByMilestone = [30, 90, 180].map((m) => {
    const rows = followUps.filter((f: any) => f.milestone === m && f.due_date && f.due_date.slice(0, 10) <= today);
    const by = (o: string) => rows.filter((f: any) => f.contact_outcome === o).length;
    const outstanding = rows.filter((f: any) => !f.contact_outcome).length;
    return { m, due: rows.length, completed: by("completed"), unreachable: by("unreachable"), declined: by("declined"), na: by("NA"), outstanding };
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Summary</h1>
      <p className="text-sm text-gray-500">Approved episodes only. Cohort, denominator and unresolved counts shown.</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card title={`Stroke case mix — ${episodes.length} approved episodes`}>
          {Object.entries(caseMix).sort().map(([t, n]) => <Row key={t} label={t} value={n} />)}
          {episodes.length === 0 && <p className="text-sm text-gray-400">No approved episodes.</p>}
        </Card>

        <Card title="Arrival-to-imaging time">
          <Row label="Acute presentations (denominator)" value={acute.length} />
          <Row label="Usable timestamps" value={usable.length} />
          <Row label="Excluded: missing / insufficiently precise" value={acute.length - usable.length} />
          <Row label="Median arrival→imaging" value={median === null ? "—" : `${Math.round(median)} min`} />
        </Card>

        <Card title="Acute discharge outcomes">
          <Row label="Episodes with acute outcome" value={withOutcome.length} />
          {["home", "inpatient_rehab", "transfer_other_facility", "died_in_hospital", "left_ama", "UNK"].map((d) => (
            <Row key={d} label={`disposition: ${d}`} value={count((o) => o.discharge_disposition === d)} />
          ))}
          <Row label="vital status unknown" value={count((o) => !o.vital_status_discharge || o.vital_status_discharge === "UNK")} />
        </Card>

        <Card title="Rehabilitation functional change">
          <Row label="Discharged rehab stays (denominator)" value={discharged.length} />
          <Row label="Usable paired ADL scores" value={paired.length} />
          <Row label="Mean change (discharge − admission)" value={meanChange === null ? "—" : meanChange.toFixed(1)} />
        </Card>
      </div>

      <Card title="Follow-up completion (milestones due)">
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-sm">
          <div className="font-medium text-gray-500 text-xs">Milestone</div>
          <div className="font-medium text-gray-500 text-xs">Due</div>
          <div className="font-medium text-gray-500 text-xs">Completed</div>
          <div className="font-medium text-gray-500 text-xs">Unreachable</div>
          <div className="font-medium text-gray-500 text-xs">Declined</div>
          <div className="font-medium text-gray-500 text-xs">Outstanding / N/A</div>
          {fupByMilestone.map((r) => (
            <Fragment key={r.m}>
              <div>{r.m}d</div>
              <div className="font-mono">{r.due}</div>
              <div className="font-mono">{r.completed}</div>
              <div className="font-mono">{r.unreachable}</div>
              <div className="font-mono">{r.declined}</div>
              <div className="font-mono">{r.outstanding} / {r.na}</div>
            </Fragment>
          ))}
        </div>
      </Card>
    </div>
  );
}
