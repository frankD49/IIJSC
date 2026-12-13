"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { browserClient } from "@/lib/pb-browser";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const pb = browserClient();
      await pb.collection("users").authWithPassword(email, password);
      document.cookie = pb.authStore.exportToCookie({ httpOnly: false });
      router.push("/");
      router.refresh();
    } catch {
      setError("Sign-in failed. Check email and password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-pine-900 via-pine-800 to-pine-950 p-4">
      <div className="w-full max-w-md">
        <div className="card overflow-hidden">
          <div className="bg-gradient-to-r from-clay-500 to-clay-600 px-7 py-6 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 text-sm font-bold">
                IJ
              </div>
              <div className="leading-tight">
                <div className="font-semibold">Ima &amp; Iboro James Stroke Centre</div>
                <div className="text-xs text-white/80">Clinical stroke registry</div>
              </div>
            </div>
          </div>
          <form onSubmit={signIn} className="space-y-4 px-7 py-6">
            <div>
              <label className="field-label">Email</label>
              <input
                type="email" required autoComplete="username"
                className="input"
                value={email} onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label">Password</label>
              <input
                type="password" required autoComplete="current-password"
                className="input"
                value={password} onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
            <button className="btn-primary w-full justify-center py-2.5" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
            <p className="text-center text-xs text-ink-700/60">
              Authorised registry staff only. All activity is audited.
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
