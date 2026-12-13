import Link from "next/link";
import { serverClient } from "@/lib/pb";

const STATUS_BADGE: Record<string, string> = {
  draft: "bg-gray-200",
  submitted: "bg-blue-100 text-blue-800",
  returned: "bg-amber-100 text-amber-800",
  approved: "bg-green-100 text-green-800",
};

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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Case register</h1>
        <Link href="/episodes/new" className="bg-blue-600 text-white rounded px-3 py-1.5 text-sm">
          New case
        </Link>
      </div>

      <form className="flex flex-wrap gap-2 text-sm" method="get">
        <input name="q" defaultValue={sp.q} placeholder="Code or episode ID" className="border rounded px-2 py-1.5" />
        <select name="status" defaultValue={sp.status ?? ""} className="border rounded px-2 py-1.5">
          <option value="">All statuses</option>
          {["draft", "submitted", "returned", "approved"].map((s) => <option key={s}>{s}</option>)}
        </select>
        <select name="type" defaultValue={sp.type ?? ""} className="border rounded px-2 py-1.5">
          <option value="">All stroke types</option>
          {["ischaemic", "intracerebral_haemorrhage", "subarachnoid_haemorrhage", "undetermined"].map((t) => <option key={t}>{t}</option>)}
        </select>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" name="due" value="1" defaultChecked={sp.due === "1"} />
          Follow-up due
        </label>
        <button className="border rounded px-3 py-1.5">Filter</button>
      </form>

      {/* desktop table */}
      <div className="hidden md:block border rounded-lg bg-white overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-3 py-2">Episode</th>
              <th className="px-3 py-2">Participant</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Stroke type</th>
              <th className="px-3 py-2">Arrival</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {episodes.map((e) => (
              <tr key={e.id} className="border-t hover:bg-gray-50">
                <td className="px-3 py-2 font-mono">
                  <Link className="text-blue-600" href={`/episodes/${e.id}`}>{e.episode_id}</Link>
                </td>
                <td className="px-3 py-2 font-mono">{e.expand?.participant?.participant_code}</td>
                <td className="px-3 py-2">{e.episode_type}</td>
                <td className="px-3 py-2">{e.final_stroke_type || "—"}</td>
                <td className="px-3 py-2">{e.arrival_datetime?.slice(0, 10) || "—"}</td>
                <td className="px-3 py-2">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_BADGE[e.status]}`}>{e.status}</span>
                </td>
              </tr>
            ))}
            {episodes.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-400">No cases match.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* phone cards */}
      <div className="md:hidden space-y-2">
        {episodes.map((e) => (
          <Link key={e.id} href={`/episodes/${e.id}`} className="block border rounded-lg bg-white p-3">
            <div className="flex justify-between">
              <span className="font-mono font-medium">{e.episode_id}</span>
              <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_BADGE[e.status]}`}>{e.status}</span>
            </div>
            <div className="text-sm text-gray-500 mt-1">
              {e.expand?.participant?.participant_code} · {e.final_stroke_type || "stroke type —"} · {e.arrival_datetime?.slice(0, 10) || "no arrival"}
            </div>
          </Link>
        ))}
        {episodes.length === 0 && <div className="text-center text-gray-400 py-6">No cases match.</div>}
      </div>
    </div>
  );
}
