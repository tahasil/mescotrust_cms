"use client";

import { useEffect, useMemo, useState } from "react";
import { Row, Col } from "antd";
import styled from "styled-components";
import {
  FullWidthBackground,
  getColor,
  getSmallButtonFill,
  MainTitle,
  PageContainer,
  SubTitle,
} from "@/styles/Theme";
import { renderHighlightedTitle } from "@/components/site/HighlightedTitle";
import { getTitleAlign, getTitleAlignStyles, getSubtitleAlignStyles, getHeaderAlignStyles } from "@/components/site/titleUtils";
import { OPENING_KIND_INTERNSHIP, resolveOpeningKind, slugifyRole } from "@/lib/careers/openings";

const DEFAULT_INTERNSHIPS_PATH = "/get-involved/internships";
const DEFAULT_CAREERS_PATH = "/get-involved/careers";

/* ── Helpers ── */
function isExternalUrl(url) {
  if (!url || typeof url !== "string") return false;
  return /^(https?:\/\/|mailto:)/i.test(url.trim());
}

/* ── Styled Components ── */
const JobCard = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 24px 32px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 12px;
  background: #fff;
  margin-bottom: 16px;
  transition:
    transform 0.3s cubic-bezier(0.16, 1, 0.3, 1),
    box-shadow 0.3s cubic-bezier(0.16, 1, 0.3, 1),
    border-color 0.25s ease;
  &:last-child {
    margin-bottom: 0;
  }
  && {
    padding-left: 32px;
  }
  &:hover {
    transform: translateY(-3px);
    border-color: rgba(0, 0, 0, 0.14);
    box-shadow: 0 10px 24px -4px rgba(0, 0, 0, 0.07), 0 4px 8px -2px rgba(0, 0, 0, 0.03);
    padding-left: 32px;
  }
  .fable-row-icon {
    transition:
      transform 0.3s cubic-bezier(0.16, 1, 0.3, 1),
      background-color 0.25s ease,
      color 0.25s ease;
  }
  &:hover .fable-row-icon {
    transform: translate(2px, -2px);
    color: var(--primary-color, #e03c33);
  }
  @media (max-width: 576px) {
    flex-direction: column;
    align-items: flex-start;
    padding: 20px;
    gap: 12px;
    && {
      padding-left: 20px;
    }
    &:hover {
      transform: none;
      padding-left: 20px;
    }
  }
`;

const JobInfo = styled.div`
  flex: 1;
  min-width: 0;
  .job-title {
    font-size: 18px;
    font-weight: 700;
    line-height: 1.3;
    margin-bottom: 8px;
    @media (max-width: 576px) {
      font-size: 16px;
    }
  }
  .job-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 16px;
    color: rgba(0, 0, 0, 0.6);
    @media (max-width: 576px) {
      gap: 10px;
    }
  }
  .job-tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    color: inherit;
    @media (max-width: 576px) {
      font-size: 12px;
    }
  }
  .job-tag-icon {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }
  .job-badge {
    display: inline-block;
    margin-left: 10px;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.6;
    letter-spacing: 0.02em;
    vertical-align: middle;
    white-space: nowrap;
  }
