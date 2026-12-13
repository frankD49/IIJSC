import PocketBase from "pocketbase";

export const PB_URL = process.env.NEXT_PUBLIC_PB_URL ?? "http://127.0.0.1:8090";

/** Browser-side client (client components only — no next/headers here). */
export function browserClient() {
  return new PocketBase(PB_URL);
}
