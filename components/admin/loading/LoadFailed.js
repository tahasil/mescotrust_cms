"use client";

import { Button, Result } from "antd";

/**
 * Shown in place of an editor whose content couldn't be fetched. Never show the form instead: it would hold
 * the built-in values, they look like the saved ones, and Save would put them over the real content.
 */
export default function LoadFailed() {
  return (
    <div role="alert">
      <Result
        status="warning"
        title="This couldn't be loaded"
        subTitle="Nothing has been changed. Try again in a moment."
        extra={
          <Button type="primary" onClick={() => window.location.reload()}>
            Try again
          </Button>
        }
      />
    </div>
  );
}