`;

const InternshipLink = styled.p`
  margin: 24px 0 0;
  font-size: 16px;
  font-weight: 600;

  a {
    color: #8b1a1a;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  a:hover,
  a:focus-visible {
    text-decoration-thickness: 2px;
  }
`;

const ApplyBtn = styled.a`
  flex-shrink: 0;
  display: inline-block;
  padding: 10px 28px;
  font-size: 14px;
  font-weight: 600;
  border-radius: 24px;
  text-decoration: none;
  cursor: pointer;
  transition:
    opacity 0.2s ease,
    transform 0.2s ease,
    box-shadow 0.2s ease;
  &:hover {
    opacity: 0.92;
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  }
  &:active {
    transform: translateY(0);
  }
  @media (max-width: 576px) {
    margin-top: 16px;
    padding: 8px 16px;
    width: 100%;
    text-align: center;
  }
`;

/**
 * Site component: Careers.
 * Vertical list of job cards with title, department, location, type, and Apply button.
 */
export default function Careers(props) {
  const titleAlign = getTitleAlign(props, "left", "careers");
  /* ── Title fields ── */
  const mainTitle = (props?.mainTitle ?? "").toString().trim();
  const subTitle = (props?.subTitle ?? "").toString().trim();
  const titleEnabled = props?.careersTitleEnabled !== false;
  const subTitleEnabled = props?.careersSubTitleEnabled !== false;
  const titleColorKey = (props?.titleColorKey ?? "").toString().trim();
  const titleColor = titleColorKey
    ? getColor(titleColorKey)
    : getColor("primary");
  const subTitleColorKey = (props?.careersSubTitleColorKey ?? "")
    .toString()
    .trim();
  const subTitleColor = subTitleColorKey
    ? getColor(subTitleColorKey)
    : undefined;

  /* ── Colors ── */
  const jobTitleColorKey = (props?.careersJobTitleColorKey ?? "")
    .toString()
    .trim();
  const jobTitleColor = jobTitleColorKey
    ? getColor(jobTitleColorKey)
    : undefined;
  const metaIconColorKey = (props?.careersMetaIconColorKey ?? "")
    .toString()
    .trim();
  const metaIconColor = metaIconColorKey
    ? getColor(metaIconColorKey)
    : "#8b1a1a";
  const metaTextColorKey = (props?.careersMetaTextColorKey ?? "")
    .toString()
    .trim();
  const metaTextColor = metaTextColorKey
    ? getColor(metaTextColorKey)
    : undefined;
  const btnBgColorKey = (props?.careersBtnBgColorKey ?? "").toString().trim();
  const btnBgColor = btnBgColorKey ? getSmallButtonFill(btnBgColorKey) : "#8b1a1a";
  const btnTextColorKey = (props?.careersBtnTextColorKey ?? "")
    .toString()
    .trim();
  const btnTextColor = btnTextColorKey ? getColor(btnTextColorKey) : "#fff";

  /* ── Items ── */
  // T3-10: each card is a Job or an Internship ("Opening type" in the editor).
  // Untyped cards follow the page: on the Internships page they are internships
  // (see lib/careers/openings.js). These cards are also the role list of the
  // application form on the same page (NEW-03).
  const pageOpenings = props?.pageOpenings;
  const defaultKind = pageOpenings?.defaultKind;
  const showInternshipOpenings = props?.careersShowInternshipOpenings === true;
  const ownItems = useMemo(() => {
    const list = Array.isArray(props?.careersItems) ? props.careersItems : [];
    return list
      .filter((item) => item && item.active !== false)
      .map((item) => ({ ...item, kind: resolveOpeningKind(item, defaultKind) }));
  }, [props?.careersItems, defaultKind]);

  // Optionally pull the internship openings from the Internships page so they
  // are kept in one place and listed here too, marked as internships.
  const [pulledInternships, setPulledInternships] = useState({ path: "", openings: [] });
  useEffect(() => {
    if (!showInternshipOpenings) return undefined;
    let cancelled = false;
    fetch("/api/public/internship-upload/openings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setPulledInternships({
          path: typeof data.path === "string" ? data.path : "",
          openings: Array.isArray(data.openings) ? data.openings : [],
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showInternshipOpenings]);

  const internshipsPath = pulledInternships.path || DEFAULT_INTERNSHIPS_PATH;
  // BRD-16: a job list links on to the Internships page (not shown on the
  // Internships page itself, whose cards are internships).
  const showInternshipLink =
    defaultKind !== OPENING_KIND_INTERNSHIP && props?.careersInternshipLinkEnabled !== false;
  const internshipLinkText =
    (props?.careersInternshipLinkText ?? "").toString().trim() ||
    "Looking for an internship? See internship opportunities";
  const items = useMemo(() => {
    if (!showInternshipOpenings || pulledInternships.openings.length === 0) return ownItems;
    const seen = new Set(
      ownItems.map((item) => `${item.kind}:${(item?.title ?? "").toString().trim().toLowerCase()}`)
    );
    const extra = [];
    for (const opening of pulledInternships.openings) {
      const title = (opening?.title ?? "").toString().trim();
      const key = `${OPENING_KIND_INTERNSHIP}:${title.toLowerCase()}`;
      if (!title || seen.has(key)) continue;
      seen.add(key);
      extra.push({
        title,
        department: opening?.department || "",
        location: opening?.location || "",
        type: opening?.type || "",
        applyUrl: "",
        btnText: "Apply Now",
        kind: OPENING_KIND_INTERNSHIP,
      });
    }
    return [...ownItems, ...extra];
  }, [ownItems, pulledInternships, showInternshipOpenings]);

  /* ── Section bg ── */
  const PREFIX = "careers";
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
        <div className="fable-section">
        {(titleEnabled || subTitleEnabled) && (mainTitle || subTitle) && (
          <Row gutter={[16, 16]}>
            <Col span={24} className="mb-4" style={getHeaderAlignStyles(titleAlign)}>
              {subTitleEnabled && subTitle && (
                <SubTitle className="fable-eyebrow"
                  style={{ ...(subTitleColor ? { color: subTitleColor } : {}), ...getSubtitleAlignStyles(titleAlign) }}
                >
                  {subTitle}
                </SubTitle>
              )}
              {titleEnabled && mainTitle && (
                <MainTitle className="fable-heading" color={titleColor} style={getTitleAlignStyles(titleAlign)}>{renderHighlightedTitle(mainTitle, props)}</MainTitle>
              )}
            </Col>
          </Row>
        )}
        <div className="fable-row-list">
        {items.map((item, idx) => {
          const title = (item?.title ?? "").toString().trim();
          const department = (item?.department ?? "").toString().trim();
          const location = (item?.location ?? "").toString().trim();
          const type = (item?.type ?? "").toString().trim();
          const applyUrl = (item?.applyUrl ?? "").toString().trim();
          const btnText = (item?.btnText ?? "Apply Now").toString().trim();
          const isInternship = item.kind === OPENING_KIND_INTERNSHIP;
          const formAnchor = isInternship ? "#internship-application-form" : "#careers-application-form";
          return (
            <JobCard className="career-job-card" key={idx}>
              <span className="fable-row-icon" aria-hidden="true">↗</span>
              <JobInfo className="fable-row-copy">
                {title && (
                  <div
                    className="job-title"
                    style={jobTitleColor ? { color: jobTitleColor } : undefined}
                  >
                    {title}
                    {isInternship && (
                      <span
                        className="job-badge career-internship-badge"
                        style={{ border: `1px solid ${btnBgColor}`, color: btnBgColor }}
                      >
                        Internship
                      </span>
                    )}
                  </div>
                )}
                <div
                  className="job-meta"
                  style={metaTextColor ? { color: metaTextColor } : undefined}
                >
                  {department && (
                    <span className="job-tag">
                      <svg
                        className="job-tag-icon"
                        viewBox="0 0 16 16"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <rect
                          x="2"
                          y="3"
                          width="12"
                          height="10"
                          rx="1.5"
                          stroke={metaIconColor}
                          strokeWidth="1.5"
                          fill="none"
                        />
                        <line
                          x1="5"
                          y1="3"
                          x2="5"
                          y2="13"
                          stroke={metaIconColor}
                          strokeWidth="1"
                        />
                        <line
                          x1="11"
                          y1="3"
                          x2="11"
                          y2="13"
                          stroke={metaIconColor}
                          strokeWidth="1"
                        />
                        <line
                          x1="2"
                          y1="7"
                          x2="14"
                          y2="7"
                          stroke={metaIconColor}
                          strokeWidth="1"
                        />
                      </svg>
                      {department}
                    </span>
                  )}
                  {location && (
                    <span className="job-tag">
                      <svg
                        className="job-tag-icon"
                        viewBox="0 0 16 16"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M8 1.5C5.5 1.5 3.5 3.5 3.5 6C3.5 9.5 8 14.5 8 14.5C8 14.5 12.5 9.5 12.5 6C12.5 3.5 10.5 1.5 8 1.5Z"
                          fill={metaIconColor}
                        />
                        <circle cx="8" cy="6" r="2" fill="#fff" />
                      </svg>
                      {location}
                    </span>
                  )}
                  {type && (
                    <span className="job-tag">
                      <svg
                        className="job-tag-icon"
                        viewBox="0 0 16 16"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <circle
                          cx="8"
                          cy="8"
                          r="6"
                          stroke={metaIconColor}
                          strokeWidth="1.5"
                          fill="none"
                        />
                        <path
                          d="M8 4V8L11 10"
                          stroke={metaIconColor}
                          strokeWidth="1.5"
                          strokeLinecap="round"
                        />
                      </svg>
                      {type}
                    </span>
                  )}
                </div>
              </JobInfo>
              <ApplyBtn
                href={isExternalUrl(applyUrl) ? applyUrl : formAnchor}
                target={isExternalUrl(applyUrl) ? "_blank" : undefined}
                rel={isExternalUrl(applyUrl) ? "noopener noreferrer" : undefined}
                style={{ background: btnBgColor, color: btnTextColor }}
                onClick={(e) => {
                  if (isExternalUrl(applyUrl)) return;
                  if (typeof window !== "undefined") {
                    e.preventDefault();
                    // The card title is the role in the form's list (NEW-03).
                    const targetRole = title || applyUrl;

                    if (isInternship) {
                      window.dispatchEvent(
                        new CustomEvent("internship-select-role", { detail: { role: targetRole, position: targetRole } })
                      );
                    } else {
                      window.dispatchEvent(
                        new CustomEvent("careers-select-role", { detail: { role: targetRole, position: targetRole } })
                      );
                    }

                    const formEl = isInternship
                      ? document.getElementById("internship-application-form")
                      : document.getElementById("careers-application-form") ||
                        (pageOpenings ? null : document.getElementById("internship-application-form"));

                    if (formEl) {
                      const yOffset = -90;
                      const y = formEl.getBoundingClientRect().top + window.pageYOffset + yOffset;
                      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });

                      setTimeout(() => {
                        const firstInput = formEl.querySelector("#fullName, input[name='fullName']");
                        if (firstInput) {
                          try {
                            firstInput.focus({ preventScroll: true });
                          } catch {}
                        }
                      }, 450);
                    } else {
                      const cleanSlug = slugifyRole(targetRole);
                      const targetPath = isInternship
                        ? `${internshipsPath}?role=${encodeURIComponent(cleanSlug)}#internship-application-form`
                        : `${DEFAULT_CAREERS_PATH}?role=${encodeURIComponent(cleanSlug)}#careers-application-form`;
                      window.location.href = targetPath;
                    }
                  }
                }}
              >
                {btnText}
              </ApplyBtn>
            </JobCard>
          );
        })}
        </div>
        {showInternshipLink ? (
          <InternshipLink className="career-internship-link">
            <a href={internshipsPath}>{internshipLinkText}</a>
          </InternshipLink>
        ) : null}
        </div>
      </PageContainer>
    </FullWidthBackground>
  );
}
