import Link from "next/link";
import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { CreateChiefGuestForm } from "@/components/admin/create-chief-guest-form";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";
import { ListFilterForm } from "@/components/admin/list-filter-form";

export default async function ChiefGuestsPage({ searchParams }: { searchParams: Promise<{ chapterId?: string; q?: string }> }) {
  await requirePermission("chief_guests:manage");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);

  const chapters = await db.chapter.findMany({ orderBy: { name: "asc" } });
  const chapterId = chapters.some((c) => c.id === sp.chapterId) ? sp.chapterId! : "";
  const [guests, members] = await Promise.all([
    db.chiefGuest.findMany({
      where: {
        ...(chapterId ? { chapterId } : {}),
        ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { company: { contains: q, mode: "insensitive" } }] } : {}),
      },
      include: { chapter: true, referredByMember: { select: { name: true, company: { select: { name: true } } } } },
      orderBy: [{ displayOrder: "asc" }, { visitedAt: "desc" }, { createdAt: "desc" }],
    }),
    db.member.findMany({
      where: { status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, company: { select: { name: true } } },
    }),
  ]);
  const referrerOptions = members.map((m) => ({ id: m.id, label: `${m.name} — ${m.company.name}` }));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Chief Guests</h1>
        </div>
        <ExportButton dataset="chief-guests" />
      </div>

      <ListFilterForm
        resetHref="/admin/chief-guests"
        fields={[
          { kind: "select", name: "chapterId", label: "Chapter", value: chapterId, allLabel: "All chapters", options: chapters.map((c) => ({ value: c.id, label: c.name })) },
          { kind: "search", name: "q", label: "Search", value: q, placeholder: "Name or company" },
        ]}
      />

      <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Company</th>
              <th className="px-4 py-3 font-medium">Chapter</th>
              <th className="px-4 py-3 font-medium">Referred by</th>
              <th className="px-4 py-3 font-medium">Date visited</th>
              <th className="px-4 py-3 font-medium">Order</th>
              <th className="px-4 py-3 font-medium">Homepage</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {guests.map((g) => (
              <tr key={g.id}>
                <td className="px-4 py-3 text-neutral-900">{g.name}</td>
                <td className="px-4 py-3 text-neutral-600">{g.company}</td>
                <td className="px-4 py-3 text-neutral-600">{g.chapter?.name ?? "—"}</td>
                <td className="px-4 py-3 text-neutral-600">
                  {g.referredByMember ? `${g.referredByMember.name}, ${g.referredByMember.company.name}` : "—"}
                </td>
                <td className="px-4 py-3 text-neutral-600">{g.visitedAt ? g.visitedAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "—"}</td>
                <td className="px-4 py-3 text-neutral-600">{g.displayOrder ?? "—"}</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      g.isPublished ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"
                    }`}
                  >
                    {g.isPublished ? "Published" : "Hidden"}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/admin/chief-guests/${g.id}`} className="text-sm text-neutral-500 hover:text-emerald-800">
                    Edit →
                  </Link>
                </td>
              </tr>
            ))}
            {guests.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-neutral-400">
                  No Chief Guests added yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <CreateChiefGuestForm chapters={chapters} members={referrerOptions} />
    </div>
  );
}
