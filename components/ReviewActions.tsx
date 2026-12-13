"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { reviewAction } from "@/app/actions";

export default function ReviewActions({ episodeId, status }: { episodeId: string; status: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(action: "return" | "approve" | "reopen") {
    setBusy(true);
    setError(null);
    try {
      await reviewAction(episodeId, action, reason || undefined);
      router.refresh();
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="border rounded-lg p-4 space-y-3 bg-blue-50/40">
      <h2 className="font-semibold text-sm">Review actions</h2>
      <textarea
        className="w-full border rounded px-2 py-1.5 text-sm"
        rows={2}
        placeholder="Reason (required to return or reopen)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex gap-2">
        {status === "submitted" && (
          <>
            <button className="bg-green-600 text-white rounded px-3 py-1.5 text-sm disabled:opacity-50" disabled={busy} onClick={() => act("approve")}>
              Approve
            </button>
            <button className="border border-amber-500 text-amber-700 rounded px-3 py-1.5 text-sm disabled:opacity-50" disabled={busy || !reason.trim()} onClick={() => act("return")}>
              Return for correction
            </button>
          </>
        )}
        {status === "approved" && (
          <button className="border border-red-400 text-red-700 rounded px-3 py-1.5 text-sm disabled:opacity-50" disabled={busy || !reason.trim()} onClick={() => act("reopen")}>
            Reopen
          </button>
        )}
      </div>
      {error && <div className="text-sm text-red-600">{error}</div>}
    </section>
  );
}
