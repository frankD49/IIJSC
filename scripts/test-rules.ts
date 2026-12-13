// Backend-level permission tests (phase 1 acceptance): a data-entry JWT cannot
// update an approved or submitted record — enforced by API rules + pb_hooks,
// not the UI. Requires seeded users from scripts/seed.ts.
import { pbAdmin, pbAnon, pbUser, assert } from "./lib.ts";

const PW = "registry-staff-123";

async function expectReject(label: string, fn: () => Promise<any>) {
  try {
    await fn();
    console.error(`FAIL: ${label} was allowed`);
    process.exit(1);
  } catch (e: any) {
    console.log(`  ok: ${label} rejected (${e?.status ?? "err"}: ${e?.response?.message ?? e?.message ?? ""})`);
  }
}

async function main() {
  const admin = await pbAdmin();
  const entrant = await pbUser("entrant@iijsc.test", PW);
  const reviewer = await pbUser("reviewer@iijsc.test", PW);

  // fixture: one episode set to submitted and one to approved via superuser
  const p = await admin.collection("participants").create({});
  const draft = await admin.collection("stroke_episodes").create({ participant: p.id, status: "draft" });
  const submitted = await admin.collection("stroke_episodes").create({ participant: p.id, status: "submitted" });
  const approved = await admin.collection("stroke_episodes").create({ participant: p.id, status: "approved" });

  console.log("data-entry role cannot UPDATE locked records (backend level):");
  await expectReject("update approved episode", () =>
    entrant.collection("stroke_episodes").update(approved.id, { age_at_stroke: "50" }));
  await expectReject("update submitted episode", () =>
    entrant.collection("stroke_episodes").update(submitted.id, { age_at_stroke: "50" }));

  // verify the fields were not actually changed
  const after = await admin.collection("stroke_episodes").getOne(approved.id);
  assert(after.age_at_stroke !== "50", "approved record unchanged after rejected update");

  console.log("other invariants:");
  await expectReject("data-entry flipping status directly", () =>
    entrant.collection("stroke_episodes").update(draft.id, { status: "submitted" }));
  await expectReject("data-entry calling review endpoint", () =>
    entrant.send("/api/registry/review", { method: "POST", body: { episode: submitted.id, action: "approve" } }));
  await expectReject("reviewer editing episode fields", () =>
    reviewer.collection("stroke_episodes").update(draft.id, { age_at_stroke: "30" }));
  await expectReject("non-export user writing export_events", () =>
    entrant.collection("export_events").create({ dataset_version: "x" }));
  // A failing listRule returns 200 + empty list (not 403) in PocketBase —
  // access is denied by disclosing nothing, so assert emptiness.
  const anonList = await pbAnon().collection("stroke_episodes").getList(1, 5);
  assert(anonList.items.length === 0 && anonList.totalItems === 0, "anonymous listing episodes returns nothing");
  const entrantList = await entrant.collection("stroke_episodes").getList(1, 1);
  assert(entrantList.items.length > 0, "signed-in staff can list episodes");
  console.log("  ok: anonymous listing episodes returns empty set");

  // positive paths: entrant edits own draft; workflow endpoints work
  await entrant.collection("stroke_episodes").update(draft.id, { age_at_stroke: "40" });
  const edited = await admin.collection("stroke_episodes").getOne(draft.id);
  assert(edited.age_at_stroke === "40", "data-entry can update a draft");
  await entrant.send("/api/registry/submit", { method: "POST", body: { episode: draft.id } });
  assert((await admin.collection("stroke_episodes").getOne(draft.id)).status === "submitted", "submit endpoint moves draft -> submitted");
  await reviewer.send("/api/registry/review", { method: "POST", body: { episode: draft.id, action: "approve" } });
  assert((await admin.collection("stroke_episodes").getOne(draft.id)).status === "approved", "review endpoint moves submitted -> approved");
  await expectReject("reopen without reason", () =>
    reviewer.send("/api/registry/review", { method: "POST", body: { episode: draft.id, action: "reopen" } }));

  // cleanup fixture
  await admin.collection("stroke_episodes").delete(submitted.id);
  await admin.collection("stroke_episodes").delete(approved.id);
  await admin.collection("stroke_episodes").delete(draft.id);
  await admin.collection("participants").delete(p.id);

  console.log("\nall rule tests passed.");
}

main().catch((e) => {
  console.error(e?.response ?? e);
  process.exit(1);
});
