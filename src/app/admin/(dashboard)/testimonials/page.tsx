import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { CreateTestimonialForm } from "@/components/admin/create-testimonial-form";
import { setTestimonialStatus, toggleTestimonialFeatured } from "./actions";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";
import { ListFilterForm } from "@/components/admin/list-filter-form";
import type { TestimonialStatus } from "@/generated/prisma/client";

const STATUS_STYLES: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-700",
  APPROVED: "bg-emerald-50 text-emerald-700",
  REJECTED: "bg-red-50 text-red-700",
};

export default async function TestimonialsPage({
  searchParams,
}: {
  searchParams: Promise<{ chapterId?: string; status?: string; q?: string }>;
}) {
  await requirePermission("testimonials:manage");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const status = sp.status && sp.status in STATUS_STYLES ? sp.status : "";

  const chapters = await db.chapter.findMany({ orderBy: { name: "asc" } });
  const chapterId = chapters.some((c) => c.id === sp.chapterId) ? sp.chapterId! : "";
  const [testimonials, members] = await Promise.all([
    db.testimonial.findMany({
      where: {
        ...(chapterId ? { chapterId } : {}),
        ...(status ? { status: status as TestimonialStatus } : {}),
        ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { company: { contains: q, mode: "insensitive" } }, { content: { contains: q, mode: "insensitive" } }] } : {}),
      },
      include: { chapter: true },
      orderBy: { createdAt: "desc" },
    }),
    db.member.findMany({
      where: { status: "ACTIVE" },
      include: { company: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const pending = testimonials.filter((t) => t.status === "PENDING");
  const rest = testimonials.filter((t) => t.status !== "PENDING");

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Testimonials</h1>
        </div>
        <ExportButton dataset="testimonials" />
      </div>

      <ListFilterForm
        resetHref="/admin/testimonials"
        fields={[
          { kind: "select", name: "chapterId", label: "Chapter", value: chapterId, allLabel: "All chapters", options: chapters.map((c) => ({ value: c.id, label: c.name })) },
          { kind: "select", name: "status", label: "Status", value: status, allLabel: "All statuses", options: Object.keys(STATUS_STYLES).map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() })) },
          { kind: "search", name: "q", label: "Search", value: q, placeholder: "Name, company or text" },
        ]}
      />

      {pending.length > 0 ? (
        <div>
          <h2 className="text-sm font-semibold text-neutral-900">Pending review ({pending.length})</h2>
          <div className="mt-3 flex flex-col gap-3">
            {pending.map((t) => (
              <div key={t.id} className="rounded-lg border border-amber-200 bg-amber-50/40 p-4">
                <p className="text-sm text-neutral-900">
                  {t.name} {t.company ? `· ${t.company}` : ""} {t.chapter ? `· ${t.chapter.name}` : ""}
                </p>
                <p className="mt-2 text-sm text-neutral-700">&ldquo;{t.content}&rdquo;</p>
                <p className="mt-1 text-xs text-neutral-500">Consent given: {t.consent ? "Yes" : "No"}</p>
                <div className="mt-3 flex gap-4">
                  <form action={setTestimonialStatus.bind(null, t.id, "APPROVED")}>
                    <button type="submit" className="text-sm font-medium text-emerald-700 hover:text-emerald-900">
                      Approve
                    </button>
                  </form>
                  <form action={setTestimonialStatus.bind(null, t.id, "REJECTED")}>
                    <button type="submit" className="text-sm text-red-600 hover:text-red-800">
                      Reject
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Featured</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rest.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-3 text-neutral-900">{t.name}</td>
                <td className="px-4 py-3 text-neutral-600">{t.type}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[t.status]}`}>{t.status}</span>
                </td>
                <td className="px-4 py-3 text-neutral-600">{t.featured ? "Yes" : "—"}</td>
                <td className="px-4 py-3 text-right">
                  {t.status === "APPROVED" ? (
                    <form action={toggleTestimonialFeatured.bind(null, t.id)}>
                      <button type="submit" className="text-sm text-neutral-500 hover:text-emerald-800">
                        {t.featured ? "Unfeature" : "Feature"}
                      </button>
                    </form>
                  ) : null}
                </td>
              </tr>
            ))}
            {rest.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-neutral-400">
                  Nothing here yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <CreateTestimonialForm chapters={chapters} members={members} />
    </div>
  );
}
