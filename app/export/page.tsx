import { serverClient, canExport } from "@/lib/pb";
import ExportButton from "@/components/ExportButton";

export default async function ExportPage() {
  const pb = await serverClient();
  const allowed = canExport(pb);

  let events: any[] = [];
  if (allowed) {
    events = await pb.collection("export_events").getFullList({ sort: "-created", expand: "exported_by" });
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="page-title">Coded export</h1>
        <p className="page-sub">De-identified dataset for analysis.</p>
      </div>
      {!allowed ? (
        <div className="card p-5 text-sm text-ink-700/70">You do not have export permission.</div>
      ) : (
        <>
          <div className="card space-y-3 p-5">
            <p className="text-sm text-ink-700/80">
              Downloads a zip containing <code className="rounded bg-cream-100 px-1.5 py-0.5 font-mono text-xs">episodes.csv</code>,{" "}
              <code className="rounded bg-cream-100 px-1.5 py-0.5 font-mono text-xs">rehab_stays.csv</code>,{" "}
              <code className="rounded bg-cream-100 px-1.5 py-0.5 font-mono text-xs">follow_ups.csv</code>,{" "}
              <code className="rounded bg-cream-100 px-1.5 py-0.5 font-mono text-xs">data-dictionary.csv</code> and{" "}
              <code className="rounded bg-cream-100 px-1.5 py-0.5 font-mono text-xs">manifest.json</code>.
              Approved cases only; no identifiers are stored in this system.
            </p>
            <ExportButton />
          </div>
          <div className="card p-5">
            <h2 className="section-title mb-3">Export history</h2>
            {events.length === 0 && <p className="text-sm text-ink-700/60">No exports yet.</p>}
            <ul className="space-y-0">
              {events.map((ev) => (
                <li key={ev.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-cream-100 py-2.5 text-sm last:border-0">
                  <span className="font-mono text-xs text-ink-700/60">{ev.created.slice(0, 16).replace("T", " ")}</span>
                  <span className="text-ink-800">{ev.expand?.exported_by?.email ?? ev.exported_by}</span>
                  <span className="font-mono text-xs text-pine-700">{ev.dataset_version}</span>
                  <span className="font-mono text-xs text-ink-700/60">{JSON.stringify(ev.row_counts)}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
