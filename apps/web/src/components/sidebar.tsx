"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type IconKey =
  | "dashboard"
  | "inbox"
  | "campaigns"
  | "templates"
  | "contacts"
  | "automations"
  | "numbers"
  | "team";

const NAV: {
  group: string;
  items: { href: string; label: string; icon: IconKey }[];
}[] = [
  {
    group: "Workspace",
    items: [
      { href: "/", label: "Dashboard", icon: "dashboard" },
      { href: "/inbox", label: "Inbox", icon: "inbox" },
      { href: "/campaigns", label: "Campaigns", icon: "campaigns" },
      { href: "/templates", label: "Templates", icon: "templates" },
    ],
  },
  {
    group: "Audience",
    items: [
      { href: "/contacts", label: "Contacts", icon: "contacts" },
      { href: "/automations", label: "Automations", icon: "automations" },
      { href: "/numbers", label: "Numbers", icon: "numbers" },
      { href: "/team", label: "Team", icon: "team" },
    ],
  },
];

function Icon({ name }: { name: IconKey }) {
  const common = {
    width: 17,
    height: 17,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: "shrink-0 opacity-80",
  };
  switch (name) {
    case "dashboard":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="9" />
          <rect x="14" y="3" width="7" height="5" />
          <rect x="14" y="12" width="7" height="9" />
          <rect x="3" y="16" width="7" height="5" />
        </svg>
      );
    case "inbox":
      return (
        <svg {...common}>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );
    case "campaigns":
      return (
        <svg {...common}>
          <path d="M3 11l18-5v12L3 14v-3z" />
          <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        </svg>
      );
    case "templates":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M3 9h18M9 21V9" />
        </svg>
      );
    case "contacts":
      return (
        <svg {...common}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13A4 4 0 0 1 16 11" />
        </svg>
      );
    case "automations":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    case "numbers":
      return (
        <svg {...common}>
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
        </svg>
      );
    case "team":
      return (
        <svg {...common}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        </svg>
      );
  }
}

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <aside className="flex w-[244px] shrink-0 flex-col gap-2 border-r border-gray-200 bg-white p-3">
      <div className="flex items-center gap-2.5 px-2 pb-3.5 pt-1.5">
        <div className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-lg bg-brand text-white shadow-sm">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
        </div>
        <div>
          <div className="font-display text-[15px] font-extrabold tracking-tight">Sunaidi</div>
          <div className="-mt-0.5 text-[11px] font-medium text-gray-500">WhatsApp Platform</div>
        </div>
      </div>

      {NAV.map((section) => (
        <div key={section.group}>
          <div className="px-2.5 pb-1 pt-3 text-[10.5px] font-bold uppercase tracking-[0.09em] text-gray-500">
            {section.group}
          </div>
          <nav className="flex flex-col gap-0.5">
            {section.items.map((l) => {
              const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`flex items-center gap-[11px] rounded px-2.5 py-2 text-[13.5px] transition-colors ${
                    active
                      ? "bg-brand-soft font-semibold text-brand-strong"
                      : "font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-800"
                  }`}
                >
                  <Icon name={l.icon} />
                  {l.label}
                </Link>
              );
            })}
          </nav>
        </div>
      ))}

      <div className="mt-auto flex items-center gap-2.5 border-t border-gray-200 pt-3">
        <div className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-md bg-amber-soft text-xs font-bold text-amber-ink">
          SE
        </div>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[12.5px] font-semibold">Sunaidi Expo</div>
          <div className="text-[11px] font-medium text-gray-500">Admin</div>
        </div>
        <button
          onClick={logout}
          title="Sign out"
          className="ml-auto grid h-7 w-7 place-items-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-800"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <path d="M16 17l5-5-5-5M21 12H9" />
          </svg>
        </button>
      </div>
    </aside>
  );
}
