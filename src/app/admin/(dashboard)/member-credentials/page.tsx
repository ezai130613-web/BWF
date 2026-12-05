import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { ReauthGuard } from "@/components/admin/reauth-guard";
import { MemberCredentialsPanel, type CredentialMemberRow } from "@/components/admin/member-credentials-panel";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";

export default async function MemberCredentialsPage({ searchParams }: { searchParams: Promise<{ chapterId?: string; q?: string }> }) {
  await requirePermission("users:manage");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);

  const [members, chapters] = await Promise.all([
    db.member.findMany({
      where: { status: "ACTIVE" },
      include: { chapter: true, category: true, user: true },
      orderBy: [{ chapter: { name: "asc" } }, { name: "asc" }],
    }),
    db.chapter.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const chapterId = chapters.some((c) => c.id === sp.chapterId) ? sp.chapterId! : "";

  const rows: CredentialMemberRow[] = members.map((m) => ({
    id: m.id,
    name: m.name,
    chapterId: m.chapterId,
    chapter: m.chapter.name,
    category: m.category.name,
    state: !m.user ? "NONE" : m.user.mustChangePassword ? "PENDING" : "ACTIVATED",
    username: m.user?.username ?? null,
    email: m.user?.email ?? null,
    issuedAt: m.user?.temporaryPasswordIssuedAt?.toISOString() ?? null,
  }));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Member Login Credentials</h1>
        </div>
        <ExportButton dataset="member-logins" label="Download login list" />
      </div>
      <ReauthGuard>
        <MemberCredentialsPanel rows={rows} chapters={chapters} chapterId={chapterId} q={q} />
      </ReauthGuard>
    </div>
  );
}
