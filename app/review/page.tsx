import Link from "next/link";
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
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Review queue</h1>
      {rows.length === 0 && <p className="text-sm text-gray-500">No cases awaiting review.</p>}
      <div className="space-y-3">
        {rows.map(({ e, issues }) => (
          <div key={e.id} className="border rounded-lg bg-white p-4">
            <div className="flex justify-between items-start">
              <div>
                <Link href={`/episodes/${e.id}`} className="font-mono text-blue-600 font-medium">{e.episode_id}</Link>
                <span className="text-sm text-gray-500 ml-2">{e.expand?.participant?.participant_code}</span>
              </div>
              <span className="text-xs text-gray-400">submitted {e.submitted_at?.slice(0, 16).replace("T", " ")}</span>
            </div>
            {issues.length === 0 ? (
              <p className="text-sm text-green-700 mt-2">No issues detected.</p>
            ) : (
              <ul className="text-sm text-amber-700 mt-2 list-disc pl-5 space-y-0.5">
                {issues.map((i, k) => <li key={k}>{i.message}</li>)}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
