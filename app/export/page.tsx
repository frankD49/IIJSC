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
    <div className="space-y-4 max-w-2xl">
      <h1 className="text-xl font-semibold">Coded export</h1>
      {!allowed ? (
        <p className="text-sm text-gray-500">You do not have export permission.</p>
      ) : (
        <>
          <p className="text-sm text-gray-600">
            Downloads a zip containing <code>episodes.csv</code>, <code>rehab_stays.csv</code>,{" "}
            <code>follow_ups.csv</code>, <code>data-dictionary.csv</code> and <code>manifest.json</code>.
            Approved cases only; no identifiers are stored in this system.
          </p>
          <ExportButton />
          <section>
            <h2 className="font-semibold text-sm mb-2">Export history</h2>
            {events.length === 0 && <p className="text-sm text-gray-500">No exports yet.</p>}
            <ul className="text-sm space-y-1">
              {events.map((ev) => (
                <li key={ev.id} className="flex gap-2 flex-wrap">
                  <span className="text-gray-400">{ev.created.slice(0, 16).replace("T", " ")}</span>
                  <span>{ev.expand?.exported_by?.email ?? ev.exported_by}</span>
                  <span className="font-mono text-xs">{ev.dataset_version}</span>
                  <span className="text-gray-500">{JSON.stringify(ev.row_counts)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
