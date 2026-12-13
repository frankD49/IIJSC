import type { Metadata } from "next";
import { headers } from "next/headers";
import { serverClient } from "@/lib/pb";
import Sidebar from "@/components/Sidebar";
import "./globals.css";

export const metadata: Metadata = {
  title: "IIJSC Stroke Registry — Ima & Iboro James Stroke Centre",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const h = await headers();
  const isLogin = h.get("x-pathname") === "/login" || h.get("referer")?.endsWith("/login");
  let email = "";
  let role = "";
  try {
    const pb = await serverClient();
    email = pb.authStore.record?.email ?? "";
    role = pb.authStore.record?.role ?? "";
  } catch {}

  const signedIn = email && !isLogin;

  return (
    <html lang="en">
      <body className="min-h-screen bg-cream-50 text-ink-900 antialiased">
        {signedIn ? (
          <div className="flex min-h-screen flex-col md:flex-row">
            <Sidebar email={email} role={role} />
            <main className="min-w-0 flex-1 px-5 py-7 md:px-9">
              <div className="mx-auto max-w-5xl">{children}</div>
            </main>
          </div>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
