"use server";

import { redirect } from "next/navigation";
import { serverClient } from "@/lib/pb";
import { validateSubmission } from "@/lib/validation";
import { formFields } from "@/lib/dictionary";

type Row = Record<string, any>;

// "event" and "risk" forms both persist on the stroke_episodes record.
const EVENT_KEYS = ["event", "risk"].flatMap((form) =>
  formFields(form).flatMap((f) => [f.key, `${f.key}_missing`]),
);
const ACUTE_KEYS = [
  ...formFields("acute").map((f) => f.key),
  ...formFields("acute").map((f) => `${f.key}_missing`),
];
const REHAB_KEYS = [
  ...formFields("rehab").map((f) => f.key),
  ...formFields("rehab").map((f) => `${f.key}_missing`),
];
const FUP_KEYS = [
  ...formFields("follow_up").map((f) => f.key),
  ...formFields("follow_up").map((f) => `${f.key}_missing`),
  "id",
];

const pick = (obj: Row, keys: string[]) => {
  const out: Row = {};
  for (const k of keys) if (k in obj) out[k] = obj[k] === "" ? null : obj[k];
  // A missing-data reason and a value are mutually exclusive: an explicit
  // missing code clears any stale value left in form state.
  for (const k of keys) {
    if (k.endsWith("_missing") && out[k]) {
      const base = k.slice(0, -"_missing".length);
      if (base in out) out[base] = null;
    }
  }
  return out;
};

/** Look up a participant by code. Returns the participant or null. */
export async function lookupParticipant(code: string) {
  const pb = await serverClient();
  try {
    return await pb.collection("participants").getFirstListItem(`participant_code = "${code.trim()}"`);
  } catch {
    return null;
  }
}

export async function createParticipant() {
  const pb = await serverClient();
  const rec = await pb.collection("participants").create({});
  return { id: rec.id, participant_code: rec.participant_code };
}

export async function listParticipantEpisodes(participantId: string) {
  const pb = await serverClient();
  const rows = await pb
    .collection("stroke_episodes")
    .getFullList({ filter: `participant = "${participantId}"`, sort: "-created" });
  return rows.map((e) => ({
    id: e.id as string,
    episode_id: e.episode_id as string,
    status: e.status as string,
    final_stroke_type: e.final_stroke_type as string | undefined,
    arrival_datetime: e.arrival_datetime as string | undefined,
  }));
}

/**
 * Create a draft episode for a participant. Idempotent: a duplicate
 * client_request_id returns the existing episode instead of creating a second.
 */
export async function createEpisode(participantId: string, clientRequestId: string) {
  const pb = await serverClient();
  try {
    const rec = await pb.collection("stroke_episodes").create({
      participant: participantId,
      client_request_id: clientRequestId,
      status: "draft",
    });
    return { id: rec.id };
  } catch {
    const existing = await pb
      .collection("stroke_episodes")
      .getFirstListItem(`client_request_id = "${clientRequestId}"`);
    return { id: existing.id, existing: true };
  }
}

export interface EpisodePayload {
  episode: Row;
  outcome: Row;
  stays: Row[];
  followUps: Row[];
}

const DAY = 86400000;
const dateOnly = (v: any) => (v ? String(v).slice(0, 10) : null);

/** Other episodes of the same participant with arrival within ±28 days. */
async function findDuplicateCandidates(pb: any, episodeId: string, participantId: string, arrival: string | null) {
  if (!arrival) return [];
  const d = new Date(`${arrival}T00:00:00Z`).getTime();
  const lo = new Date(d - 28 * DAY).toISOString().slice(0, 10);
  const hi = new Date(d + 28 * DAY).toISOString().slice(0, 10);
  const rows = await pb.collection("stroke_episodes").getFullList({
    filter: `participant = "${participantId}" && id != "${episodeId}" && arrival_datetime >= "${lo} 00:00:00" && arrival_datetime <= "${hi} 23:59:59"`,
  });
  return rows.map((r: Row) => r.episode_id);
}

