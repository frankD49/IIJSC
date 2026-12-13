import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { toCsv } from "./csv.ts";
import { exportFields, missingKey, DICTIONARY_VERSION, DICTIONARY_EFFECTIVE_DATE } from "./dictionary.ts";

export interface ExportFilters {
  status: string; // default "approved"
  from?: string;  // arrival date >=
  to?: string;    // arrival date <=
}

export interface ExportFile {
  name: string;
  content: string;
}

export interface BuiltExport {
  files: ExportFile[];
  manifest: Record<string, unknown>;
}

type Row = Record<string, any>;

function cell(f: { key: string; type: string }, row: Row): string {
  // An explicit missing-data code wins: PocketBase coerces unset numbers to 0,
  // so the _missing column is the only reliable "no value" signal.
  const mk = row[missingKey(f.key)];
  if (mk) return String(mk);
  const v = row[f.key];
  if (Array.isArray(v)) return v.join("|");
  if (v !== null && v !== undefined && v !== "") {
    if (f.type === "datetime") return String(v).slice(0, 16).replace("T", " ");
    if (f.type === "date") return String(v).slice(0, 10);
    return String(v);
  }
  return "";
}

function tableToCsv(
  joinKeys: [string, (r: Row) => string][],
  fields: { key: string; type: string }[],
  rows: Row[],
): string {
  const header = [...joinKeys.map(([k]) => k), ...fields.map((f) => f.key)];
  const body = rows.map((row) => [
    ...joinKeys.map(([, get]) => get(row)),
    ...fields.map((f) => cell(f, row)),
  ]);
  return toCsv([header, ...body] as any);
}

export async function buildExport(
  pb: any,
  exportedBy: string | null,
  filters: ExportFilters = { status: "approved" },
): Promise<BuiltExport> {
  const parts = [`status = "${filters.status}"`];
  if (filters.from) parts.push(`arrival_datetime >= "${filters.from} 00:00:00"`);
  if (filters.to) parts.push(`arrival_datetime <= "${filters.to} 23:59:59"`);
  const episodes: Row[] = await pb
    .collection("stroke_episodes")
    .getFullList({ filter: parts.join(" && "), expand: "participant", sort: "episode_id" });

  const episodeIds = episodes.map((e) => e.id);
  const epFilter = episodeIds.map((id) => `episode = "${id}"`).join(" || ") || 'id = ""';
  const outcomes: Row[] = episodeIds.length
    ? await pb.collection("acute_outcomes").getFullList({ filter: epFilter })
    : [];
  const stays: Row[] = episodeIds.length
    ? await pb.collection("rehab_stays").getFullList({ filter: epFilter, sort: "created" })
    : [];
  const followUps: Row[] = episodeIds.length
    ? await pb.collection("follow_ups").getFullList({ filter: epFilter, sort: "milestone" })
    : [];

  const outcomeByEp = new Map(outcomes.map((o) => [o.episode, o]));
  const merged = (e: Row): Row => ({
    participant_code: e.expand?.participant?.participant_code,
    ...e,
    ...(outcomeByEp.get(e.id) ?? {}),
  });
  const byEpisode = new Map(episodes.map((e) => [e.id, merged(e)]));

  const episodesCsv = tableToCsv([], exportFields("episodes"), episodes.map(merged));
  const joinKeys: [string, (r: Row) => string][] = [
    ["participant_code", (r) => byEpisode.get(r.episode)?.participant_code ?? ""],
    ["episode_id", (r) => byEpisode.get(r.episode)?.episode_id ?? ""],
  ];
  const rehabCsv = tableToCsv(joinKeys, exportFields("rehab_stays"), stays);
  const followUpsCsv = tableToCsv(joinKeys, exportFields("follow_ups"), followUps);

  const dictionaryCsv = readFileSync(path.join(process.cwd(), "data-dictionary.csv"), "utf8");

  const files: ExportFile[] = [
    { name: "episodes.csv", content: episodesCsv },
    { name: "rehab_stays.csv", content: rehabCsv },
    { name: "follow_ups.csv", content: followUpsCsv },
    { name: "data-dictionary.csv", content: dictionaryCsv },
  ];

  const manifest = {
    dataset_version: `iijsc-stroke-registry_v${DICTIONARY_VERSION}`,
    dictionary_version: DICTIONARY_VERSION,
    dictionary_effective_date: DICTIONARY_EFFECTIVE_DATE,
    exported_at: new Date().toISOString(),
    exported_by: exportedBy,
    approval_rule: `stroke_episodes.status = '${filters.status}'`,
    filters,
    files: files.map((f) => ({
      name: f.name,
      rows: f.name === "data-dictionary.csv" ? null : f.content.trim().split("\r\n").length - 1,
      sha256: createHash("sha256").update(f.content).digest("hex"),
    })),
  };

  return { files, manifest };
}
