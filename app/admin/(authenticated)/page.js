import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDashboardData } from "@/lib/admin/dashboardData";
import { resolveAccessFromSession } from "@/lib/rbac/resolver";
import CommonDashboard from "@/components/admin/dashboard/CommonDashboard";

export default async function AdminDashboardPage() {
  const session = await getServerSession(authOptions);
  const sessionLike = {
    id: session?.user?.id,
    email: session?.user?.email,
    role: session?.user?.role,
    roleKey: session?.user?.roleKey || session?.user?.role,
    permissionVersion: session?.user?.permissionVersion || 1,
    sessionVersion: session?.user?.sessionVersion || 1,
    permissionKeys: session?.user?.permissionKeys || [],
  };
  const access = await resolveAccessFromSession(sessionLike);
  const data = await getDashboardData({ ...sessionLike, ...access });

  return <CommonDashboard data={data} />;
}
