// Follow-up scheduling: three milestones computed from a recorded anchor.
// Windows are pilot defaults (30d ±7, 90d −14/+30, 180d ±30).
export const MILESTONES = [
  { milestone: 30, minus: 7, plus: 7 },
  { milestone: 90, minus: 14, plus: 30 },
  { milestone: 180, minus: 30, plus: 30 },
] as const;

export type Anchor = { date: string; used: "last_known_well" | "arrival" } | null;

const DAY = 24 * 60 * 60 * 1000;
const toDateOnly = (iso: string | null | undefined, precision?: string | null) => {
  if (!iso || !precision || precision === "unknown") return null;
  return iso.slice(0, 10);
};
const addDays = (date: string, days: number) =>
  new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY).toISOString().slice(0, 10);

export function computeAnchor(episode: {
  last_known_well: string | null;
  last_known_well_precision: string | null;
  arrival_datetime: string | null;
  arrival_datetime_precision: string | null;
}): Anchor {
  const onset = toDateOnly(episode.last_known_well, episode.last_known_well_precision);
  if (onset) return { date: onset, used: "last_known_well" };
  const arrival = toDateOnly(episode.arrival_datetime, episode.arrival_datetime_precision);
  if (arrival) return { date: arrival, used: "arrival" };
  return null;
}

export function milestoneDates(anchor: Anchor) {
  if (!anchor) return null;
  return MILESTONES.map((m) => ({
    milestone: m.milestone,
    anchor_used: anchor.used,
    due_date: addDays(anchor.date, m.milestone),
    window_start: addDays(anchor.date, m.milestone - m.minus),
    window_end: addDays(anchor.date, m.milestone + m.plus),
  }));
}

/**
 * Ensure the three follow_up rows exist and their dates match the current
 * anchor. Called after every episode save. Outstanding rows are re-anchored if
 * the anchor changed while the record was still being collected.
 */
export async function ensureFollowUps(
  supabase: any,
  episode: Parameters<typeof computeAnchor>[0] & { id: string },
) {
  const dates = milestoneDates(computeAnchor(episode));
  const { data: existing } = await supabase
    .from("follow_ups")
    .select("id, milestone, anchor_used, contact_outcome")
    .eq("episode_id", episode.id);

  for (const m of MILESTONES) {
    const row = (existing ?? []).find((r: any) => r.milestone === m.milestone);
    const d = dates?.find((x) => x.milestone === m.milestone);
    if (!row) {
      if (d) await supabase.from("follow_ups").insert({ episode_id: episode.id, ...d });
    } else if (d && !row.contact_outcome && row.anchor_used !== d.anchor_used) {
      // Only re-anchor milestones that have not been attempted yet.
      await supabase.from("follow_ups").update(d).eq("id", row.id);
    } else if (d && !row.contact_outcome) {
      await supabase
        .from("follow_ups")
        .update({ due_date: d.due_date, window_start: d.window_start, window_end: d.window_end })
        .eq("id", row.id);
    }
  }
}
