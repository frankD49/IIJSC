"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminSetRole, adminCreateUser } from "@/app/actions";

export default function AdminPanel({ users }: { users: any[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("data_entry");
  const [canExport, setCanExport] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function update(id: string, r: string, ex: boolean) {
    await adminSetRole(id, r, ex);
    router.refresh();
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await adminCreateUser(email, password, role, canExport);
      setMsg(`Created ${email}`);
      setEmail(""); setPassword("");
      router.refresh();
    } catch (err: any) {
      setMsg(`Failed: ${err?.message ?? err}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="table-head">
            <tr><th className="px-4 py-3">Email</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Export</th><th className="px-4 py-3"></th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <UserRow key={u.id} u={u} onSave={update} />
            ))}
          </tbody>
        </table>
      </div>

      <form onSubmit={create} className="card max-w-md space-y-3 p-5">
        <h2 className="section-title">Create account</h2>
        <input required type="email" className="input" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input required type="password" minLength={8} className="input" placeholder="password (min 8 chars)" value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <select className="input w-auto" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="data_entry">data_entry</option>
            <option value="reviewer">reviewer</option>
            <option value="admin">admin</option>
          </select>
          <label className="flex items-center gap-1.5 text-ink-800">
            <input type="checkbox" className="accent-pine-700" checked={canExport} onChange={(e) => setCanExport(e.target.checked)} />
            can export
          </label>
          <button className="btn-primary ml-auto" disabled={busy}>Create</button>
        </div>
        {msg && <div className="rounded-lg bg-cream-100 px-3 py-2 text-sm text-ink-800">{msg}</div>}
      </form>
    </div>
  );
}

function UserRow({ u, onSave }: { u: any; onSave: (id: string, role: string, ex: boolean) => Promise<void> }) {
  const [role, setRole] = useState(u.role);
  const [ex, setEx] = useState(!!u.can_export);
  const dirty = role !== u.role || ex !== !!u.can_export;
  return (
    <tr className="table-row">
      <td className="px-4 py-3">{u.email}</td>
      <td className="px-4 py-3">
        <select className="input w-auto !py-1.5" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="data_entry">data_entry</option>
          <option value="reviewer">reviewer</option>
          <option value="admin">admin</option>
        </select>
      </td>
      <td className="px-4 py-3">
        <input type="checkbox" className="accent-pine-700" checked={ex} onChange={(e) => setEx(e.target.checked)} />
      </td>
      <td className="px-4 py-3 text-right">
        {dirty && (
          <button className="btn-ghost !px-2.5 !py-1 text-sm" onClick={() => onSave(u.id, role, ex)}>Save</button>
        )}
      </td>
    </tr>
  );
}
