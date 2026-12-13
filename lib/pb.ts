import PocketBase from "pocketbase";
import { cookies } from "next/headers";
import { PB_URL } from "./pb-browser.ts";

export { PB_URL };

/** Server-side client carrying the caller's auth cookie so API rules apply. */
export async function serverClient() {
  const cookieStore = await cookies();
  const pb = new PocketBase(PB_URL);
  // Auto-cancel keys on method+path (query excluded): parallel queries to the
  // same collection (e.g. the review queue's per-episode fetches) would kill
  // each other. Each request gets its own client, so cancellation buys nothing.
  pb.autoCancellation(false);
  pb.authStore.loadFromCookie(`pb_auth=${cookieStore.get("pb_auth")?.value ?? ""}`);
  try {
    if (pb.authStore.isValid) await pb.collection("users").authRefresh();
  } catch {
    pb.authStore.clear();
  }
  return pb;
}

export const role = (pb: PocketBase) => pb.authStore.record?.role as string | undefined;
export const canExport = (pb: PocketBase) => !!pb.authStore.record?.can_export;
