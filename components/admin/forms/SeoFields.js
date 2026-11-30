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
 *
 * Pages also get, by opting in:
 *   <SeoFields showSocialImage googlePreview={{ path: "/about", pageTitle }} />
 * `showSocialImage` adds `metaImage` (only the Page schema stores it) and
 * `googlePreview` shows a plain-text search result preview under the fields.
 */

import { useEffect, useState } from "react";
import { Form, Input } from "antd";
import MediaPickerInput from "@/components/admin/media/MediaPickerInput";
import { validateMetaImage } from "@/lib/pageMeta";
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

/** Same check the server makes (lib/pageMeta.js), so the error shows on the field. */
const metaImageRule = {
  validator: (_, value) => {
    const result = validateMetaImage(value);
    return result.error ? Promise.reject(new Error(result.error)) : Promise.resolve();
  },
};

export function SocialShareImageField({
  name = "metaImage",
  label = "Social share image",
  extra = "Shown when the page is shared on WhatsApp, Facebook or LinkedIn. Best size 1200 × 630 px.",
  ...itemProps
}) {
  return (
    <Form.Item name={name} label={label} extra={extra} rules={[metaImageRule]} {...itemProps}>
      <MediaPickerInput placeholder="/media/..." uiVariant="stacked" showVariants={false} />
    </Form.Item>
  );
}

/**
 * Roughly how the page shows in Google: address, title, description. Reads
 * the meta fields of the surrounding form as they're typed. Plain text only.
 */
export function GoogleResultPreview({ path = "/", pageTitle = "" }) {
  const form = Form.useFormInstance();
  const metaTitle = Form.useWatch("metaTitle", form);
  const metaDescription = Form.useWatch("metaDescription", form);
  // The site address is only known in the browser; set after mount so the
  // server and browser render the same thing first.
  const [host, setHost] = useState("");
  useEffect(() => {
    const configured = String(process.env.NEXT_PUBLIC_SITE_URL || "").trim();
    try {
      setHost(new URL(configured || window.location.origin).host);
    } catch {
      setHost(window.location.host);
    }
  }, []);

  const title = String(metaTitle || "").trim() || String(pageTitle || "").trim() || "Page title";
  const description =
    String(metaDescription || "").trim() || "No description yet. Google will pick some text from the page.";
  const address = `${host}${path === "/" ? "" : path}`;

  return (
    <Form.Item
      label="Search result preview"
      extra="Google may shorten these or show other text from the page."
    >
      <div
        aria-label="Search result preview"
        style={{
          border: "1px solid #e8e8e8",
          borderRadius: 8,
          padding: "12px 14px",
          background: "#fff",
          fontFamily: "Arial, sans-serif",
          maxWidth: 600,
        }}
      >
        <div
          style={{
            fontSize: 12,
            color: "#4d5156",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {address || path}
        </div>
        <div
          style={{
            fontSize: 18,
            lineHeight: 1.3,
            color: "#1a0dab",
            margin: "2px 0 4px",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {title}
        </div>
        <div
          style={{
            fontSize: 13,
            lineHeight: 1.5,
            color: "#4d5156",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {description}
        </div>
      </div>
    </Form.Item>
  );
}

export default function SeoFields({
  titleProps,
  descriptionProps,
  keywordsProps,
  showSocialImage = false,
  socialImageProps,
  googlePreview = null,
}) {
  return (
    <>
      <MetaTitleField {...titleProps} />
      <MetaDescriptionField {...descriptionProps} />
      {googlePreview ? <GoogleResultPreview {...googlePreview} /> : null}
      <MetaKeywordsField {...keywordsProps} />
      {showSocialImage ? <SocialShareImageField {...socialImageProps} /> : null}
    </>
  );
}
