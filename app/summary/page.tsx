import { Fragment } from "react";
import { serverClient } from "@/lib/pb";
import { computeMeasures } from "@/lib/measures";

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="section-title mb-3">{title}</h2>
      {children}
    </section>
  );
}

const Row = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="flex items-baseline justify-between border-b border-cream-100 py-1.5 text-sm last:border-0">
    <span className="text-ink-700/80">{label}</span>
    <span className="font-mono font-medium text-ink-900">{value}</span>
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
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Registry summary</h1>
        <p className="page-sub">Approved episodes only — cohort, denominator and unresolved counts shown.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card title={`Stroke case mix — ${m.approvedCount} approved episodes`}>
          {Object.entries(m.caseMix).sort().map(([t, n]) => <Row key={t} label={t.replace(/_/g, " ")} value={n} />)}
          {m.approvedCount === 0 && <p className="text-sm text-ink-700/50">No approved episodes.</p>}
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
            <Row key={d} label={`disposition: ${d.replace(/_/g, " ")}`} value={discharge.dispositions[d] ?? 0} />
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
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-6">
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-700/60">Milestone</div>
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-700/60">Due</div>
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-700/60">Completed</div>
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-700/60">Unreachable</div>
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-700/60">Declined</div>
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-700/60">Outstanding / N/A</div>
          {m.followUps.map((r) => (
            <Fragment key={r.m}>
              <div className="font-medium">{r.m}d</div>
              <div className="font-mono">{r.due}</div>
              <div className="font-mono text-emerald-700">{r.completed}</div>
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
