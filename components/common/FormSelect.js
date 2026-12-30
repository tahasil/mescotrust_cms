"use client";

import { useEffect, useRef } from "react";
import { Select } from "antd";

/**
 * antd Select for a public form. Form.Item puts aria-required and aria-invalid
 * on both the inner combobox, where they belong, and the plain div around it,
 * where they aren't allowed. This takes them off the div.
 */
export default function FormSelect(props) {
  const ref = useRef(null);

  useEffect(() => {
    const root = ref.current?.nativeElement;
    root?.removeAttribute("aria-required");
    root?.removeAttribute("aria-invalid");
  });

  return <Select ref={ref} {...props} />;
}
