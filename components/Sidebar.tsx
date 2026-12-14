"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ClipboardCheck,
  ClipboardList,
  Download,
  FilePlus2,
  LogOut,
  Phone,
  Settings2,
} from "lucide-react";
import { browserClient, PB_URL } from "@/lib/pb-browser";

const LINKS = [
  { href: "/", label: "Case register", icon: ClipboardList },
  { href: "/episodes/new", label: "New case", icon: FilePlus2 },
  { href: "/review", label: "Review", icon: ClipboardCheck },
  { href: "/summary", label: "Summary", icon: Activity },
  { href: "/export", label: "Export", icon: Download },
  { href: `${PB_URL}/rcf/`, label: "Contacts", icon: Phone, external: true },
];

function NavLinks({ role }: { role: string }) {
  const pathname = usePathname();
  const links = role === "admin" ? [...LINKS, { href: "/admin", label: "Staff", icon: Settings2 }] : LINKS;
  return (
    <>
      {links.map(({ href, label, icon: Icon, external }) => {
        const cls = `sidebar-link ${!external && (href === "/" ? pathname === "/" : pathname.startsWith(href)) ? "sidebar-link-active" : ""}`;
        return external ? (
          <a key={href} href={href} className={cls}>
            <Icon size={17} strokeWidth={2} />
            {label}
          </a>
        ) : (
          <Link key={href} href={href} className={cls}>
            <Icon size={17} strokeWidth={2} />
            {label}
          </Link>
        );
      })}
    </>
  );
}

function BrandMark() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-clay-500 text-sm font-bold tracking-tight text-white shadow-sm">
        IJ
      </div>
      <div className="leading-tight">
        <div className="text-[13px] font-semibold text-white">Ima &amp; Iboro James</div>
        <div className="text-[11px] text-white/60">Stroke Centre · Registry</div>
      </div>
    </div>
  );
}

export default function Sidebar({ email, role }: { email: string; role: string }) {
  const router = useRouter();

  function signOut() {
    const pb = browserClient();
    pb.authStore.clear();
    document.cookie = "pb_auth=; Max-Age=0; path=/";
    router.push("/login");
    router.refresh();
  }

  const initials = email.slice(0, 2).toUpperCase();

  return (
    <>
      {/* desktop sidebar */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col bg-gradient-to-b from-pine-800 to-pine-950 px-4 py-5">
        <Link href="/"><BrandMark /></Link>
        <nav className="mt-8 flex-1 space-y-1">
          <NavLinks role={role} />
        </nav>
        <div className="mt-6 flex items-center gap-3 rounded-xl bg-white/5 px-3 py-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pine-600 text-xs font-semibold text-white">
            {initials}
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-xs font-medium text-white">{email}</div>
            <div className="text-[10px] uppercase tracking-wide text-white/50">{role?.replace("_", " ")}</div>
          </div>
          <button onClick={signOut} title="Sign out" className="rounded-lg p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white">
            <LogOut size={15} />
          </button>
        </div>
      </aside>

      {/* phone top bar */}
      <header className="md:hidden sticky top-0 z-20 bg-pine-900 px-4 pt-3 pb-0">
        <div className="flex items-center justify-between">
          <Link href="/"><BrandMark /></Link>
          <button onClick={signOut} title="Sign out" className="rounded-lg p-2 text-white/70 hover:bg-white/10">
            <LogOut size={16} />
          </button>
        </div>
        <nav className="mt-3 flex gap-1 overflow-x-auto pb-2">
          <NavLinks role={role} />
        </nav>
      </header>
    </>
  );
}
