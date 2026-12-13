"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { browserClient } from "@/lib/pb-browser";

export default function Nav({ email, role }: { email: string; role: string }) {
  const router = useRouter();
  function signOut() {
    const pb = browserClient();
    pb.authStore.clear();
    document.cookie = "pb_auth=; Max-Age=0; path=/";
    router.push("/login");
    router.refresh();
  }
  return (
    <header className="border-b bg-white">
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-4 text-sm">
        <Link href="/" className="font-semibold mr-2">IIJSC Registry</Link>
        <Link href="/episodes/new">New case</Link>
        <Link href="/review">Review</Link>
        <Link href="/summary">Summary</Link>
        <Link href="/export">Export</Link>
        {role === "admin" && <Link href="/admin">Admin</Link>}
        <div className="ml-auto flex items-center gap-3 text-gray-500">
          <span>{email} · {role}</span>
          <button onClick={signOut} className="text-blue-600">Sign out</button>
        </div>
      </div>
    </header>
  );
}
