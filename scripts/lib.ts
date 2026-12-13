import PocketBase from "pocketbase";

export const PB_URL = process.env.PB_URL ?? "http://127.0.0.1:8090";
export const ADMIN_EMAIL = process.env.PB_ADMIN_EMAIL ?? "admin@iijsc.test";
export const ADMIN_PASSWORD = process.env.PB_ADMIN_PASSWORD ?? "registry-admin-123";

export function pbAnon() {
  return new PocketBase(PB_URL);
}

/** Superuser-authenticated client for seed/verification scripts. */
export async function pbAdmin() {
  const pb = new PocketBase(PB_URL);
  await pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);
  return pb;
}

export async function pbUser(email: string, password: string) {
  const pb = new PocketBase(PB_URL);
  await pb.collection("users").authWithPassword(email, password);
  return pb;
}

export function assert(cond: any, msg: string) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`  ok: ${msg}`);
}
