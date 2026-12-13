import type { Metadata } from "next";
import { headers } from "next/headers";
import { serverClient } from "@/lib/pb";
import Nav from "@/components/Nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "IIJSC Stroke Registry",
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

  return (
    <html lang="en">
      <body className="bg-gray-50 text-gray-900 min-h-screen">
        {email && !isLogin && <Nav email={email} role={role} />}
        <main className="max-w-6xl mx-auto px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
