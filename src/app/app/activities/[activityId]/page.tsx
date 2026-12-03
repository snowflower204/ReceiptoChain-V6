import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getEventAccess } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

function money(value: number, currency: string) {
  return new Intl.NumberFormat("en-PH", { style: "currency", currency }).format(value);
}

export default async function ActivityOverview({ params }: { params: Promise<{ activityId: string }> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  const activityId = Number((await params).activityId);
  const access = await getEventAccess(session.userId, activityId);
  if (!access) notFound();

  const [records, evidencePending, removalPending, reports, receiptsCollected] = await Promise.all([
    prisma.financialActivity.findMany({
      where: { eventId: activityId, status: { not: "VOIDED" } },
      select: { type: true, status: true, occurredAt: true, budgetItem: { select: { category: true } }, paymentConfirmation: { select: { amount: true } } },
    }),
    prisma.evidenceDocument.count({
      where: { activity: { eventId: activityId }, status: "PENDING" },
    }),
    prisma.financialActivityRemovalRequest.count({
      where: { activity: { eventId: activityId }, status: "PENDING" },
    }),
    prisma.liquidationReport.count({ where: { eventId: activityId } }),
    prisma.evidenceDocument.count({ where: { activity: { eventId: activityId, status: { not: "VOIDED" } }, kind: { in: ["OFFICIAL_RECEIPT", "EXPENSE_RECEIPT", "SALES_INVOICE"] } } }),
  ]);

  const cleared = records.filter((item) => item.status === "CONFIRMED" || item.status === "RECONCILED");
  const income = cleared.filter((item) => item.type === "INCOME").reduce((sum, item) => sum + Number(item.paymentConfirmation?.amount ?? 0), 0);
  const expenses = cleared.filter((item) => ["EXPENSE", "REFUND", "REIMBURSEMENT"].includes(item.type)).reduce((sum, item) => sum + Number(item.paymentConfirmation?.amount ?? 0), 0);
  const reconciled = records.filter((item) => item.status === "RECONCILED").length;
  const days = new Map<string, { income: number; out: number }>();
  const categories = new Map<string, number>();
  const dayFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: access.event.business.timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  for (const record of cleared) {
    if (!record.paymentConfirmation || !["INCOME", "EXPENSE", "REFUND", "REIMBURSEMENT"].includes(record.type)) continue;
    const day = dayFormatter.format(record.occurredAt);
    const totals = days.get(day) ?? { income: 0, out: 0 };
    const cents = Math.round(Number(record.paymentConfirmation.amount) * 100);
    if (record.type === "INCOME") totals.income += cents;
    else {
      totals.out += cents;
      const name = record.budgetItem?.category || "Uncategorized";
      categories.set(name, (categories.get(name) ?? 0) + cents);
    }
    days.set(day, totals);
  }
  const timeline = [...days].sort(([a], [b]) => a.localeCompare(b));
  const spending = [...categories].sort((a, b) => b[1] - a[1]);
  const peak = timeline.reduce((value, [, totals]) => Math.max(value, totals.income, totals.out), 1);
  const start = Date.parse(timeline[0]?.[0] ?? "");
  const span = Date.parse(timeline[timeline.length - 1]?.[0] ?? "") - start;
  const coords = (key: "income" | "out") => timeline.map(([day, totals]) => ({ x: span ? 54 + 486 * (Date.parse(day) - start) / span : 297, y: 160 - 132 * totals[key] / peak }));

  const cards = [
    { label: "Receipts collected", value: String(receiptsCollected), helper: "Uploaded receipts and sales invoices, including those awaiting review" },
    { label: "Money received", value: money(income, access.event.currency), helper: "Confirmed income recorded" },
    { label: "Money spent", value: money(expenses, access.event.currency), helper: "Expenses and reimbursements" },
    { label: "Matched records", value: `${reconciled} of ${records.length}`, helper: "Reconciled with actual payments" },
    { label: "Needs attention", value: String(evidencePending + removalPending), helper: `${evidencePending} evidence · ${removalPending} removal request` },
  ];

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <article key={card.label} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">{card.label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-950">{card.value}</p>
            <p className="mt-2 text-xs text-slate-500">{card.helper}</p>
          </article>
        ))}
      </section>

      <section aria-label="Confirmed finance charts" className="grid gap-5 lg:grid-cols-2">
        <article className="min-w-0 rounded-3xl bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold">Money in and out over time</h2>
          <p className="mt-1 text-sm text-slate-600">Confirmed amounts grouped by the date of each money record.</p>
          {timeline.length === 0 ? <p className="mt-4 text-sm text-slate-500">No confirmed money records yet.</p> : <>
            <p className="mt-4 text-sm"><span className="font-bold text-emerald-800">Money in (solid)</span> · <span className="font-bold text-amber-800">Money out (dashed)</span></p>
            <svg viewBox="0 0 570 195" role="img" aria-label="Line chart of confirmed daily money in and out" className="mt-2 w-full">
              {[28, 94, 160].map((y, i) => <g key={y}><path d={`M54 ${y}H540`} stroke="#cbd5e1" /><text x="49" y={y + 4} textAnchor="end" fontSize="10">{new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 }).format(peak / 100 * (1 - i / 2))}</text></g>)}
              {(["income", "out"] as const).map((key) => {
                const points = coords(key);
                const color = key === "income" ? "#047857" : "#92400e";
                return <g key={key}><polyline points={points.map(({ x, y }) => `${x},${y}`).join(" ")} fill="none" stroke={color} strokeWidth="3" strokeDasharray={key === "out" ? "7 5" : undefined}/>{points.map(({ x, y }, i) => <circle key={i} cx={x} cy={y} r="3.5" fill={color}><title>{timeline[i][0]}: {money(timeline[i][1][key] / 100, access.event.currency)}</title></circle>)}</g>;
              })}
              <text x="54" y="184" fontSize="13">{timeline[0][0]}</text>
              {timeline.length > 1 && <text x="540" y="184" textAnchor="end" fontSize="13">{timeline[timeline.length - 1][0]}</text>}
            </svg>
            <details className="mt-2 text-sm"><summary className="cursor-pointer font-semibold">View daily totals ({access.event.currency})</summary>
              <table className="mt-2 w-full text-left"><thead><tr><th>Date</th><th>Money in</th><th>Money out</th></tr></thead><tbody>{timeline.map(([day, totals]) => <tr key={day}><th scope="row" className="py-1 font-normal">{day}</th><td>{money(totals.income / 100, access.event.currency)}</td><td>{money(totals.out / 100, access.event.currency)}</td></tr>)}</tbody></table>
            </details>
          </>}
        </article>
        <article className="min-w-0 rounded-3xl bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold">Money out by category</h2>
          <p className="mt-1 text-sm text-slate-600">Confirmed expenses, refunds, and reimbursements, largest category first.</p>
          {spending.length === 0 ? <p className="mt-4 text-sm text-slate-500">No confirmed outflows yet.</p> : <ul className="mt-4 space-y-3">
            {spending.map(([category, cents]) => <li key={category}><div className="flex justify-between gap-2 text-sm"><span className="break-words font-semibold">{category}</span><span>{money(cents / 100, access.event.currency)}</span></div><div aria-hidden="true" className="mt-1 h-2.5 rounded-full bg-emerald-50"><div className="h-full rounded-full bg-emerald-700" style={{ width: `${cents / Math.max(1, spending[0][1]) * 100}%` }} /></div></li>)}
          </ul>}
        </article>
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-3xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold text-slate-950">What needs to happen next?</h2>
          <p className="mt-1 text-sm text-slate-600">A plain-language guide to keep the finance workflow moving.</p>
          <div className="mt-5 space-y-3">
            <Link href={`/app/activities/${activityId}/money`} className="flex items-center justify-between rounded-2xl border border-slate-200 p-4 transition hover:border-emerald-300 hover:bg-emerald-50">
              <div><p className="font-bold">Record money in or money out</p><p className="text-sm text-slate-500">Add an income, expense, refund, or adjustment.</p></div><span aria-hidden>→</span>
            </Link>
            <Link href={`/app/activities/${activityId}/payments`} className="flex items-center justify-between rounded-2xl border border-slate-200 p-4 transition hover:border-emerald-300 hover:bg-emerald-50">
              <div><p className="font-bold">Review proof and confirm payments</p><p className="text-sm text-slate-500">Evidence review never confirms a payment automatically.</p></div><span aria-hidden>→</span>
            </Link>
            <Link href={`/app/activities/${activityId}/reconciliation`} className="flex items-center justify-between rounded-2xl border border-slate-200 p-4 transition hover:border-emerald-300 hover:bg-emerald-50">
              <div><p className="font-bold">Match and verify records</p><p className="text-sm text-slate-500">Compare recorded entries with actual money received or spent.</p></div><span aria-hidden>→</span>
            </Link>
          </div>
        </div>

        <aside className="rounded-3xl bg-yellow-200 p-6 text-emerald-950 shadow-sm">
          <p className="text-sm font-bold uppercase tracking-[0.16em]">Activity progress</p>
          <p className="mt-3 text-4xl font-black">{reports > 0 ? "Report started" : "Getting ready"}</p>
          <p className="mt-3 text-sm leading-6">The liquidation report becomes the final summary after records are confirmed and reconciled.</p>
          <Link href={`/app/activities/${activityId}/liquidation`} className="mt-6 inline-flex rounded-full bg-emerald-950 px-5 py-3 text-sm font-bold text-white">View liquidation</Link>
        </aside>
      </section>
    </div>
  );
}
