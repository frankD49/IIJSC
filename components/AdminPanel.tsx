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
      <div className="border rounded-lg bg-white overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr><th className="px-3 py-2">Email</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Export</th><th className="px-3 py-2"></th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <UserRow key={u.id} u={u} onSave={update} />
            ))}
          </tbody>
        </table>
      </div>

      <form onSubmit={create} className="border rounded-lg bg-white p-4 space-y-2 max-w-md">
        <h2 className="font-semibold text-sm">Create account</h2>
        <input required type="email" className="w-full border rounded px-2 py-1.5 text-sm" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input required type="password" minLength={8} className="w-full border rounded px-2 py-1.5 text-sm" placeholder="password (min 8 chars)" value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="flex gap-3 items-center text-sm">
          <select className="border rounded px-2 py-1.5" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="data_entry">data_entry</option>
            <option value="reviewer">reviewer</option>
            <option value="admin">admin</option>
          </select>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={canExport} onChange={(e) => setCanExport(e.target.checked)} />
            can export
          </label>
          <button className="bg-blue-600 text-white rounded px-3 py-1.5 ml-auto disabled:opacity-50" disabled={busy}>Create</button>
        </div>
        {msg && <div className="text-sm text-gray-600">{msg}</div>}
      </form>
    </div>
  );
}

function UserRow({ u, onSave }: { u: any; onSave: (id: string, role: string, ex: boolean) => Promise<void> }) {
  const [role, setRole] = useState(u.role);
  const [ex, setEx] = useState(!!u.can_export);
  const dirty = role !== u.role || ex !== !!u.can_export;
  return (
    <tr className="border-t">
      <td className="px-3 py-2">{u.email}</td>
      <td className="px-3 py-2">
        <select className="border rounded px-1.5 py-1" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="data_entry">data_entry</option>
          <option value="reviewer">reviewer</option>
          <option value="admin">admin</option>
        </select>
      </td>
      <td className="px-3 py-2">
        <input type="checkbox" checked={ex} onChange={(e) => setEx(e.target.checked)} />
      </td>
      <td className="px-3 py-2 text-right">
        {dirty && (
          <button className="text-blue-600 text-sm" onClick={() => onSave(u.id, role, ex)}>Save</button>
        )}
      </td>
    </tr>
  );
}
