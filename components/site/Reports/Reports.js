"use client";

import { Row, Col } from "antd";
import styled from "styled-components";
import {
  FullWidthBackground,
  getColor,
  getSmallButtonFill,
  PageContainer,
  SubTitle,
} from "@/styles/Theme";
import { renderHighlightedTitle } from "@/components/site/HighlightedTitle";
import { getTitleAlign, getTitleAlignStyles, getSubtitleAlignStyles, getHeaderAlignStyles } from "@/components/site/titleUtils";
import {
  isPdfDocumentUrl,
  normalizePdfTarget,
  usePdfViewerModal,
} from "@/components/site/shared/PdfViewerModal";

/* ── Styled Components (same hover effect as InMedia) ── */
const ReportsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(var(--reports-cols-desktop, 3), minmax(0, 1fr));
  gap: var(--reports-grid-gap, 24px);
  width: 100%;

  @media (max-width: 1200px) {
    grid-template-columns: repeat(var(--reports-cols-laptop, 3), minmax(0, 1fr));
  }
  @media (max-width: 992px) {
    grid-template-columns: repeat(var(--reports-cols-tablet, 2), minmax(0, 1fr));
  }
  @media (max-width: 576px) {
    grid-template-columns: repeat(var(--reports-cols-mobile, 1), minmax(0, 1fr));
  }
`;

const CardWrapper = styled.div`
  position: relative;
  width: 100%;
  height: auto;
  border-radius: 20px;
  overflow: hidden;
  z-index: 0;
  &:hover {
    z-index: 2;
    box-shadow: 0 12px 30px color-mix(in srgb, var(--reports-card-shadow) 18%, transparent);
  }
`;

const ReportCard = styled.div`
  width: 100%;
  height: auto;
  border: 1px solid var(--reports-card-border);
  border-radius: 20px;
  overflow: hidden;
  transition: transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  background: var(--reports-card-bg);
  padding: 0;
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s, border-color 0.3s;
  &:hover {
    transform: translateY(-5px);
    border-color: var(--reports-card-border);
    box-shadow: 0 26px 54px color-mix(in srgb, var(--reports-card-shadow) 18%, transparent);
  }
  .card-wrapper:hover & {
    border-color: var(--reports-card-border);
  }
  .imageWrapper {
    width: 100%;
    height: auto;
    aspect-ratio: auto;
    overflow: hidden;
    border-radius: 0;
    background: var(--reports-card-bg);

    picture,
    img {
      width: 100%;
      height: auto;
      display: block;
    }

    img {
      max-width: 100%;
    }
  }

  &.mode-fit .imageWrapper {
    width: 100%;
    height: var(--reports-image-max-height, 260px);
    max-height: var(--reports-image-max-height, 260px);
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--reports-card-bg);
    padding: 10px 10px 0;

    picture {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    img {
      width: 100%;
      height: 100%;
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      object-position: center;
      display: block;
      margin: 0 auto;
    }
  }
`;

const CardBody = styled.div`
  padding: var(--reports-card-padding, clamp(20px, 2.2vw, 30px));
  text-align: start;
  .name {
    color: var(--reports-title);
    font-size: var(--reports-title-size, 16px);
    font-weight: 700;
    line-height: 1.4;
    margin-bottom: 8px;
    word-break: break-word;
    @media (max-width: 768px) {
      font-size: 14px;
    }
  }
  .description {
    margin: 0 0 8px;
    color: var(--reports-description);
    font-size: 14px;
    line-height: 1.55;
  }
  .tag {
    display: inline-block;
    background: rgba(0, 0, 0, 0.05);
    padding: 4px 12px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 400;
    line-height: 1.4;
    color: var(--reports-date);
  }
`;

const ProfileOverlay = styled.div`
  /* Touch / no-hover devices get the always-visible card action button instead. */
  display: none;
  position: absolute;
  inset: 0;
  border-radius: 24px;
  background: var(--reports-overlay);
  align-items: center;
  justify-content: center;
  transform: scale(0);
  opacity: 0;
  pointer-events: none;
  transform-origin: center center;
  transition:
    transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1),
    opacity 0.25s ease;
  z-index: 2;

  /* Hover-capable pointers (desktop) keep the reveal-on-hover behaviour. */
  @media (hover: hover) and (pointer: fine) {
    display: flex;

    .card-wrapper:hover &,
    .card-wrapper:focus-within:has(:focus-visible) & {
      transform: scale(1);
      opacity: 1;
      pointer-events: auto;
    }
  }
