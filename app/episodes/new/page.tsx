"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
    <div className="max-w-xl space-y-4">
      <h1 className="text-xl font-semibold">New case</h1>
      <p className="text-sm text-gray-600">
        Look up the participant code first. If the participant exists, their previous episodes are shown for
        duplicate checking before a new episode is added.
      </p>

      <form onSubmit={search} className="flex gap-2">
        <input
          className="border rounded px-2 py-1.5 font-mono flex-1"
          placeholder="P-000001"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <button className="border rounded px-3 py-1.5 text-sm" disabled={busy || !code.trim()}>
          Look up
        </button>
      </form>

      {searched && !participant && (
        <div className="border rounded-lg bg-white p-4 space-y-2">
          <p className="text-sm">No participant with code <span className="font-mono">{code}</span>.</p>
          <button className="bg-blue-600 text-white rounded px-3 py-1.5 text-sm" onClick={createNew} disabled={busy}>
            Create new participant
          </button>
        </div>
      )}

      {participant && (
        <div className="border rounded-lg bg-white p-4 space-y-3">
          <div className="text-sm">
            Participant <span className="font-mono font-medium">{participant.participant_code}</span>
          </div>
          {episodes.length > 0 && (
            <ul className="text-sm space-y-1">
              {episodes.map((e) => (
                <li key={e.id} className="flex gap-2 items-baseline">
                  <a className="font-mono text-blue-600" href={`/episodes/${e.id}`}>{e.episode_id}</a>
                  <span className="text-gray-500">{e.status} · {e.final_stroke_type || "—"} · {e.arrival_datetime?.slice(0, 10) || "no arrival"}</span>
                </li>
              ))}
            </ul>
          )}
          {episodes.length === 0 && <p className="text-sm text-gray-500">No episodes yet.</p>}
          <button className="bg-blue-600 text-white rounded px-3 py-1.5 text-sm" onClick={addEpisode} disabled={busy}>
            Add stroke episode
          </button>
        </div>
      )}
      {error && <div className="text-sm text-red-600">{error}</div>}
    </div>
  );
}
