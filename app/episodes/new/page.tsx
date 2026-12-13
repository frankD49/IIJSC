"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, UserPlus, FilePlus2 } from "lucide-react";
import { lookupParticipant, createParticipant, listParticipantEpisodes, createEpisode } from "@/app/actions";

type Episode = { id: string; episode_id: string; status: string; final_stroke_type?: string; arrival_datetime?: string };

export default function NewCasePage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [participant, setParticipant] = useState<any>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestId = useRef<string | null>(null);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    const p = await lookupParticipant(code);
    setParticipant(p);
    requestId.current = null;
    setSearched(true);
    setEpisodes(p ? await listParticipantEpisodes(p.id) : []);
    setBusy(false);
  }

  async function createNew() {
    setBusy(true);
    setError(null);
    try {
      const p = await createParticipant();
      setParticipant(p);
      requestId.current = null;
      setEpisodes([]);
      setCode(p.participant_code);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function addEpisode() {
    setBusy(true);
    setError(null);
    try {
      // stable per-attempt idempotency key: retries/double-clicks collapse
      // into one record server-side instead of minting new keys
      requestId.current ??= crypto.randomUUID();
      const { id } = await createEpisode(participant.id, requestId.current);
      router.push(`/episodes/${id}`);
    } catch (e: any) {
      setError(e?.message ?? String(e));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-xl space-y-5">
      <div>
        <h1 className="page-title">New case</h1>
        <p className="page-sub">
          Look up the participant code first. If the participant exists, their previous episodes
          are shown for duplicate checking before a new episode is added.
        </p>
      </div>

      <form onSubmit={search} className="card flex items-center gap-2.5 p-4">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-700/40" />
          <input
            className="input pl-8 font-mono"
            placeholder="P-000001"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <button className="btn-secondary" disabled={busy || !code.trim()}>
          Look up
        </button>
      </form>

      {searched && !participant && (
        <div className="card space-y-3 border-l-4 !border-l-amber-400 p-5">
          <p className="text-sm text-ink-800">
            No participant with code <span className="font-mono font-medium">{code}</span>.
          </p>
          <button className="btn-primary" onClick={createNew} disabled={busy}>
            <UserPlus size={16} /> Create new participant
          </button>
        </div>
      )}

      {participant && (
        <div className="card space-y-4 p-5">
          <div className="text-sm text-ink-800">
            Participant <span className="font-mono font-semibold text-pine-700">{participant.participant_code}</span>
          </div>
          {episodes.length > 0 && (
            <ul className="space-y-2 text-sm">
              {episodes.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 rounded-lg bg-cream-50 px-3 py-2">
                  <a className="font-mono font-medium text-pine-700 hover:text-clay-600 hover:underline" href={`/episodes/${e.id}`}>{e.episode_id}</a>
                  <span className="text-ink-700/70">
                    <span className="capitalize">{e.status}</span> · {e.final_stroke_type?.replace(/_/g, " ") || "—"} · {e.arrival_datetime?.slice(0, 10) || "no arrival"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {episodes.length === 0 && <p className="text-sm text-ink-700/60">No episodes yet.</p>}
          <button className="btn-primary" onClick={addEpisode} disabled={busy}>
            <FilePlus2 size={16} /> Add stroke episode
          </button>
        </div>
      )}
      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    </div>
  );
}
