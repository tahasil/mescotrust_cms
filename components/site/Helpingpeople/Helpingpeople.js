"use client";

import {
  FullWidthBackground,
  getColor,
  PageContainer,
} from "@/styles/Theme";
import SafeHtml from "@/components/cms/SafeHtml";
import { renderHighlightedTitle } from "@/components/site/HighlightedTitle";
import { getTitleAlign, getTitleAlignStyles, getSubtitleAlignStyles, getHeaderAlignStyles, getParagraphAlign } from "@/components/site/titleUtils";

function normalizeDescriptionHtml(value) {
  if (value == null) return "";
  return String(value)
    .replace(/&amp;nbsp;|&nbsp;|&#160;|&#x0*a0;/gi, " ")
    .replace(/\u00a0/g, " ")
    .trim();
}

/**
 * Site component: Helpingpeople (Helping People).
 * Two-column layout: title + paragraph on left, image on right.
 * Uses "aboutUs" className on FullWidthBackground for dark bg.
 */
export default function Helpingpeople(props) {
  const titleAlign = getTitleAlign(props, "left", "helpingpeople");
  const paragraphAlign = getParagraphAlign(props, "left", "helpingpeople");
  const subTitle = (props?.helpingpeopleSubTitle ?? props?.subTitle ?? "").toString().trim();
  const mainTitle = (
    props?.helpingpeopleMainTitle ??
    props?.mainTitle ??
    "Helping people live better tomorrow"
  )
    .toString()
    .trim();
  const paragraph = normalizeDescriptionHtml(props?.helpingpeopleParagraph ?? props?.paragraph);
  const imageDesktop = (
    props?.helpingpeopleImageDesktop ??
    props?.helpingpeopleImageUrl ??
    "/images/about-mesco-3.png"
  )
    .toString()
    .trim();
  const imageMobile = (props?.helpingpeopleImageMobile ?? "")
    .toString()
    .trim();
  // The sample description stays behind when the section is used for something else (Clinics).
  const savedAlt = (props?.helpingpeopleImageAlt ?? "Helping people")
    .toString()
    .trim();
  const imageAlt = savedAlt === "Helping people" ? mainTitle.replace(/\*/g, "") : savedAlt;
  const imagePosition =
    (props?.helpingpeopleImagePosition ?? "right").toString().toLowerCase() ===
    "left"
      ? "left"
      : "right";

  const titleColorKey = (props?.helpingpeopleTitleColorKey ?? "")
    .toString()
    .trim();
  const titleColor = titleColorKey ? getColor(titleColorKey) : undefined;
  const textColorKey = (props?.helpingpeopleTextColorKey ?? "")
    .toString()
    .trim();
  const textColor = textColorKey ? getColor(textColorKey) : undefined;
  const subTitleColorKey = (props?.helpingpeopleSubTitleColorKey ?? "").toString().trim();
  const subTitleColor = subTitleColorKey ? getColor(subTitleColorKey) : getColor("primary");

  const PREFIX = "helpingpeople";

  // Section background
  const sectionBgType = (
    props?.[PREFIX + "SectionBgType"] ?? "default"
  ).toString();
  const sectionBgImage = (props?.[PREFIX + "SectionBgImage"] ?? "")
    .toString()
    .trim();
  const sectionBgColorKey = (props?.[PREFIX + "SectionBgColorKey"] ?? "")
    .toString()
    .trim();
  const sectionBgClassName =
    sectionBgType === "default" ? "defaultBackground" : undefined;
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
    props?.[PREFIX + "SectionPaddingTop"] != null
      ? Number(props[PREFIX + "SectionPaddingTop"])
      : null;
  const sectionPaddingBottom =
    props?.[PREFIX + "SectionPaddingBottom"] != null
      ? Number(props[PREFIX + "SectionPaddingBottom"])
      : null;
  const sectionMarginTop =
    props?.[PREFIX + "SectionMarginTop"] != null
      ? Number(props[PREFIX + "SectionMarginTop"])
      : null;
  const sectionMarginBottom =
    props?.[PREFIX + "SectionMarginBottom"] != null
      ? Number(props[PREFIX + "SectionMarginBottom"])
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

  // Page container background
  const pageContainerBgType = (
    props?.[PREFIX + "PageContainerBgType"] ?? "default"
  ).toString();
  const pageContainerBgImage = (props?.[PREFIX + "PageContainerBgImage"] ?? "")
    .toString()
    .trim();
  const pageContainerBgColorKey = (
    props?.[PREFIX + "PageContainerBgColorKey"] ?? ""
  )
    .toString()
    .trim();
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
    props?.[PREFIX + "PageContainerPaddingTop"] != null
      ? Number(props[PREFIX + "PageContainerPaddingTop"])
      : null;
  const containerPaddingRight =
    props?.[PREFIX + "PageContainerPaddingRight"] != null
      ? Number(props[PREFIX + "PageContainerPaddingRight"])
      : null;
  const containerPaddingBottom =
    props?.[PREFIX + "PageContainerPaddingBottom"] != null
      ? Number(props[PREFIX + "PageContainerPaddingBottom"])
      : null;
  const containerPaddingLeft =
    props?.[PREFIX + "PageContainerPaddingLeft"] != null
      ? Number(props[PREFIX + "PageContainerPaddingLeft"])
      : null;
  const containerMarginTop =
    props?.[PREFIX + "PageContainerMarginTop"] != null
      ? Number(props[PREFIX + "PageContainerMarginTop"])
      : null;
  const containerMarginBottom =
    props?.[PREFIX + "PageContainerMarginBottom"] != null
      ? Number(props[PREFIX + "PageContainerMarginBottom"])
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

  return (
    <FullWidthBackground className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <PageContainer $managedStyle={pageContainerBgStyle}>
        <div className={`fable-section fable-scheme fable-about-people fable-helping-people is-image-${imagePosition}`}>
          <div>
            {subTitle ? <p className="fable-eyebrow" style={{ color: subTitleColor, ...getSubtitleAlignStyles(titleAlign) }}>{subTitle}</p> : null}
            <h2
              className="fable-heading"
              style={{
                ...(titleColor ? { color: titleColor } : {}),
                ...getTitleAlignStyles(titleAlign),
              }}
            >
              {renderHighlightedTitle(mainTitle, props)}
            </h2>
            {paragraph && (
              <div
                className="fable-prose"
                style={{
                  ...(textColor ? { color: textColor } : {}),
                  textAlign: paragraphAlign,
                }}
              >
                <SafeHtml html={paragraph} />
              </div>
            )}
          </div>
          <div className="fable-media">
            {imageDesktop || imageMobile ? (
              <picture>
                {imageMobile ? (
                  <source media="(max-width: 767px)" srcSet={imageMobile} />
                ) : null}
                <img
                  loading="lazy"
                  src={imageDesktop || imageMobile}
                  alt={imageAlt}
                />
              </picture>
            ) : (
              <div aria-hidden="true" />
            )}
          </div>
        </div>
      </PageContainer>
    </FullWidthBackground>
  );
}
