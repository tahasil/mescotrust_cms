"use client";

import { message } from "antd";
import { showFirstError } from "@/components/admin/forms/saveFeedback";

const FIELDS = ".ant-form-item, .ant-collapse, input, textarea";

/**
 * Runs `update()` of the form in a side panel or window, for the button in its header or footer. That button is there
 * before the form has its content: until then the form shows only a spinner, all its values are empty, and
 * updating would save the section without its text and pictures. Returns false when it was too early.
 *
 * When the form refuses a field, it says which one and opens the group it's in: most forms leave that to the field,
 * and the groups are closed.
 */
export async function updateLoadedForm(event, formRef) {
  const body = event.currentTarget.closest(".ant-drawer, .ant-modal")?.querySelector(".ant-drawer-body, .ant-modal-body");
  if (!formRef.current?.update || (body && !body.querySelector(FIELDS))) {
    message.info(body?.querySelector(".ant-result") ? "Nothing to save: this couldn't be loaded." : "Still loading. Try again in a moment.");
    return false;
  }
  try {
    return await formRef.current.update();
  } finally {
    showFirstError(body);
  }
}
