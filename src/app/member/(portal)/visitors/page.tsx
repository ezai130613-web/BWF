import { UserPlus } from "lucide-react";
import { requireMemberProfile } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { RecordVisitorForm } from "@/components/member/record-visitor-form";
import { Card, DataTable, PageHeader, formatShortDate, tdClass } from "@/components/member/ui";

export default async function MemberVisitorsPage() {
  const { member } = await requireMemberProfile();

  const visitors = await db.memberVisitor.findMany({ where: { memberId: member.id }, orderBy: { metAt: "desc" } });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={UserPlus}
        title="Visitors"
        description="Prospective members you've invited — someone who could become a BWF member."
      />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-5">
        <div className="xl:col-span-3">
          <RecordVisitorForm />
        </div>
        <div className="xl:col-span-2">
          <Card title={`Visitors brought (${visitors.length})`} bodyClassName="px-5 pb-1 pt-0 sm:px-6">
            <DataTable head={["Name", "Company", "Phone", "Date"]} empty={visitors.length === 0 ? "No visitors recorded yet." : null}>
              {visitors.map((v) => (
                <tr key={v.id}>
                  <td className={`${tdClass} font-medium text-neutral-900`}>{v.name}</td>
                  <td className={`${tdClass} text-neutral-600`}>{v.companyName}</td>
                  <td className={`${tdClass} text-neutral-600`}>{v.phone}</td>
                  <td className={`${tdClass} whitespace-nowrap text-neutral-500`}>{formatShortDate(v.metAt)}</td>
                </tr>
              ))}
            </DataTable>
          </Card>
        </div>
      </div>
    </div>
  );
}