export async function saveEpisode(episodeId: string, payload: EpisodePayload) {
  const pb = await serverClient();
  const episode = await pb.collection("stroke_episodes").getOne(episodeId);

  const epData = pick(payload.episode, EVENT_KEYS);
  delete epData.episode_id;
  await pb.collection("stroke_episodes").update(episodeId, epData);

  const outData = pick(payload.outcome, ACUTE_KEYS);
  const hasOutcomeData = Object.values(outData).some((v) => v !== null && v !== undefined && v !== "");
  const existing = await pb
    .collection("acute_outcomes")
    .getFirstListItem(`episode = "${episodeId}"`)
    .catch(() => null);
  if (existing) {
    if (hasOutcomeData) await pb.collection("acute_outcomes").update(existing.id, outData);
    else await pb.collection("acute_outcomes").delete(existing.id);
  } else if (hasOutcomeData) {
    await pb.collection("acute_outcomes").create({ episode: episodeId, ...outData });
  }

  const keptStayIds: string[] = [];
  for (const stay of payload.stays) {
    const data = pick(stay, REHAB_KEYS);
    if (stay.id && !String(stay.id).startsWith("new_")) {
      await pb.collection("rehab_stays").update(stay.id, data);
      keptStayIds.push(stay.id);
    } else {
      const rec = await pb.collection("rehab_stays").create({ episode: episodeId, ...data });
      keptStayIds.push(rec.id);
    }
  }
  const existingStays = await pb
    .collection("rehab_stays")
    .getFullList({ filter: `episode = "${episodeId}"` });
  for (const s of existingStays) {
    if (!keptStayIds.includes(s.id)) await pb.collection("rehab_stays").delete(s.id);
  }

  for (const fup of payload.followUps) {
    if (!fup.id) continue;
    const data = pick(fup, FUP_KEYS);
    delete data.id;
    delete data.milestone;
    delete data.due_date;
    delete data.window_start;
    delete data.window_end;
    delete data.anchor_used;
    await pb.collection("follow_ups").update(fup.id, data);
  }

  const duplicates = await findDuplicateCandidates(
    pb, episodeId, episode.participant, dateOnly(payload.episode.arrival_datetime),
  );
  return { ok: true, duplicateWarnings: duplicates };
}

export async function submitEpisode(episodeId: string) {
  const pb = await serverClient();
  const [episode, stays, followUps] = await Promise.all([
    pb.collection("stroke_episodes").getOne(episodeId),
    pb.collection("rehab_stays").getFullList({ filter: `episode = "${episodeId}"` }),
    pb.collection("follow_ups").getFullList({ filter: `episode = "${episodeId}"` }),
  ]);
  const outcome = await pb
    .collection("acute_outcomes")
    .getFirstListItem(`episode = "${episodeId}"`)
    .catch(() => null);

  const { errors, warnings } = validateSubmission(episode, outcome, stays, followUps);
  if (errors.length) return { ok: false, errors, warnings };

  await pb.send("/api/registry/submit", { method: "POST", body: { episode: episodeId } });
  return { ok: true, errors: [], warnings };
}

export async function reviewAction(episodeId: string, action: "return" | "approve" | "reopen", reason?: string) {
  const pb = await serverClient();
  await pb.send("/api/registry/review", {
    method: "POST",
    body: { episode: episodeId, action, reason },
  });
  return { ok: true };
}

// --- admin ------------------------------------------------------------------
export async function adminSetRole(userId: string, role: string, canExport: boolean) {
  const pb = await serverClient();
  if (pb.authStore.record?.role !== "admin") throw new Error("admin only");
  await pb.collection("users").update(userId, { role, can_export: canExport });
  return { ok: true };
}

export async function adminCreateUser(email: string, password: string, role: string, canExport: boolean) {
  const pb = await serverClient();
  if (pb.authStore.record?.role !== "admin") throw new Error("admin only");
  await pb.collection("users").create({
    email, password, passwordConfirm: password, role, can_export: canExport, emailVisibility: true,
  });
  return { ok: true };
}

export async function goToEpisode(episodeId: string) {
  redirect(`/episodes/${episodeId}`);
}
