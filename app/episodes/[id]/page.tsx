import { notFound } from "next/navigation";
import { serverClient } from "@/lib/pb";
import { fields } from "@/lib/dictionary";
import EpisodeForm from "@/components/EpisodeForm";
import ReviewActions from "@/components/ReviewActions";

export default async function EpisodePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pb = await serverClient();

  const episode = await pb.collection("stroke_episodes").getOne(id, { expand: "participant" }).catch(() => null);
  if (!episode) notFound();

  const [outcome, stays, followUps, events] = await Promise.all([
    pb.collection("acute_outcomes").getFirstListItem(`episode = "${id}"`).catch(() => null),
    pb.collection("rehab_stays").getFullList({ filter: `episode = "${id}"`, sort: "created" }),
    pb.collection("follow_ups").getFullList({ filter: `episode = "${id}"`, sort: "milestone" }),
    pb.collection("review_events").getFullList({ filter: `episode = "${id}"`, sort: "-created", expand: "actor" }),
  ]);

  const role = pb.authStore.record?.role ?? "";
  const editable = (role === "data_entry" || role === "admin") && ["draft", "returned"].includes(episode.status);
  const reviewer = role === "reviewer" || role === "admin";

  return (
    <div className="space-y-4">
      <EpisodeForm
        dict={fields()}
        episode={episode}
        participantCode={episode.expand?.participant?.participant_code ?? "?"}
        outcome={outcome}
        stays={stays}
        followUps={followUps}
        readOnly={!editable}
        role={role}
      />
      {reviewer && ["submitted", "approved"].includes(episode.status) && (
        <ReviewActions episodeId={episode.id} status={episode.status} />
      )}
      {events.length > 0 && (
        <section className="card p-5">
          <h2 className="section-title mb-4">Review history</h2>
          <ul className="space-y-0">
            {events.map((ev: any) => (
              <li key={ev.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-cream-100 py-2.5 text-sm last:border-0">
                <span className="font-mono text-xs text-ink-700/60">{ev.created.slice(0, 16).replace("T", " ")}</span>
                <span className="font-semibold capitalize text-ink-800">{ev.event}</span>
                <span className="text-ink-700/70">{ev.expand?.actor?.email ?? ""}</span>
                {ev.reason && <span className="w-full text-ink-700/80 sm:w-auto sm:flex-1">— {ev.reason}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
