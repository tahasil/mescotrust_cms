"use client";

/**
 * Meta title / description / keywords fields with live character counters.
 *
 * Past the recommended length (60 title, 160 description) a yellow warning
 * shows under the field, but saving is still allowed. The input itself stops
 * at a looser hard cap (70 / 200) so a value can't grow far past what Google
 * shows. Existing longer values are kept as they are.
 *
 *   <SeoFields />                          // all three, stacked
 *   <MetaTitleField extra="..." />         // one at a time, e.g. inside <Col>
 *
 * Field names are `metaTitle`, `metaDescription`, `metaKeywords`, the same as
 * the page, blog and event editors already use.
 */

import { Form, Input } from "antd";
import {
  META_DESCRIPTION_MAX,
  META_DESCRIPTION_RECOMMENDED,
  META_KEYWORDS_MAX,
  META_TITLE_MAX,
  META_TITLE_RECOMMENDED,
} from "@/lib/admin/fieldLimits";

function softLimitRule(limit, what) {
  return {
    warningOnly: true,
    validator: (_, value) => {
      const length = String(value || "").length;
      if (length <= limit) return Promise.resolve();
      return Promise.reject(
        new Error(
          `${length} characters. Search engines usually cut ${what} off after about ${limit}, so keep the important words first.`,
        ),
      );
    },
  };
}

export function MetaTitleField({
  name = "metaTitle",
  label = "Meta title",
  extra = `Shown as the title in search results and social shares. Aim for ${META_TITLE_RECOMMENDED} characters or fewer.`,
  ...itemProps
}) {
  return (
    <Form.Item
      name={name}
      label={label}
      extra={extra}
      rules={[softLimitRule(META_TITLE_RECOMMENDED, "titles")]}
      {...itemProps}
    >
      <Input showCount maxLength={META_TITLE_MAX} />
    </Form.Item>
  );
}

export function MetaDescriptionField({
  name = "metaDescription",
  label = "Meta description",
  extra = `Shown under the title in search results and social shares. Aim for ${META_DESCRIPTION_RECOMMENDED} characters or fewer.`,
  rows = 3,
  ...itemProps
}) {
  return (
    <Form.Item
      name={name}
      label={label}
      extra={extra}
      rules={[softLimitRule(META_DESCRIPTION_RECOMMENDED, "descriptions")]}
      {...itemProps}
    >
      <Input.TextArea rows={rows} showCount maxLength={META_DESCRIPTION_MAX} />
    </Form.Item>
  );
}

export function MetaKeywordsField({
  name = "metaKeywords",
  label = "Meta keywords",
  extra = "Comma separated. Example: education, scholarship, ngo",
  ...itemProps
}) {
  return (
    <Form.Item name={name} label={label} extra={extra} {...itemProps}>
      <Input maxLength={META_KEYWORDS_MAX} />
    </Form.Item>
  );
}

export default function SeoFields({ titleProps, descriptionProps, keywordsProps }) {
  return (
    <>
      <MetaTitleField {...titleProps} />
      <MetaDescriptionField {...descriptionProps} />
      <MetaKeywordsField {...keywordsProps} />
    </>
  );
}
