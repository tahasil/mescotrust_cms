"use client";

import { useEffect, useMemo, useState } from "react";
import { Col, Row } from "antd";
import FormEmbed from "@/components/site/FormEmbed/FormEmbed";
import TeamEmbed from "@/components/site/TeamEmbed/TeamEmbed";
import TestimonialEmbed from "@/components/site/TestimonialEmbed/TestimonialEmbed";
import * as PublicSiteComponents from "@/components/site/publicComponents";
import { SITE_COMPONENT_IDS } from "@/lib/siteComponentRegistry";
import { renderHighlightedTitle } from "@/components/site/HighlightedTitle";
import {
  getTitleAlign,
  getTitleAlignStyles,
  getSubtitleAlignStyles,
  getHeaderAlignStyles,
} from "@/components/site/titleUtils";
import {
  buildShortcodeFromSelection,
  faqCategoryFromShortcode,
  findComponentIdByShortcodeValue,
  getShortcodeTextFromProps,
  isFaqShortcodeValue,
  normalizeShortcodeText,
  parseShortcodeInput,
} from "@/lib/shortcode";
import {
  FullWidthBackground,
  getColor,
  MainTitle,
  PageContainer,
  SubTitle,
} from "@/styles/Theme";

const API_PATH_BY_COMPONENT_ID = {
  HomeHero: "/api/theme/home-hero",
  Marquee: "/api/theme/marquee",
  Subscribe: "/api/theme/subscribe",
};

const PASSTHROUGH_COMPONENT_SHORTCODES = new Set([
  "Testimonials",
  "HomeSlider",
  "EventsSlider",
  "CommitteeMembers",
  "TeamEmbed",
  "Faqs",
]);

function sanitizePayload(data) {
  if (!data || typeof data !== "object") return {};
  const payload = { ...data };
  delete payload.themePalette;
  delete payload.colors;
  return payload;
}

function getThemeApiPath(componentId) {
  return (
    API_PATH_BY_COMPONENT_ID[componentId] ||
    `/api/theme/${encodeURIComponent(componentId)}`
  );
}

async function fetchComponentProps(componentId) {
  const response = await fetch(getThemeApiPath(componentId), {
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `Failed to load ${componentId} settings`);
  }
  return sanitizePayload(data);
}

/**
 * Site component: ShortCode (Short Code).
 * Supports a single shortcode format: [shortcode="Target"].
 * Target dynamically resolves to:
 * 1. FAQ shortcodes: [shortcode="faqs"] or [shortcode="faqs:CategoryName"]
 * 2. Site component IDs: [shortcode="Subscribe"] or [shortcode="Faqs"]
 * 3. Dynamic galleries: [shortcode="gallery-slug"]
 * 4. Team records: [shortcode="team-slug"]
 * 5. Forms: [shortcode="form-shortcode"]
 */
