import { Fragment } from "react";
import { serverClient } from "@/lib/pb";
import { computeMeasures } from "@/lib/measures";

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

  const m = computeMeasures({ episodes, outcomes, stays, followUps, today });
  const { imaging, discharge, rehab } = m;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Summary</h1>
      <p className="text-sm text-gray-500">Approved episodes only. Cohort, denominator and unresolved counts shown.</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card title={`Stroke case mix — ${m.approvedCount} approved episodes`}>
          {Object.entries(m.caseMix).sort().map(([t, n]) => <Row key={t} label={t} value={n} />)}
          {m.approvedCount === 0 && <p className="text-sm text-gray-400">No approved episodes.</p>}
        </Card>

        <Card title="Arrival-to-imaging time">
          <Row label="Acute presentations (denominator)" value={imaging.acute} />
          <Row label="Usable timestamps" value={imaging.usable} />
          <Row label="Excluded: missing / insufficiently precise" value={imaging.excluded} />
          <Row label="Median arrival→imaging" value={imaging.medianMinutes === null ? "—" : `${Math.round(imaging.medianMinutes)} min`} />
        </Card>

        <Card title="Acute discharge outcomes">
          <Row label="Episodes with acute outcome" value={discharge.withOutcome} />
          {["home", "inpatient_rehab", "transfer_other_facility", "died_in_hospital", "left_ama", "UNK"].map((d) => (
            <Row key={d} label={`disposition: ${d}`} value={discharge.dispositions[d] ?? 0} />
          ))}
          <Row label="vital status unknown" value={discharge.vitalUnknown} />
        </Card>

        <Card title="Rehabilitation functional change">
          <Row label="Discharged rehab stays (denominator)" value={rehab.discharged} />
          <Row label="Usable paired ADL scores" value={rehab.paired} />
          <Row label="Mean change (discharge − admission)" value={rehab.meanChange === null ? "—" : rehab.meanChange.toFixed(1)} />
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
          {m.followUps.map((r) => (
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
