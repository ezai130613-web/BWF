import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/rbac";
import { EditChiefGuestForm } from "@/components/admin/edit-chief-guest-form";
import { DeleteChiefGuestButton } from "@/components/admin/delete-chief-guest-button";
import { AdminPageIcon } from "@/components/admin/page-icon";

export default async function ChiefGuestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("chief_guests:manage");
  const { id } = await params;

  const [guest, chapters, members] = await Promise.all([
    db.chiefGuest.findUnique({ where: { id } }),
    db.chapter.findMany({ orderBy: { name: "asc" } }),
    db.member.findMany({
      // Active members, plus the current referrer even if they've since left (so saving doesn't silently drop them).
      where: { OR: [{ status: "ACTIVE" }, { referredChiefGuests: { some: { id } } }] },
      orderBy: { name: "asc" },
      select: { id: true, name: true, company: { select: { name: true } } },
    }),
  ]);
  if (!guest) notFound();

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />{guest.name}</h1>
          <p className="mt-1 text-sm text-neutral-600">{guest.company}</p>
        </div>
        <DeleteChiefGuestButton guestId={guest.id} />
      </div>

      <EditChiefGuestForm guest={guest} chapters={chapters} members={members.map((m) => ({ id: m.id, label: `${m.name} — ${m.company.name}` }))} />
    </div>
  );
}
