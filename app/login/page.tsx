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
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <form onSubmit={signIn} className="w-full max-w-sm bg-white border rounded-lg p-6 space-y-4">
        <h1 className="text-lg font-semibold">IIJSC Stroke Registry</h1>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-0.5">Email</label>
          <input
            type="email" required autoComplete="username"
            className="w-full border rounded px-2 py-1.5"
            value={email} onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-0.5">Password</label>
          <input
            type="password" required autoComplete="current-password"
            className="w-full border rounded px-2 py-1.5"
            value={password} onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && <div className="text-sm text-red-600">{error}</div>}
        <button
          className="w-full bg-blue-600 text-white rounded py-2 disabled:opacity-50"
          disabled={busy}
        >
          Sign in
        </button>
      </form>
    </div>
  );
}