`;

const ViewBtn = styled.a`
  display: inline-block;
  padding: var(--reports-btn-padding, 8px 24px);
  font-size: var(--reports-btn-font-size, 14px);
  font-weight: 500;
  border-radius: 30px;
  border: 2px solid var(--reports-button-border);
  background: var(--reports-button-bg);
  color: var(--reports-button-text);
  font-family: inherit;
  cursor: pointer;
  text-decoration: none;
  opacity: 0;
  transform: scale(0.9);
  transition:
    opacity 0.3s ease 0.08s,
    transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) 0.08s,
    background 0.25s ease,
    border-color 0.25s ease,
    color 0.25s ease;
  .card-wrapper:hover &,
  .card-wrapper:focus-within:has(:focus-visible) & {
    opacity: 1;
    transform: scale(1);
  }
  &:hover,
  &:focus-visible {
    border-color: var(--reports-button-hover-border);
    background: var(--reports-button-hover-bg);
    color: var(--reports-button-hover-text);
  }
`;

/** Always-visible card action for touch / no-hover devices (mobile + tablet). */
const CardViewBtn = styled.a`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 40px;
  margin-top: 14px;
  padding: var(--reports-btn-padding, 10px 24px);
  font-size: var(--reports-btn-font-size, 14px);
  font-weight: 500;
  border-radius: 28px;
  border: 2px solid var(--reports-button-border);
  background: var(--reports-button-bg);
  color: var(--reports-button-text);
  font-family: inherit;
  cursor: pointer;
  text-decoration: none;
  transition:
    background 0.25s ease,
    border-color 0.25s ease,
    color 0.25s ease;

  &:hover,
  &:focus-visible {
    border-color: var(--reports-button-hover-border);
    background: var(--reports-button-hover-bg);
    color: var(--reports-button-hover-text);
  }

  /* Hover-capable pointers use the overlay button instead. */
  @media (hover: hover) and (pointer: fine) {
    display: none;
  }
