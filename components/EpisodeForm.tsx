"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { saveEpisode, submitEpisode, type EpisodePayload } from "@/app/actions";
import type { Field, MissingCode } from "@/lib/dictionary";

type Row = Record<string, any>;

const toInput = (v: any, type: string) => {
  if (!v) return "";
  const s = String(v);
  if (type === "datetime") return s.slice(0, 16).replace(" ", "T");
  if (type === "date") return s.slice(0, 10);
  return s;
};
// datetime-local yields "YYYY-MM-DDTHH:MM"; PocketBase silently drops values
// without seconds, so normalise to "YYYY-MM-DD HH:MM:SS".
const fromInput = (v: string, type: string) => {
  if (!v) return null;
  if (type !== "datetime") return v;
  const s = v.replace("T", " ");
  return s.length === 16 ? s + ":00" : s;
};

function FieldInput({
  f,
  values,
  set,
  readOnly,
}: {
  f: Field;
  values: Row;
  set: (k: string, v: any) => void;
  readOnly: boolean;
}) {
  const missingKey = `${f.key}_missing`;
  const missing = values[missingKey] as MissingCode | undefined;
  const hasMissingCol = ["integer", "decimal", "date"].includes(f.type) && f.missingOptions.length > 0;
  const disabled = readOnly || (!!missing && hasMissingCol);

  let input: React.ReactNode = null;
  if (f.type === "generated") {
    input = <div className="rounded-lg bg-cream-100 px-3 py-2 font-mono text-sm font-medium text-ink-800">{values[f.key]}</div>;
  } else if (f.type === "coded" || f.type === "precision") {
    input = (
      <select
        className="input"
        value={values[f.key] ?? ""}
        disabled={disabled}
        onChange={(e) => set(f.key, e.target.value || null)}
      >
        <option value="">—</option>
        {f.allowedValues.map((v) => (
          <option key={v} value={v}>{v}</option>
        ))}
      </select>
    );
  } else if (f.type === "multi_coded") {
    const current: string[] = values[f.key] ?? [];
    input = (
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {f.allowedValues.map((v) => (
          <label key={v} className="flex items-center gap-1.5 rounded-lg border border-cream-200 bg-cream-50 px-2.5 py-1.5 text-sm text-ink-800 transition hover:border-pine-600/40">
            <input
              type="checkbox"
              className="accent-pine-700"
              disabled={readOnly}
              checked={current.includes(v)}
              onChange={(e) =>
                set(f.key, e.target.checked ? [...current, v] : current.filter((x) => x !== v))
              }
            />
            {v}
          </label>
        ))}
      </div>
    );
  } else if (f.type === "integer" || f.type === "decimal") {
    input = (
      <input
        type="number"
        step={f.type === "decimal" ? "any" : "1"}
        className="input"
        value={values[f.key] ?? ""}
        disabled={disabled}
        onChange={(e) => set(f.key, e.target.value === "" ? null : e.target.value)}
      />
    );
  } else if (f.type === "date" || f.type === "datetime") {
    input = (
      <input
        type={f.type === "date" ? "date" : "datetime-local"}
        className="input"
        value={toInput(values[f.key], f.type)}
        disabled={disabled}
        onChange={(e) => set(f.key, fromInput(e.target.value, f.type))}
      />
    );
  } else {
    input = (
      <input
        className="input"
        value={values[f.key] ?? ""}
        disabled={disabled}
        onChange={(e) => set(f.key, e.target.value || null)}
      />
    );
  }

  return (
    <div className="min-w-0">
      <label className="field-label">
        {f.label}
        {f.essentialAtSubmit && <span className="text-clay-600"> *</span>}
        {f.unit && <span className="text-ink-700/50"> ({f.unit})</span>}
      </label>
      <div className="flex gap-2 items-start">
        <div className="flex-1 min-w-0">{input}</div>
        {hasMissingCol && (
          <select
            className="w-24 rounded-lg border border-cream-200 bg-white px-1.5 py-2 text-xs text-ink-700 focus:border-pine-600 focus:outline-none disabled:bg-cream-100"
            title="Missing-data reason"
            value={missing ?? ""}
            disabled={readOnly}
            onChange={(e) => set(missingKey, (e.target.value || null) as MissingCode | null)}
          >
            <option value="">—</option>
            {f.missingOptions.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

function Section({
  title,
  fields,
  values,
  set,
  readOnly,
}: {
  title: string;
  fields: Field[];
  values: Row;
  set: (k: string, v: any) => void;
  readOnly: boolean;
}) {
  return (
    <section className="card p-5">
      <h2 className="section-title mb-4">{title}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {fields.map((f) => {
          if (f.visibilityRule) {
            const [dep, want] = f.visibilityRule.split("=");
            if (values[dep] !== want) {
              const hiddenHasData = values[f.key] !== null && values[f.key] !== undefined && values[f.key] !== "";
              return hiddenHasData ? (
                <div key={f.key} className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-700">
                  {f.label}: entered data is hidden because {dep} is “{values[dep]}”
                </div>
              ) : null;
            }
          }
          return <FieldInput key={f.key} f={f} values={values} set={set} readOnly={readOnly} />;
        })}
      </div>
    </section>
  );
}

const newStay = () => ({ id: `new_${crypto.randomUUID()}` });

export default function EpisodeForm({
  dict,
  episode,
  participantCode,
  outcome,
  stays,
  followUps,
  readOnly,
  role,
}: {
  dict: Field[];
  episode: Row;
  participantCode: string;
  outcome: Row | null;
  stays: Row[];
  followUps: Row[];
  readOnly: boolean;
  role: string;
}) {
  const router = useRouter();
  const [ep, setEp] = useState<Row>({ ...episode });
  const [out, setOut] = useState<Row>({ ...(outcome ?? {}) });
  const [stayRows, setStayRows] = useState<Row[]>(stays.length ? stays.map((s) => ({ ...s })) : []);
  const [fupRows, setFupRows] = useState<Row[]>(followUps.map((f) => ({ ...f })));
  const [msg, setMsg] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ field: string; message: string }[]>([]);
  const [warnings, setWarnings] = useState<{ field: string; message: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const set = (target: "ep" | "out") => (k: string, v: any) =>
    (target === "ep" ? setEp : setOut)((p) => ({ ...p, [k]: v }));
  const setStay = (idx: number) => (k: string, v: any) =>
    setStayRows((rows) => rows.map((r, i) => (i === idx ? { ...r, [k]: v } : r)));
  const setFup = (milestone: number) => (k: string, v: any) =>
    setFupRows((rows) => rows.map((r) => (r.milestone === milestone ? { ...r, [k]: v } : r)));

  const eventFields = useMemo(() => dict.filter((f) => f.form === "event"), [dict]);
  const riskFields = useMemo(() => dict.filter((f) => f.form === "risk"), [dict]);
  const acuteFields = useMemo(() => dict.filter((f) => f.form === "acute"), [dict]);
  const rehabFields = useMemo(() => dict.filter((f) => f.form === "rehab"), [dict]);
  const fupFields = useMemo(() => dict.filter((f) => f.form === "follow_up"), [dict]);

  async function onSave() {
    setBusy(true);
    setMsg(null);
    const payload: EpisodePayload = { episode: ep, outcome: out, stays: stayRows, followUps: fupRows };
    try {
      const res = await saveEpisode(episode.id, payload);
      if (res.duplicateWarnings?.length) {
        setWarnings((w) => [
          ...w,
          ...res.duplicateWarnings.map((id: string) => ({
            field: "arrival_datetime",
            message: `Possible duplicate: existing episode ${id} within 28 days of this arrival`,
          })),
        ]);
      }
      setMsg("Draft saved.");
      router.refresh();
    } catch (e: any) {
      setMsg(`Save failed: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit() {
    setBusy(true);
    setErrors([]);
    setWarnings([]);
    try {
      await onSave();
      const res = await submitEpisode(episode.id);
      if (!res.ok) {
        setErrors(res.errors);
        setWarnings(res.warnings);
      } else {
        setWarnings(res.warnings);
        setMsg("Submitted for review.");
        router.push(`/episodes/${episode.id}`);
        router.refresh();
      }
    } catch (e: any) {
      setMsg(`Submit failed: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h1 className="page-title font-mono">{episode.episode_id}</h1>
          <div className="page-sub font-mono">
            Participant {participantCode}
          </div>
        </div>
        <span className={`badge-${ep.status} !px-3 !py-1 !text-sm`}>
          {ep.status}
        </span>
      </div>

      <Section title="Stroke event" fields={eventFields} values={ep} set={set("ep")} readOnly={readOnly} />
      <Section title="Risk factors & characterisation (SIREN)" fields={riskFields} values={ep} set={set("ep")} readOnly={readOnly} />
      <Section title="Acute outcome" fields={acuteFields} values={out} set={set("out")} readOnly={readOnly} />

      <section className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="section-title">Inpatient rehabilitation stays</h2>
          {!readOnly && (
            <button
              className="btn-ghost !px-2.5 !py-1 text-xs"
              onClick={() => setStayRows((r) => [...r, newStay()])}
            >
              + Add stay
            </button>
          )}
        </div>
        {stayRows.length === 0 && <p className="text-sm text-ink-700/60">No rehabilitation stays recorded.</p>}
        <div className="space-y-4">
          {stayRows.map((stay, i) => (
            <div key={stay.id} className="rounded-xl border border-cream-200 bg-cream-50/60 p-4">
              <div className="flex justify-between mb-3">
                <span className="text-sm font-semibold text-ink-800">Stay {i + 1}</span>
                {!readOnly && (
                  <button
                    className="text-xs font-medium text-red-600 hover:underline"
                    onClick={() => setStayRows((r) => r.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {rehabFields.map((f) => (
                  <FieldInput key={f.key} f={f} values={stay} set={setStay(i)} readOnly={readOnly} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="section-title mb-4">Follow-up assessments</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {MILESTONE_ORDER.map((m) => {
            const fup = fupRows.find((r) => r.milestone === m);
            if (!fup) {
              return (
                <div key={m} className="rounded-xl border border-dashed border-cream-200 p-4 text-sm text-ink-700/60">
                  <span className="font-semibold text-ink-800">{m}-day follow-up</span> — no anchor date yet (record last known well or arrival)
                </div>
              );
            }
            const outcomeVal = fup.contact_outcome ?? "";
            return (
              <div key={m} className="rounded-xl border border-cream-200 bg-cream-50/60 p-4 space-y-3">
                <div className="flex items-baseline justify-between">
                  <div className="text-sm font-semibold text-ink-800">{m}-day follow-up</div>
                  <div className="text-[11px] font-medium text-pine-700">anchor {fup.anchor_used}</div>
                </div>
                <div className="rounded-lg bg-white px-2.5 py-1.5 text-xs text-ink-700/80">
                  Due {fup.due_date?.slice(0, 10) || "—"} · window {fup.window_start?.slice(0, 10) || "—"} → {fup.window_end?.slice(0, 10) || "—"}
                </div>
                {fupFields
                  .filter((f) => !["milestone", "anchor_used", "due_date", "window_start", "window_end"].includes(f.key))
                  .map((f) => {
                    if (f.visibilityRule) {
                      const [dep, want] = f.visibilityRule.split("=");
                      if (fup[dep] !== want) return null;
                    }
                    return (
                      <FieldInput key={f.key} f={f} values={fup} set={setFup(m)} readOnly={readOnly || outcomeVal === "NA"} />
                    );
                  })}
              </div>
            );
          })}
        </div>
      </section>

      {msg && <div className="rounded-xl border border-pine-600/25 bg-pine-600/10 px-4 py-2.5 text-sm font-medium text-pine-800">{msg}</div>}
      {errors.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm">
          <div className="mb-1 font-semibold text-red-800">Cannot submit — fix these:</div>
          <ul className="list-disc pl-5 space-y-0.5 text-red-700">
            {errors.map((e, i) => <li key={i}>{e.message}</li>)}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
          <div className="mb-1 font-semibold text-amber-800">Review flags:</div>
          <ul className="list-disc pl-5 space-y-0.5 text-amber-700">
            {warnings.map((w, i) => <li key={i}>{w.message}</li>)}
          </ul>
        </div>
      )}

      {!readOnly && (role === "data_entry" || role === "admin") && (
        <div className="sticky bottom-0 flex gap-3 border-t border-cream-200 bg-cream-50/90 py-4 backdrop-blur">
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={onSave}
          >
            Save draft
          </button>
          <button
            className="btn-primary"
            disabled={busy}
            onClick={onSubmit}
          >
            Submit for review
          </button>
        </div>
      )}
    </div>
  );
}

const MILESTONE_ORDER = [30, 90, 180, 270, 360];
