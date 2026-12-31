"use client";

import { useEffect, useState } from "react";
import { Spin } from "antd";
import LoadFailed from "@/components/admin/loading/LoadFailed";

/**
 * Shows a section's form only once the section's saved content can be fetched. The forms (EditForm.js) fetch it
 * themselves and fall back to their sample text when that fails, and Update would save the sample text.
 */
export default function SectionContentGate({ componentId, children }) {
  const [state, setState] = useState("loading");

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    Promise.all(
      ["/api/theme", `/api/theme/${encodeURIComponent(componentId)}`].map((url) =>
        fetch(url, { cache: "no-store" }).then((res) => {
          // 400: Header, Footer, Subscribe and two others have an address of their own.
          if (!res.ok && res.status !== 400) throw new Error(`${url} answered ${res.status}`);
        }),
      ),
    )
      .then(() => !cancelled && setState("ready"))
      .catch(() => !cancelled && setState("failed"));
    return () => {
      cancelled = true;
    };
  }, [componentId]);

  if (state === "failed") return <LoadFailed />;
  if (state === "loading") {
    return (
      <div style={{ padding: 48, textAlign: "center" }}>
        <Spin />
      </div>
    );
  }
  return children;
}
