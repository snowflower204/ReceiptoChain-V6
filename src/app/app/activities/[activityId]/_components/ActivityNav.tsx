"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { suffix: "", label: "Overview" },
  { suffix: "/budget", label: "Budget" },
  { suffix: "/money", label: "Money activities" },
  { suffix: "/receipts", label: "Receipts" },
  { suffix: "/payments", label: "Payment review" },
  { suffix: "/reconciliation", label: "Reconciliation" },
  { suffix: "/liquidation", label: "Liquidation report" },
];

export default function ActivityNav({ activityId, canManageTeam }: { activityId: number; canManageTeam: boolean }) {
  const pathname = usePathname();
  const base = `/app/activities/${activityId}`;

  const visibleItems = canManageTeam ? [...items, { suffix: "/team", label: "Team" }] : items;

  return (
    <nav aria-label="Activity sections" className="mt-6 grid grid-cols-2 gap-2 pb-2 sm:flex sm:flex-wrap">
      {visibleItems.map((item) => {
        const href = `${base}${item.suffix}`;
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center rounded-full px-2 py-2 text-center text-sm sm:px-4 font-bold transition ${
              active
                ? "bg-emerald-900 text-white"
                : "bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
