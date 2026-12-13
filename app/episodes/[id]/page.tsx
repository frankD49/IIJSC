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
        <section className="border rounded-lg p-4">
          <h2 className="font-semibold mb-2 text-sm">Review history</h2>
          <ul className="text-sm space-y-1">
            {events.map((ev: any) => (
              <li key={ev.id} className="flex gap-2 flex-wrap">
                <span className="text-gray-400">{ev.created.slice(0, 16).replace("T", " ")}</span>
                <span className="font-medium">{ev.event}</span>
                <span className="text-gray-500">{ev.expand?.actor?.email ?? ""}</span>
                {ev.reason && <span className="text-gray-600">— {ev.reason}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