`;

function color(value, fallback) {
  const key = value == null ? "" : String(value).trim();
  return key ? getColor(key) : fallback;
}

/**
 * Site component: Reports.
 * Same card UI + hover overlay as InMedia.
 * View button opens PDF in new tab.
 */
export default function Reports(props) {
  /* ── Title fields ── */
  const mainTitle = (props?.mainTitle ?? "Reports").toString().trim();
  const titleAlign = getTitleAlign(props, "left", "reports");
  const subTitle = (props?.subTitle ?? "").toString().trim();
  const titleEnabled = props?.reportsTitleEnabled !== false;
  const subTitleEnabled = props?.reportsSubTitleEnabled !== false;
  const titleColorKey = (props?.titleColorKey ?? "").toString().trim();
  const titleColor = titleColorKey
    ? getColor(titleColorKey)
    : getColor("primary");
  const subTitleColor = color(props?.reportsSubTitleColorKey, undefined);

  /* ── Image Display Mode & Max Height ── */
  const sectionDisplayMode = (
    props?.reportsImageDisplayMode ??
    props?.imageDisplayMode ??
    "compress"
  )
    .toString()
    .trim()
    .toLowerCase();

  const rawMaxHeight = (
    props?.reportsImageMaxHeight ??
    props?.imageMaxHeight ??
    ""
  )
    .toString()
    .trim();

  function formatMaxHeight(val) {
    if (!val) return "260px";
    const str = String(val).trim();
    if (/^\d+(\.\d+)?$/.test(str)) return `${str}px`;
    return str;
  }

  const resolvedMaxHeight = formatMaxHeight(rawMaxHeight);

  /* ── Items ── */
  const items = Array.isArray(props?.reportsItems) ? props.reportsItems : [];

  /* ── Columns per row (1 to 12) ── */
  const rawCols = props?.reportsColumns ?? props?.reportsColumnsDesktop ?? props?.columns;
  const parsedCols = Number(rawCols);
  const columnsDesktop = Number.isFinite(parsedCols)
    ? Math.min(12, Math.max(1, parsedCols))
    : 3;
  const columnsLaptop = Math.min(columnsDesktop, 6);
  const columnsTablet = Math.min(columnsDesktop, 3);
  const columnsMobile = 1;

  const gridGap =
    columnsDesktop >= 8 ? "12px" : columnsDesktop >= 6 ? "16px" : "24px";
  const cardPadding =
    columnsDesktop >= 8
      ? "10px 8px"
      : columnsDesktop >= 6
        ? "14px 10px"
        : columnsDesktop >= 4
          ? "16px 14px"
          : "clamp(20px, 2.2vw, 30px)";
  const titleSize =
    columnsDesktop >= 8
      ? "12px"
      : columnsDesktop >= 6
        ? "13px"
        : columnsDesktop >= 4
          ? "14px"
          : "16px";
  const btnPadding = columnsDesktop >= 6 ? "6px 12px" : "8px 24px";
  const btnFontSize = columnsDesktop >= 6 ? "12px" : "14px";

  /* ── Colors ── */
  const overlayText = color(props?.reportsOverlayTextColorKey, "#fff");
  const designStyle = {
    "--reports-cols-desktop": columnsDesktop,
    "--reports-cols-laptop": columnsLaptop,
    "--reports-cols-tablet": columnsTablet,
    "--reports-cols-mobile": columnsMobile,
    "--reports-grid-gap": gridGap,
    "--reports-card-padding": cardPadding,
    "--reports-title-size": titleSize,
    "--reports-btn-padding": btnPadding,
    "--reports-btn-font-size": btnFontSize,
    "--reports-image-max-height": resolvedMaxHeight,
    "--reports-card-bg": color(props?.reportsCardBgColorKey, "#fff"),
    "--reports-card-border": color(props?.reportsCardBorderColorKey, "rgba(0,0,0,0.1)"),
    "--reports-card-shadow": color(props?.reportsCardShadowColorKey, getColor("dark")),
    "--reports-title": color(props?.reportsNameColorKey, getColor("black")),
    "--reports-description": color(props?.reportsDescriptionColorKey, getColor("blackLight")),
    "--reports-date": color(props?.reportsDateColorKey, "rgba(0,0,0,0.65)"),
    "--reports-overlay": color(props?.reportsOverlayColorKey, "rgba(0,0,0,0.1)"),
    "--reports-overlay-text": overlayText,
    "--reports-button-bg": getSmallButtonFill(props?.reportsButtonBgColorKey || "primary"),
    "--reports-button-text": color(props?.reportsButtonTextColorKey, overlayText),
    "--reports-button-border": color(props?.reportsButtonBorderColorKey, getColor("primary")),
    "--reports-button-hover-bg": color(props?.reportsButtonHoverBgColorKey, "#fff"),
    "--reports-button-hover-text": color(props?.reportsButtonHoverTextColorKey, getColor("primary")),
    "--reports-button-hover-border": color(props?.reportsButtonHoverBorderColorKey, getColor("primary")),
  };
  const { modal: pdfViewerModal, openPdf } = usePdfViewerModal({
    accentColor: designStyle["--reports-button-bg"],
  });

  /* ── Section bg ── */
  const sectionBgType = (props?.reportsSectionBgType ?? "default").toString();
  const sectionBgImage = (props?.reportsSectionBgImage ?? "").toString().trim();
  const sectionBgColorKey = (props?.reportsSectionBgColorKey ?? "")
    .toString()
    .trim();
  const sectionBgClassName =
    sectionBgType === "default" && !sectionBgColorKey ? "defaultBackground" : undefined;
  const sectionBgStyleBase =
    sectionBgType === "image" && sectionBgImage
      ? {
          backgroundImage: `url(${sectionBgImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center center",
          backgroundRepeat: "no-repeat",
        }
      : sectionBgColorKey
        ? {
            backgroundColor: getColor(sectionBgColorKey),
            backgroundImage: "none",
          }
        : undefined;
  const sectionPaddingTop =
    props?.reportsSectionPaddingTop != null
      ? Number(props.reportsSectionPaddingTop)
      : null;
  const sectionPaddingBottom =
    props?.reportsSectionPaddingBottom != null
      ? Number(props.reportsSectionPaddingBottom)
      : null;
  const sectionMarginTop =
    props?.reportsSectionMarginTop != null
      ? Number(props.reportsSectionMarginTop)
      : null;
  const sectionMarginBottom =
    props?.reportsSectionMarginBottom != null
      ? Number(props.reportsSectionMarginBottom)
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

  const pageContainerBgType = (
    props?.reportsPageContainerBgType ?? "default"
  ).toString();
  const pageContainerBgImage = (props?.reportsPageContainerBgImage ?? "")
    .toString()
    .trim();
  const pageContainerBgColorKey = (props?.reportsPageContainerBgColorKey ?? "")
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
    props?.reportsPageContainerPaddingTop != null
      ? Number(props.reportsPageContainerPaddingTop)
      : null;
  const containerPaddingRight =
    props?.reportsPageContainerPaddingRight != null
      ? Number(props.reportsPageContainerPaddingRight)
      : null;
  const containerPaddingBottom =
    props?.reportsPageContainerPaddingBottom != null
      ? Number(props.reportsPageContainerPaddingBottom)
      : null;
  const containerPaddingLeft =
    props?.reportsPageContainerPaddingLeft != null
      ? Number(props.reportsPageContainerPaddingLeft)
      : null;
  const containerMarginTop =
    props?.reportsPageContainerMarginTop != null
      ? Number(props.reportsPageContainerMarginTop)
      : null;
  const containerMarginBottom =
    props?.reportsPageContainerMarginBottom != null
      ? Number(props.reportsPageContainerMarginBottom)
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
        <div className="fable-section" style={designStyle}>
        {(titleEnabled || subTitleEnabled) && (
          <Row gutter={[16, 16]}>
            <Col span={24} className="mb-4">
              {subTitleEnabled && subTitle && (
                <SubTitle className="fable-eyebrow"
                  style={subTitleColor ? { color: subTitleColor } : undefined}
                >
                  {subTitle}
                </SubTitle>
              )}
              {titleEnabled && (
                <h2
                  className="fable-heading"
                  style={titleColor ? { color: titleColor } : undefined}
                >
                  {renderHighlightedTitle(mainTitle, props)}
                </h2>
              )}
            </Col>
          </Row>
        )}
        <ReportsGrid>
          {items.map((item, idx) => {
            const name = (item?.name ?? "").toString().trim();
            const tag = (item?.tag ?? "").toString().trim();
            const description = (item?.description ?? "").toString().trim();
            const imageDesktop = (
              item?.imageDesktop ?? item?.image ?? ""
            )
              .toString()
              .trim();
            const imageMobile = (item?.imageMobile ?? "").toString().trim();
            const image = imageDesktop || imageMobile;
            const pdfUrl = (item?.pdfUrl ?? "").toString().trim();
            const viewLabel = ["View", name, tag && `(${tag})`].filter(Boolean).join(" ");
            const configuredTarget = normalizePdfTarget(item?.target, "_blank");
            const opensPdfModal =
              configuredTarget === "modal" && isPdfDocumentUrl(pdfUrl);
            const target = configuredTarget === "_blank" ? "_blank" : "_self";
            const itemDisplayMode = (item?.imageDisplayMode || sectionDisplayMode)
              .toString()
              .trim()
              .toLowerCase();
            const isFitFullImage =
              itemDisplayMode === "fit" ||
              itemDisplayMode === "fit_full_image" ||
              itemDisplayMode === "fitfullimage" ||
              itemDisplayMode === "contain";
            return (
              <CardWrapper key={idx} className="card-wrapper fable-card">
                <ReportCard className={`fable-card__inner ${isFitFullImage ? "mode-fit" : "mode-compress"}`}>
                  {image ? (
                    <div className="imageWrapper">
                      <picture>
                        {imageMobile ? (
                          <source media="(max-width: 767px)" srcSet={imageMobile} />
                        ) : null}
                        <img
                          loading="lazy"
                          className="w-100"
                          src={imageDesktop || imageMobile}
                          alt={name}
                          style={{ display: "block" }}
                        />
                      </picture>
                    </div>
                  ) : (
                    <div className="imageWrapper" />
                  )}
                  <CardBody className="fable-card__body">
                    {name && <div className="name">{name}</div>}
                    {description ? <p className="description">{description}</p> : null}
                    {tag && <span className="tag">{tag}</span>}
                    {pdfUrl &&
                      (opensPdfModal ? (
                        <CardViewBtn
                          as="button"
                          type="button"
                          aria-label={viewLabel}
                          aria-haspopup="dialog"
                          onClick={(event) =>
                            openPdf({
                              url: pdfUrl,
                              title: name || "PDF document",
                              trigger: event.currentTarget,
                            })
                          }
                        >
                          View
                        </CardViewBtn>
                      ) : (
                        <CardViewBtn
                          href={pdfUrl}
                          aria-label={viewLabel}
                          target={target}
                          rel={target === "_blank" ? "noopener noreferrer" : undefined}
                        >
                          View
                        </CardViewBtn>
                      ))}
                  </CardBody>
                </ReportCard>
                {pdfUrl && (
                  <ProfileOverlay>
                    {opensPdfModal ? (
                      <ViewBtn
                        as="button"
                        type="button"
                        aria-label={viewLabel}
                        aria-haspopup="dialog"
                        onClick={(event) =>
                          openPdf({
                            url: pdfUrl,
                            title: name || "PDF document",
                            trigger: event.currentTarget,
                          })
                        }
                      >
                        View
                      </ViewBtn>
                    ) : (
                      <ViewBtn
                        href={pdfUrl}
                        aria-label={viewLabel}
                        target={target}
                        rel={target === "_blank" ? "noopener noreferrer" : undefined}
                      >
                        View
                      </ViewBtn>
                    )}
                  </ProfileOverlay>
                )}
              </CardWrapper>
            );
          })}
        </ReportsGrid>
        </div>
        {pdfViewerModal}
      </PageContainer>
    </FullWidthBackground>
  );
}
