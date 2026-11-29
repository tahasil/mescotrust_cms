"use client";

import { Suspense, useCallback, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Tabs } from "antd";
import { ThemeAdminCard } from "@/styles/Theme";
import { useAdminAuth } from "@/components/admin/AdminAuthContext";
import { hasPermissionKey } from "@/lib/rbac/permissionUtils";
import AlumniMembersTab, { MEMBER_STATUS_FILTERS } from "@/components/admin/alumni/AlumniMembersTab";
import AlumniPostsTab, { POST_STATUS_FILTERS } from "@/components/admin/alumni/AlumniPostsTab";
import AlumniRepliesTab, { REPLY_STATUS_FILTERS } from "@/components/admin/alumni/AlumniRepliesTab";
import AlumniSettingsTab from "@/components/admin/alumni/AlumniSettingsTab";

// Dashboard and email links open a tab and filter directly, e.g.
// /admin/alumni?tab=members&status=pending, so both live in the URL.
const TAB_STATUSES = {
  members: MEMBER_STATUS_FILTERS,
  posts: POST_STATUS_FILTERS,
  replies: REPLY_STATUS_FILTERS,
};

function AlumniAdmin() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const auth = useAdminAuth();
  // The open tab renders its own page actions (Export, Refresh, New post) into
  // this element in the card header, since they depend on that tab's filters.
  const [headerActionsEl, setHeaderActionsEl] = useState(null);

  const can = useMemo(() => {
    const keys = auth?.permissionKeys || [];
    const has = (key) => hasPermissionKey(keys, key);
    return {
      create: has("alumni.create"),
      edit: has("alumni.edit"),
      delete: has("alumni.delete"),
      export: has("alumni.export_data"),
      settings: has("alumni.settings_access"),
    };
  }, [auth?.permissionKeys]);

  const tabKeys = can.settings ? ["members", "posts", "replies", "settings"] : ["members", "posts", "replies"];
  const requestedTab = searchParams.get("tab") || "members";
  const tab = tabKeys.includes(requestedTab) ? requestedTab : "members";
  const requestedStatus = searchParams.get("status") || "all";
  const status = (TAB_STATUSES[tab] || []).includes(requestedStatus) ? requestedStatus : "all";

  const updateUrl = useCallback(
    (nextTab, nextStatus) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextTab && nextTab !== "members") params.set("tab", nextTab);
      else params.delete("tab");
      if (nextStatus && nextStatus !== "all") params.set("status", nextStatus);
      else params.delete("status");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Each tab has its own statuses, so switching tabs clears the status filter.
  const handleTabChange = (nextTab) => updateUrl(nextTab, "all");
  const handleStatusChange = (nextStatus) => updateUrl(tab, nextStatus);

  const tabProps = { status, onStatusChange: handleStatusChange, can, headerActions: headerActionsEl };
  const items = [
    { key: "members", label: "Members", render: () => <AlumniMembersTab {...tabProps} /> },
    { key: "posts", label: "Posts", render: () => <AlumniPostsTab {...tabProps} /> },
    { key: "replies", label: "Replies", render: () => <AlumniRepliesTab {...tabProps} /> },
    ...(can.settings ? [{ key: "settings", label: "Settings", render: () => <AlumniSettingsTab can={can} /> }] : []),
  ].map((item) => ({
    key: item.key,
    label: item.label,
    // Only the open tab is mounted, so each tab loads fresh data when it's opened.
    children: item.key === tab ? item.render() : null,
  }));

  return (
    <div style={{ padding: "0 0 24px 0" }}>
      <ThemeAdminCard title="Alumni" extra={<div ref={setHeaderActionsEl} />}>
        <Tabs activeKey={tab} onChange={handleTabChange} items={items} />
      </ThemeAdminCard>
    </div>
  );
}

export default function AdminAlumniPage() {
  return (
    <Suspense fallback={null}>
      <AlumniAdmin />
    </Suspense>
  );
}
