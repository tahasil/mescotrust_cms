import Link from "next/link";
import { Alert, Button } from "antd";
import { ThemeAdminCard } from "@/styles/Theme";

export const metadata = { title: "Access denied" };

export default function AdminForbiddenPage() {
  return (
    <ThemeAdminCard title="Access denied">
      <Alert
        type="warning"
        showIcon
        message="You do not have permission to open this admin page."
        description="If you need it for your work, ask an administrator to change your role."
        style={{ marginBottom: 16 }}
      />
      <Link href="/admin">
        <Button type="primary">Back to dashboard</Button>
      </Link>
    </ThemeAdminCard>
  );
}
