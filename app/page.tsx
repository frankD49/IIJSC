import Link from "next/link";
import { FilePlus2, Search } from "lucide-react";
import { serverClient } from "@/lib/pb";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const sp = await searchParams;
  const pb = await serverClient();

  const filters: string[] = [];
  if (sp.q) {
    const q = sp.q.replace(/"/g, '\\"');
    filters.push(`(episode_id ~ "${q}" || participant.participant_code ~ "${q}")`);
  }
  if (sp.status) filters.push(`status = "${sp.status}"`);
  if (sp.type) filters.push(`final_stroke_type = "${sp.type}"`);

  let episodes = await pb.collection("stroke_episodes").getFullList({
    filter: filters.join(" && ") || undefined,
    expand: "participant",
    sort: "-created",
  });

  // follow-up status filter needs a join; post-filter in JS at pilot scale
  if (sp.due === "1" && episodes.length) {
    const today = new Date().toISOString().slice(0, 10);
    const epFilter = episodes.map((e) => `episode = "${e.id}"`).join(" || ");
    const dueFups = await pb.collection("follow_ups").getFullList({
      filter: `(${epFilter}) && due_date <= "${today} 23:59:59" && contact_outcome = ""`,
    });
    const dueSet = new Set(dueFups.map((f: any) => f.episode));
    episodes = episodes.filter((e) => dueSet.has(e.id));
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Case register</h1>
          <p className="page-sub">{episodes.length} stroke episode{episodes.length === 1 ? "" : "s"} on record</p>
        </div>
        <Link href="/episodes/new" className="btn-primary">
          <FilePlus2 size={16} />
          New case
        </Link>
      </div>

      <form className="card flex flex-wrap items-center gap-2.5 px-4 py-3" method="get">
        <div className="relative min-w-48 flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-700/40" />
          <input name="q" defaultValue={sp.q} placeholder="Episode or participant code" className="input pl-8" />
        </div>
        <select name="status" defaultValue={sp.status ?? ""} className="input w-auto">
          <option value="">All statuses</option>
          {["draft", "submitted", "returned", "approved"].map((s) => <option key={s}>{s}</option>)}
        </select>
        <select name="type" defaultValue={sp.type ?? ""} className="input w-auto">
          <option value="">All stroke types</option>
          {["ischaemic", "intracerebral_haemorrhage", "subarachnoid_haemorrhage", "undetermined"].map((t) => <option key={t}>{t}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-ink-800">
          <input type="checkbox" name="due" value="1" defaultChecked={sp.due === "1"} className="accent-pine-700" />
          Follow-up due
        </label>
        <button className="btn-secondary">Filter</button>
      </form>

      {/* desktop table */}
      <div className="card hidden overflow-hidden md:block">
        <table className="w-full text-sm">
          <thead className="table-head">
            <tr>
              <th className="px-4 py-3">Episode</th>
              <th className="px-4 py-3">Participant</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Stroke type</th>
              <th className="px-4 py-3">Arrival</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {episodes.map((e) => (
              <tr key={e.id} className="table-row">
                <td className="px-4 py-3 font-mono">
                  <Link className="font-medium text-pine-700 hover:text-clay-600 hover:underline" href={`/episodes/${e.id}`}>{e.episode_id}</Link>
                </td>
                <td className="px-4 py-3 font-mono">{e.expand?.participant?.participant_code}</td>
                <td className="px-4 py-3 capitalize">{e.episode_type?.replace("_", " ")}</td>
                <td className="px-4 py-3">{e.final_stroke_type?.replace(/_/g, " ") || "—"}</td>
                <td className="px-4 py-3">{e.arrival_datetime?.slice(0, 10) || "—"}</td>
                <td className="px-4 py-3">
                  <span className={`badge-${e.status}`}>{e.status}</span>
                </td>
              </tr>
            ))}
            {episodes.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-ink-700/50">No cases match.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* phone cards */}
      <div className="space-y-2.5 md:hidden">
        {episodes.map((e) => (
          <Link key={e.id} href={`/episodes/${e.id}`} className="card block p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono font-semibold text-pine-700">{e.episode_id}</span>
              <span className={`badge-${e.status}`}>{e.status}</span>
            </div>
            <div className="mt-1.5 text-sm text-ink-700/80">
              {e.expand?.participant?.participant_code} · {e.final_stroke_type?.replace(/_/g, " ") || "stroke type —"} · {e.arrival_datetime?.slice(0, 10) || "no arrival"}
            </div>
          </Link>
        ))}
        {episodes.length === 0 && <div className="py-10 text-center text-ink-700/50">No cases match.</div>}
      </div>
    </div>
  );
}