export default function ShortCode(props) {
  const mainTitle = (props?.mainTitle ?? "Section Title").toString().trim();
  const titleAlign = getTitleAlign(props, "left", "shortCode");
  const subTitle = (props?.subTitle ?? "Subtitle").toString().trim();

  const titleEnabled = !(
    props?.shortCodeTitleEnabled === false ||
    props?.shortCodeTitleEnabled === "false" ||
    props?.titleEnabled === false ||
    props?.titleEnabled === "false" ||
    props?.faqsTitleEnabled === false ||
    props?.faqsTitleEnabled === "false"
  );

  const subTitleEnabled = !(
    props?.shortCodeSubTitleEnabled === false ||
    props?.shortCodeSubTitleEnabled === "false" ||
    props?.subTitleEnabled === false ||
    props?.subTitleEnabled === "false" ||
    props?.faqsSubTitleEnabled === false ||
    props?.faqsSubTitleEnabled === "false"
  );

  const mainTitleColorKey = (
    props?.shortCodeMainTitleColorKey ?? props?.titleColorKey ?? ""
  )
    .toString()
    .trim();
  const subTitleColorKey = (props?.shortCodeSubTitleColorKey ?? "")
    .toString()
    .trim();
  const cardBgColorKey = (props?.shortCodeCardBgColorKey ?? "")
    .toString()
    .trim();
  const cardTextColorKey = (props?.shortCodeCardTextColorKey ?? "")
    .toString()
    .trim();
  const cardBorderColorKey = (props?.shortCodeCardBorderColorKey ?? "")
    .toString()
    .trim();

  const mainTitleColor = mainTitleColorKey
    ? getColor(mainTitleColorKey)
    : getColor("primary");
  const subTitleColor = subTitleColorKey ? getColor(subTitleColorKey) : undefined;
  const cardBgColor = cardBgColorKey ? getColor(cardBgColorKey) : "transparent";
  const cardTextColor = cardTextColorKey ? getColor(cardTextColorKey) : undefined;
  const cardBorderColor = cardBorderColorKey ? getColor(cardBorderColorKey) : "";

  const sectionBgType = (props?.shortCodeSectionBgType ?? "default").toString();
  const sectionBgImage = (props?.shortCodeSectionBgImage ?? "").toString().trim();
  const sectionBgColorKey = (props?.shortCodeSectionBgColorKey ?? "").toString().trim();
  const sectionBgClassName = sectionBgType === "default" ? "defaultBackground" : undefined;
  const sectionBgStyleBase =
    sectionBgType === "image" && sectionBgImage
      ? {
          backgroundImage: `url(${sectionBgImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center center",
          backgroundRepeat: "no-repeat",
        }
      : sectionBgType === "color" && sectionBgColorKey
        ? {
            backgroundColor: getColor(sectionBgColorKey),
            backgroundImage: "none",
          }
        : undefined;
  const sectionPaddingTop =
    props?.shortCodeSectionPaddingTop != null
      ? Number(props.shortCodeSectionPaddingTop)
      : null;
  const sectionPaddingBottom =
    props?.shortCodeSectionPaddingBottom != null
      ? Number(props.shortCodeSectionPaddingBottom)
      : null;
  const sectionMarginTop =
    props?.shortCodeSectionMarginTop != null
      ? Number(props.shortCodeSectionMarginTop)
      : null;
  const sectionMarginBottom =
    props?.shortCodeSectionMarginBottom != null
      ? Number(props.shortCodeSectionMarginBottom)
      : null;
  const sectionBgStyle =
    sectionBgStyleBase ||
    sectionPaddingTop != null ||
    sectionPaddingBottom != null ||
    sectionMarginTop != null ||
    sectionMarginBottom != null
      ? {
          ...(sectionBgStyleBase || {}),
          ...(sectionPaddingTop != null && sectionPaddingTop >= 0
            ? { paddingTop: `${sectionPaddingTop}px` }
            : {}),
          ...(sectionPaddingBottom != null && sectionPaddingBottom >= 0
            ? { paddingBottom: `${sectionPaddingBottom}px` }
            : {}),
          ...(sectionMarginTop != null && sectionMarginTop >= 0
            ? { marginTop: `${sectionMarginTop}px` }
            : {}),
          ...(sectionMarginBottom != null && sectionMarginBottom >= 0
            ? { marginBottom: `${sectionMarginBottom}px` }
            : {}),
        }
      : undefined;

  const pageContainerBgType = (props?.shortCodePageContainerBgType ?? "default").toString();
  const pageContainerBgImage = (props?.shortCodePageContainerBgImage ?? "").toString().trim();
  const pageContainerBgColorKey = (props?.shortCodePageContainerBgColorKey ?? "").toString().trim();
  const pageContainerBgStyleBase =
    pageContainerBgType === "image" && pageContainerBgImage
      ? {
          backgroundImage: `url(${pageContainerBgImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }
      : pageContainerBgType === "color" && pageContainerBgColorKey
        ? {
            backgroundColor: getColor(pageContainerBgColorKey),
            backgroundImage: "none",
          }
        : undefined;
  const containerPaddingTop =
    props?.shortCodePageContainerPaddingTop != null
      ? Number(props.shortCodePageContainerPaddingTop)
      : null;
  const containerPaddingRight =
    props?.shortCodePageContainerPaddingRight != null
      ? Number(props.shortCodePageContainerPaddingRight)
      : null;
  const containerPaddingBottom =
    props?.shortCodePageContainerPaddingBottom != null
      ? Number(props.shortCodePageContainerPaddingBottom)
      : null;
  const containerPaddingLeft =
    props?.shortCodePageContainerPaddingLeft != null
      ? Number(props.shortCodePageContainerPaddingLeft)
      : null;
  const containerMarginTop =
    props?.shortCodePageContainerMarginTop != null
      ? Number(props.shortCodePageContainerMarginTop)
      : null;
  const containerMarginBottom =
    props?.shortCodePageContainerMarginBottom != null
      ? Number(props.shortCodePageContainerMarginBottom)
      : null;
  const pageContainerBgStyle =
    pageContainerBgStyleBase ||
    containerPaddingTop != null ||
    containerPaddingRight != null ||
    containerPaddingBottom != null ||
    containerPaddingLeft != null ||
    containerMarginTop != null ||
    containerMarginBottom != null
      ? {
          ...(pageContainerBgStyleBase || {}),
          ...(containerPaddingTop != null && containerPaddingTop >= 0
            ? { paddingTop: `${containerPaddingTop}px` }
            : {}),
          ...(containerPaddingRight != null && containerPaddingRight >= 0
            ? { paddingRight: `${containerPaddingRight}px` }
            : {}),
          ...(containerPaddingBottom != null && containerPaddingBottom >= 0
            ? { paddingBottom: `${containerPaddingBottom}px` }
            : {}),
          ...(containerPaddingLeft != null && containerPaddingLeft >= 0
            ? { paddingLeft: `${containerPaddingLeft}px` }
            : {}),
          ...(containerMarginTop != null && containerMarginTop >= 0
            ? { marginTop: `${containerMarginTop}px` }
            : {}),
          ...(containerMarginBottom != null && containerMarginBottom >= 0
            ? { marginBottom: `${containerMarginBottom}px` }
            : {}),
        }
      : undefined;

  const shortcodeText = useMemo(() => getShortcodeTextFromProps(props), [props]);
  const parsedShortcode = useMemo(
    () => parseShortcodeInput(shortcodeText),
    [shortcodeText],
  );
  const shortcodeValue = normalizeShortcodeText(parsedShortcode?.targetKey);
  const isFaqShortcode = useMemo(
    () => isFaqShortcodeValue(shortcodeValue),
    [shortcodeValue],
  );

  // Server-rendered targets (see lib/shortcodeServerProps.js) let this component
  // render in the SSR HTML instead of waiting for a client-side fetch.
  const serverTargetComponentId = normalizeShortcodeText(
    props?._shortcodeTargetComponentId,
  );
  const serverModuleProps =
    props?._shortcodeModuleProps && typeof props._shortcodeModuleProps === "object"
      ? props._shortcodeModuleProps
      : null;
  const resolvedComponentId = useMemo(
    () =>
      serverTargetComponentId ||
      findComponentIdByShortcodeValue(shortcodeValue, SITE_COMPONENT_IDS),
    [serverTargetComponentId, shortcodeValue],
  );
  const isSubscribeShortcode = resolvedComponentId === "Subscribe";
  const isPassthroughShortcode = PASSTHROUGH_COMPONENT_SHORTCODES.has(
    resolvedComponentId,
  );

  // Set on the server when the shortcode is a gallery / team / testimonial, so
  // only that one API is asked instead of probing all three in turn.
  const dynamicKind = ["gallery", "team", "testimonial"].includes(props?._shortcodeDynamicKind)
    ? props._shortcodeDynamicKind
    : "";
  // Testimonial group and pool loaded on the server (lib/serverBlockData.js):
  // render straight away, no fetch, no late jump (BRD gap 15).
  const serverTestimonial =
    dynamicKind === "testimonial" && props?._shortcodeTestimonial && typeof props._shortcodeTestimonial === "object"
      ? props._shortcodeTestimonial
      : null;
  const serverTestimonialItems = Array.isArray(props?._shortcodeTestimonialItems)
    ? props._shortcodeTestimonialItems
    : null;
  // The same for a team, so the people's names are in the first HTML.
  const serverTeam =
    dynamicKind === "team" && props?._shortcodeTeam && typeof props._shortcodeTeam === "object"
      ? props._shortcodeTeam
      : null;

  // And a gallery, for its album and video titles.
  const serverGallery =
    dynamicKind === "gallery" && props?._shortcodeGallery && typeof props._shortcodeGallery === "object"
      ? props._shortcodeGallery
      : null;

  const [moduleProps, setModuleProps] = useState(serverModuleProps || {});
  const [moduleLoading, setModuleLoading] = useState(false);
  const [moduleError, setModuleError] = useState("");
  const [loadedComponentId, setLoadedComponentId] = useState(serverTargetComponentId || "");
  const [galleryData, setGalleryData] = useState(serverGallery);
  const [teamData, setTeamData] = useState(serverTeam);
  const [testimonialData, setTestimonialData] = useState(serverTestimonial);
  // The gallery, team or testimonial group is a draft or archived: show nothing.
  const isHidden = props?._shortcodeDynamicKind === "hidden";
  // True while probing dynamic targets (gallery / team / testimonial) for this shortcode.
  const [resolvingDynamic, setResolvingDynamic] = useState(
    !isHidden && !serverTestimonial && !serverTeam && !serverGallery && !resolvedComponentId && Boolean(shortcodeValue) && !isFaqShortcode,
  );

  useEffect(() => {
    if (isHidden) return undefined;
    let cancelled = false;

    const tryKind = (kind) => !dynamicKind || dynamicKind === kind;

    async function loadComponentProps() {
      if (isFaqShortcode) {
        setResolvingDynamic(false);
        setGalleryData(null);
        setTeamData(null);
        setTestimonialData(null);
        return;
      }

      if (!resolvedComponentId || resolvedComponentId === "ShortCode") {
        setModuleLoading(false);
        setModuleError("");
        setModuleProps({});
        setLoadedComponentId("");

        if (shortcodeValue && (serverTestimonial || serverTeam || serverGallery)) {
          setGalleryData(serverGallery);
          setTeamData(serverTeam);
          setTestimonialData(serverTestimonial);
          setResolvingDynamic(false);
          return;
        }

        if (shortcodeValue) {
          setResolvingDynamic(true);
          // 1. Check if shortcode resolves to a dynamic Gallery (Image or Video)
          if (tryKind("gallery")) try {
            const galleryRes = await fetch(
              `/api/public/galleries/${encodeURIComponent(shortcodeValue)}`,
              { cache: "no-store" },
            );
            if (galleryRes.ok && !cancelled) {
              const gData = await galleryRes.json();
              setGalleryData(gData);
              setTeamData(null);
              setTestimonialData(null);
              setResolvingDynamic(false);
              return;
            }
          } catch {
            // continue to team / testimonial / form fallback
          }

          if (cancelled) return;
          setGalleryData(null);

          // 2. Check if shortcode resolves to a team
          if (tryKind("team")) try {
            const res = await fetch(
              `/api/public/teams/${encodeURIComponent(shortcodeValue)}`,
              { cache: "no-store" },
            );
            if (res.ok && !cancelled) {
              const data = await res.json();
              setTeamData(data);
              setTestimonialData(null);
              setResolvingDynamic(false);
              return;
            }
          } catch {
            // continue to testimonial / form fallback
          }

          if (cancelled) return;
          setTeamData(null);

          // 3. Check if shortcode resolves to a testimonial group
          if (tryKind("testimonial")) try {
            const res = await fetch(
              `/api/public/testimonials/${encodeURIComponent(shortcodeValue)}`,
              { cache: "no-store" },
            );
            if (res.ok && !cancelled) {
              const data = await res.json();
              setTestimonialData(data);
              setResolvingDynamic(false);
              return;
            }
          } catch {
            // continue to form fallback
          }

          if (!cancelled) {
            setTestimonialData(null);
            setResolvingDynamic(false);
          }
        } else {
          setGalleryData(null);
          setTeamData(null);
          setTestimonialData(null);
          setResolvingDynamic(false);
        }
        return;
      }

      setResolvingDynamic(false);
      setGalleryData(null);
      setTeamData(null);
      setTestimonialData(null);

      // Props resolved on the server: render immediately, no client fetch needed.
      if (serverModuleProps && serverTargetComponentId === resolvedComponentId) {
        setModuleProps(serverModuleProps);
        setLoadedComponentId(resolvedComponentId);
        setModuleLoading(false);
        setModuleError("");
        return;
      }

      setModuleLoading(true);
      setModuleError("");
      try {
        const payload = await fetchComponentProps(resolvedComponentId);
        if (!cancelled) setModuleProps(payload);
      } catch (err) {
        if (!cancelled) {
          setModuleProps({});
          setModuleError(err?.message || "Failed to load shortcode target");
        }
      } finally {
        if (!cancelled) {
          setModuleLoading(false);
          setLoadedComponentId(resolvedComponentId);
        }
      }
    }

    loadComponentProps();
    return () => {
      cancelled = true;
    };
  }, [resolvedComponentId, shortcodeValue, serverModuleProps, serverTargetComponentId, isFaqShortcode, dynamicKind, isHidden, serverTestimonial, serverTeam, serverGallery]);

  const isGalleryShortcode = Boolean(galleryData);
  const isTeamShortcode = Boolean(teamData);

  // Stay blank while the gallery / team / testimonial probe is in flight, otherwise the
  // render falls through to the FormEmbed fallback and flashes a warning.
  if (isHidden || resolvingDynamic) return null;

  const renderShortcodeContent = () => {
    if (!shortcodeText) {
      return (
        <div style={{ color: "rgba(0,0,0,0.65)" }}>
          Add a shortcode in the editor.
        </div>
      );
    }

    if (!shortcodeValue) {
      return (
        <div style={{ color: "#b42318" }}>
          Invalid shortcode format. Use: [shortcode="ComponentName"]
        </div>
      );
    }

    if (resolvedComponentId === "ShortCode") {
      return (
        <div style={{ color: "#b42318" }}>
          ShortCode cannot render itself.
        </div>
      );
    }

    // Direct FAQ Shortcode handler
    if (isFaqShortcode) {
      const cat = faqCategoryFromShortcode(shortcodeValue);
      return (
        <PublicSiteComponents.Faqs
          categoryFilter={cat}
          {...props}
          titleEnabled={titleEnabled}
          subTitleEnabled={subTitleEnabled}
          faqsTitleEnabled={titleEnabled}
          faqsSubTitleEnabled={subTitleEnabled}
          shortCodeTitleEnabled={titleEnabled}
          shortCodeSubTitleEnabled={subTitleEnabled}
        />
      );
    }

    if (resolvedComponentId) {
      const ComponentToRender = PublicSiteComponents[resolvedComponentId];
      if (typeof ComponentToRender !== "function") {
        return (
          <div style={{ color: "#b42318" }}>
            Module renderer is not available.
          </div>
        );
      }

      return (
        <>
          {moduleError ? (
            <div style={{ color: "#b42318", marginBottom: 10 }}>
              {moduleError}
            </div>
          ) : null}
          <ComponentToRender
            {...props}
            {...moduleProps}
            {...(resolvedComponentId === "Subscribe" && props?.shortCodeSectionBgType === "image"
              ? { subscribeRenderVariant: "cta-band" }
              : {})}
          />
        </>
      );
    }

    if (galleryData) {
      if (galleryData.type === "video") {
        return <PublicSiteComponents.Videogallery {...props} {...galleryData} />;
      }
      return <PublicSiteComponents.PhotoGallery {...props} {...galleryData} />;
    }

    if (teamData) {
      return <TeamEmbed initialTeam={teamData} {...props} />;
    }

    if (testimonialData) {
      return (
        <TestimonialEmbed
          initialTestimonial={testimonialData}
          initialItems={serverTestimonialItems || undefined}
          {...props}
        />
      );
    }

    return <FormEmbed mode="shortcode" shortcode={shortcodeValue.toLowerCase()} />;
  };

  if (isSubscribeShortcode) {
    return renderShortcodeContent();
  }

  if (isPassthroughShortcode) {
    return renderShortcodeContent();
  }

  if (isFaqShortcode) {
    return renderShortcodeContent();
  }

  if (isGalleryShortcode) {
    return renderShortcodeContent();
  }

  if (isTeamShortcode) {
    return renderShortcodeContent();
  }

  if (testimonialData) {
    // Passthrough like TeamEmbed: TestimonialEmbed renders the section with its
    // own design (heading styles + spacing) and receives the block's title
    // config through props, so the "Enable title/subtitle" toggles keep working.
    return renderShortcodeContent();
  }

  return (
    <FullWidthBackground className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <PageContainer $managedStyle={pageContainerBgStyle}>
        {(subTitleEnabled && subTitle) || (titleEnabled && mainTitle) ? (
          <Row gutter={[16, 16]}>
            <Col span={24} className="mb-4" style={getHeaderAlignStyles(titleAlign)}>
              {subTitleEnabled && subTitle ? (
                <SubTitle color={subTitleColor} style={getSubtitleAlignStyles(titleAlign)}>{subTitle}</SubTitle>
              ) : null}
              {titleEnabled && mainTitle ? (
                <MainTitle color={mainTitleColor} style={getTitleAlignStyles(titleAlign)}>{renderHighlightedTitle(mainTitle, props)}</MainTitle>
              ) : null}
            </Col>
          </Row>
        ) : null}

        <Row gutter={[16, 16]}>
          <Col span={24}>
            <div
              style={{
                background: cardBgColor,
                ...(cardTextColor ? { color: cardTextColor } : {}),
                ...(cardBorderColor ? { border: `1px solid ${cardBorderColor}` } : {}),
                borderRadius: 14,
                padding: 16,
              }}
            >
              {renderShortcodeContent()}
            </div>
          </Col>
        </Row>
      </PageContainer>
    </FullWidthBackground>
  );
}
