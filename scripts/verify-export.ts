// Export verification — builds the export through the real code path, writes it
// to exports/<timestamp>/, and asserts counts/hashes against the database.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { pbAdmin, assert } from "./lib.ts";
import { buildExport } from "../lib/export.ts";
import { parseCsv } from "../lib/csv.ts";
import { fields } from "../lib/dictionary.ts";

async function main() {
  const pb = await pbAdmin();
  const { files, manifest } = await buildExport(pb, "verify-export-script", { status: "approved" });
  files.push({ name: "manifest.json", content: JSON.stringify(manifest, null, 2) });

  const dir = path.join(process.cwd(), "exports", new Date().toISOString().replace(/[:.]/g, "-"));
  mkdirSync(dir, { recursive: true });
  for (const f of files) writeFileSync(path.join(dir, f.name), f.content);
  console.log(`export written to ${dir}`);

  const read = (name: string) => parseCsv(readFileSync(path.join(dir, name), "utf8"));
  const episodes = read("episodes.csv");
  const rehab = read("rehab_stays.csv");
  const fups = read("follow_ups.csv");
  const dict = fields();
  const dictKeys = new Set([...dict.map((f) => f.key), "participant_code", "episode_id"]);

  // 1. every exported column is a dictionary key (or a join key)
  for (const [file, rows] of [["episodes.csv", episodes], ["rehab_stays.csv", rehab], ["follow_ups.csv", fups]] as const) {
    for (const col of rows[0]) assert(dictKeys.has(col), `${file}: column ${col} has a dictionary entry`);
  }

  // 2. row counts match the database
  const approved = await pb.collection("stroke_episodes").getFullList({ filter: 'status = "approved"' });
  const stays = await pb.collection("rehab_stays").getFullList();
  const approvedIds = new Set(approved.map((e: any) => e.id));
  const approvedStays = stays.filter((s: any) => approvedIds.has(s.episode));
  assert(episodes.length - 1 === approved.length, `episodes.csv rows (${episodes.length - 1}) == approved episodes (${approved.length})`);
  assert(rehab.length - 1 === approvedStays.length, `rehab_stays.csv rows == stays of approved episodes (${approvedStays.length})`);
  assert(fups.length - 1 > 0, `follow_ups.csv has rows (${fups.length - 1})`);

  // 3. one participant with two episodes stays one participant / two episodes
  const pIdx = episodes[0].indexOf("participant_code");
  const counts: Record<string, number> = {};
  for (const r of episodes.slice(1)) counts[r[pIdx]] = (counts[r[pIdx]] ?? 0) + 1;
  const multi = Object.entries(counts).find(([, n]) => n > 1);
  assert(multi, `a participant with ${multi?.[1] ?? 0} episodes appears as one participant with multiple episodes`);

  // 4. one episode with two stays appears once in episodes.csv, twice in rehab_stays.csv
  const eIdx = episodes[0].indexOf("episode_id");
  const rEIdx = rehab[0].indexOf("episode_id");
  const rehabCounts: Record<string, number> = {};
  for (const r of rehab.slice(1)) rehabCounts[r[rEIdx]] = (rehabCounts[r[rEIdx]] ?? 0) + 1;
  const multiStay = Object.entries(rehabCounts).find(([, n]) => n > 1);
  if (multiStay) {
    const inEpisodes = episodes.slice(1).filter((r) => r[eIdx] === multiStay[0]).length;
    assert(inEpisodes === 1, `episode ${multiStay[0]} appears once in episodes.csv (${inEpisodes}) and ${multiStay[1]} times in rehab_stays.csv`);
  } else {
    console.log("  (skip) no multi-stay episode in export");
  }

  // 5. manifest hashes match file contents
  for (const m of manifest.files as any[]) {
    const content = readFileSync(path.join(dir, m.name), "utf8");
    const hash = createHash("sha256").update(content).digest("hex");
    assert(hash === m.sha256, `manifest sha256 matches ${m.name}`);
  }

  console.log("\nexport verification passed.");
}

main().catch((e) => {
  console.error(e?.response ?? e);
  process.exit(1);
});
