import Link from "next/link";
import { AlertTriangle, CheckCircle2, ClipboardCheck } from "lucide-react";
import { serverClient } from "@/lib/pb";
import { validateSubmission } from "@/lib/validation";

export default async function ReviewPage() {
  const pb = await serverClient();
  const submitted = await pb.collection("stroke_episodes").getFullList({
    filter: 'status = "submitted"',
    expand: "participant",
    sort: "submitted_at",
  });

  const rows = await Promise.all(
    submitted.map(async (e) => {
      const [outcome, stays, followUps] = await Promise.all([
        pb.collection("acute_outcomes").getFirstListItem(`episode = "${e.id}"`).catch(() => null),
        pb.collection("rehab_stays").getFullList({ filter: `episode = "${e.id}"` }),
        pb.collection("follow_ups").getFullList({ filter: `episode = "${e.id}"` }),
      ]);
      const { errors, warnings } = validateSubmission(e, outcome, stays, followUps);
      return { e, issues: [...errors, ...warnings] };
    }),
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Review queue</h1>
        <p className="page-sub">{rows.length} case{rows.length === 1 ? "" : "s"} awaiting review</p>
      </div>
      {rows.length === 0 && (
        <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
          <ClipboardCheck size={28} className="text-pine-600" />
          <p className="text-sm text-ink-700/70">No cases awaiting review.</p>
        </div>
      )}
      <div className="space-y-3">
        {rows.map(({ e, issues }) => (
          <Link href={`/episodes/${e.id}`} key={e.id} className="card block p-5 transition hover:border-pine-600/40 hover:shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-3">
                <span className="font-mono font-semibold text-pine-700">{e.episode_id}</span>
                <span className="font-mono text-sm text-ink-700/70">{e.expand?.participant?.participant_code}</span>
              </div>
              <span className="text-xs text-ink-700/60">submitted {e.submitted_at?.slice(0, 16).replace("T", " ")}</span>
            </div>
            {issues.length === 0 ? (
              <p className="mt-2.5 flex items-center gap-1.5 text-sm text-emerald-700">
                <CheckCircle2 size={15} /> No issues detected.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-1 text-sm text-amber-700">
                {issues.map((i, k) => (
                  <li key={k} className="flex items-start gap-1.5">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {i.message}
                  </li>
                ))}
              </ul>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
