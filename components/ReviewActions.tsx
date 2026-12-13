"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, RotateCcw, Undo2 } from "lucide-react";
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
    <section className="card border-l-4 !border-l-clay-500 p-5 space-y-3">
      <h2 className="section-title">Review actions</h2>
      <textarea
        className="input"
        rows={2}
        placeholder="Reason (required to return or reopen)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {status === "submitted" && (
          <>
            <button
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
              disabled={busy} onClick={() => act("approve")}
            >
              <CheckCircle2 size={16} /> Approve
            </button>
            <button
              className="inline-flex items-center gap-2 rounded-lg border border-amber-400 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
              disabled={busy || !reason.trim()} onClick={() => act("return")}
            >
              <Undo2 size={16} /> Return for correction
            </button>
          </>
        )}
        {status === "approved" && (
          <button
            className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50"
            disabled={busy || !reason.trim()} onClick={() => act("reopen")}
          >
            <RotateCcw size={16} /> Reopen
          </button>
        )}
      </div>
      {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
    </section>
  );
}
