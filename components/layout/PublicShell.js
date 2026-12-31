"use client";

import { Fragment, Suspense } from "react";
import * as SiteComponents from "@/components/site/publicComponents";
import RoutePopupHost from "@/components/layout/RoutePopupHost";
import ChatbotWidget from "@/components/site/ChatbotWidget";
import AppearanceHeader from "@/components/appearance/AppearanceHeader";
import AppearanceFooter from "@/components/appearance/AppearanceFooter";
import AppearanceHeaderRibbon from "@/components/appearance/AppearanceHeaderRibbon";
import PublicPageReadySignal from "@/components/site/PublicPageReadySignal";
import ScrollToTop from "@/components/site/ScrollToTop";
import { useSlideTabOrder } from "@/components/common/useSlideTabOrder";

const headerThemeProps = (props) => ({
  menuItems: props.headerItems,
  siteTitle: props.siteTitle,
  logoUrl: props.logoUrl,
  headerSearchEnabled: props.headerSearchEnabled === true,
  headerSearchLabel: props.headerSearchLabel ?? "",
  headerSearchOpenAriaLabel: props.headerSearchOpenAriaLabel ?? "",
  headerSearchPlaceholder: props.headerSearchPlaceholder ?? "",
  headerSearchDialogLabel: props.headerSearchDialogLabel ?? "",
  headerSearchInputAriaLabel: props.headerSearchInputAriaLabel ?? "",
  headerSearchCloseAriaLabel: props.headerSearchCloseAriaLabel ?? "",
  headerSearchMinCharsMessage: props.headerSearchMinCharsMessage ?? "",
  headerSearchLoadingMessage: props.headerSearchLoadingMessage ?? "",
  headerSearchNoResultsMessage: props.headerSearchNoResultsMessage ?? "",
  headerSearchErrorMessage: props.headerSearchErrorMessage ?? "",
  headerSearchResultTypePageLabel: props.headerSearchResultTypePageLabel ?? "",
  headerSearchResultTypeBlogLabel: props.headerSearchResultTypeBlogLabel ?? "",
  headerSearchResultTypeEventLabel: props.headerSearchResultTypeEventLabel ?? "",
  headerSearchFallbackTitle: props.headerSearchFallbackTitle ?? "",
  headerSearchFallbackMeta: props.headerSearchFallbackMeta ?? "",
  headerAnnouncementEnabled: props.headerAnnouncementEnabled === true,
  headerAnnouncementItems: Array.isArray(props.headerAnnouncementItems)
    ? props.headerAnnouncementItems
    : [],
  headerAnnouncementText: props.headerAnnouncementText ?? "",
  headerAnnouncementLinkUrl: props.headerAnnouncementLinkUrl ?? "",
  headerAnnouncementLinkTarget: props.headerAnnouncementLinkTarget ?? "_self",
  headerAnnouncementFontSize: props.headerAnnouncementFontSize,
  headerAnnouncementFontWeight: props.headerAnnouncementFontWeight ?? "600",
  headerAnnouncementTextColor: props.headerAnnouncementTextColor ?? "",
  headerAnnouncementBackgroundColor: props.headerAnnouncementBackgroundColor ?? "",
  headerAnnouncementMarqueeSpeed: props.headerAnnouncementMarqueeSpeed,
  headerAnnouncementDirection:
    String(props.headerAnnouncementDirection || "").trim().toLowerCase() ===
    "ltr"
      ? "ltr"
      : "rtl",
  headerAnnouncementPaddingX: props.headerAnnouncementPaddingX,
  logoType: props.logoType,
  logoImageUrl: props.logoImageUrl,
  logoLightUrl: props.logoLightUrl,
  logoMobileUrl: props.logoMobileUrl,
  logoDarkUrl: props.logoDarkUrl,
  sticky: props.headerSticky,
  transparent: props.headerTransparent,
  layout: props.headerLayout,
  headerMembershipEnabled: props.headerMembershipEnabled ?? true,
  membershipLabel: props.headerMembershipLabel || "Membership",
  membershipHref: props.headerMembershipHref || "/membership",
  membershipHrefTarget: props.headerMembershipHrefTarget ?? "_self",
  headerMembershipBgValue: props.headerMembershipBgValue ?? "",
  headerMembershipTextValue: props.headerMembershipTextValue ?? "",
  headerMembershipHoverBgValue: props.headerMembershipHoverBgValue ?? "",
  headerMembershipHoverTextValue: props.headerMembershipHoverTextValue ?? "",
  headerMembershipBorderValue: props.headerMembershipBorderValue ?? "",
  volunteerLabel: props.headerVolunteerLabel,
  volunteerHref: props.headerVolunteerHref,
  volunteerHrefTarget: props.headerVolunteerHrefTarget ?? "_self",
  volunteerIconUrl: props.headerVolunteerIconUrl,
  volunteerIconUrlMobile: props.headerVolunteerIconUrlMobile,
  donateLabel: props.headerDonateLabel,
  donateHref: props.headerDonateHref,
  donateIconUrl: props.headerDonateIconUrl,
  donateIconUrlMobile: props.headerDonateIconUrlMobile,
  headerBgValue: props.headerBgValue ?? "",
  headerSearchBgValue: props.headerSearchBgValue ?? "",
  headerSearchTextValue: props.headerSearchTextValue ?? "",
  headerSearchHoverBgValue: props.headerSearchHoverBgValue ?? "",
  headerSearchHoverTextValue: props.headerSearchHoverTextValue ?? "",
  headerCtaBgValue: props.headerCtaBgValue ?? "",
  headerCtaTextValue: props.headerCtaTextValue ?? "",
  headerCtaHoverBgValue: props.headerCtaHoverBgValue ?? "",
  headerCtaHoverTextValue: props.headerCtaHoverTextValue ?? "",
  headerDonateBgValue: props.headerDonateBgValue ?? "",
  headerDonateTextValue: props.headerDonateTextValue ?? "",
  headerDonateHoverBgValue: props.headerDonateHoverBgValue ?? "",
  headerDonateHoverTextValue: props.headerDonateHoverTextValue ?? "",
  volunteerModalTitle: props.volunteerModalTitle ?? "",
  volunteerModalSuccessTitle: props.volunteerModalSuccessTitle ?? "",
  volunteerModalSuccessDescription: props.volunteerModalSuccessDescription ?? "",
  volunteerModalErrorTitle: props.volunteerModalErrorTitle ?? "",
  volunteerModalNameLabel: props.volunteerModalNameLabel ?? "",
  volunteerModalEmailLabel: props.volunteerModalEmailLabel ?? "",
  volunteerModalSubjectLabel: props.volunteerModalSubjectLabel ?? "",
  volunteerModalMessageLabel: props.volunteerModalMessageLabel ?? "",
  volunteerModalNamePlaceholder: props.volunteerModalNamePlaceholder ?? "",
  volunteerModalEmailPlaceholder: props.volunteerModalEmailPlaceholder ?? "",
  volunteerModalSubjectPlaceholder: props.volunteerModalSubjectPlaceholder ?? "",
  volunteerModalMessagePlaceholder: props.volunteerModalMessagePlaceholder ?? "",
  volunteerModalCancelLabel: props.volunteerModalCancelLabel ?? "",
  volunteerModalSendLabel: props.volunteerModalSendLabel ?? "",
  volunteerModalSendingLabel: props.volunteerModalSendingLabel ?? "",
  volunteerModalNameRequiredMessage: props.volunteerModalNameRequiredMessage ?? "",
  volunteerModalEmailRequiredMessage: props.volunteerModalEmailRequiredMessage ?? "",
  volunteerModalEmailInvalidMessage: props.volunteerModalEmailInvalidMessage ?? "",
  volunteerModalSubjectRequiredMessage: props.volunteerModalSubjectRequiredMessage ?? "",
  volunteerModalSubjectMinMessage: props.volunteerModalSubjectMinMessage ?? "",
  volunteerModalMessageRequiredMessage: props.volunteerModalMessageRequiredMessage ?? "",
  volunteerModalMessageMinMessage: props.volunteerModalMessageMinMessage ?? "",
  volunteerModalBtnBg: props.volunteerModalBtnBg ?? "",
  volunteerModalBtnText: props.volunteerModalBtnText ?? "",
  volunteerModalCancelColor: props.volunteerModalCancelColor ?? "",
  sectionBg: props.headerSectionBg ?? "",
  sectionPadding: props.headerSectionPadding ?? "",
  sectionBorderSize: props.headerSectionBorderSize ?? "",
  sectionBorderStyle: props.headerSectionBorderStyle ?? "",
  sectionBorderColor: props.headerSectionBorderColor ?? "",
  sectionShadow: props.headerSectionShadow ?? "",
});

const footerThemeProps = (props) => ({
  siteTitle: props.siteTitle,
  footerLogoUrl: props.footerLogoUrl,
  footerAddress: props.footerAddress,
  footerEmail: props.footerEmail,
  footerPhone: props.footerPhone,
  footerCol1Links: props.footerCol1Links || [],
  footerCol2Links: props.footerCol2Links || [],
  footerSocialLinks: props.footerSocialLinks || [],
  footerCopyrightText: props.footerCopyrightText,
  footerBgValue: props.footerBgValue ?? "",
  footerBackgroundImageUrl: props.footerBackgroundImageUrl ?? "",
  footerTextValue: props.footerTextValue ?? "",
  footerCopyrightBarValue: props.footerCopyrightBarValue ?? "",
  menuItems: props.footerItems,
  columnsCount: props.footerColumnsCount,
  socialIcons: props.footerSocialIcons,
  layoutStyle: props.footerLayoutStyle,
});

export default function PublicShell({
  globalComponentProps = {},
  appearanceHeader = null,
  appearanceHeaderRibbon = null,
  appearanceFooter = null,
  headerItems,
  footerItems,
  globalBefore = [],
  globalAfter = [],
  siteTitle,
  tagline,
  logoUrl,
  headerSearchEnabled,
  headerSearchLabel,
  headerSearchOpenAriaLabel,
  headerSearchPlaceholder,
  headerSearchDialogLabel,
  headerSearchInputAriaLabel,
  headerSearchCloseAriaLabel,
  headerSearchMinCharsMessage,
  headerSearchLoadingMessage,
  headerSearchNoResultsMessage,
  headerSearchErrorMessage,
  headerSearchResultTypePageLabel,
  headerSearchResultTypeBlogLabel,
  headerSearchResultTypeEventLabel,
  headerSearchFallbackTitle,
  headerSearchFallbackMeta,
  headerAnnouncementEnabled,
  headerAnnouncementItems,
  headerAnnouncementText,
  headerAnnouncementLinkUrl,
  headerAnnouncementLinkTarget,
  headerAnnouncementFontSize,
  headerAnnouncementFontWeight,
  headerAnnouncementTextColor,
  headerAnnouncementBackgroundColor,
  headerAnnouncementMarqueeSpeed,
  headerAnnouncementDirection,
  headerAnnouncementPaddingX,
  logoType,
  logoImageUrl,
  logoLightUrl,
  logoMobileUrl,
  logoDarkUrl,
  footerCopyrightText,
  headerSticky,
  headerTransparent,
  headerLayout,
  headerMembershipEnabled,
  headerMembershipLabel,
  headerMembershipHref,
  headerMembershipHrefTarget,
  headerMembershipBgValue,
  headerMembershipTextValue,
  headerMembershipHoverBgValue,
  headerMembershipHoverTextValue,
  headerMembershipBorderValue,
  headerVolunteerLabel,
  headerVolunteerHref,
  headerVolunteerHrefTarget,
  headerVolunteerIconUrl,
  headerVolunteerIconUrlMobile,
  headerDonateLabel,
  headerDonateHref,
  headerDonateIconUrl,
  headerDonateIconUrlMobile,
  headerBgValue,
  headerSearchBgValue,
  headerSearchTextValue,
  headerSearchHoverBgValue,
  headerSearchHoverTextValue,
  headerCtaBgValue,
  headerCtaTextValue,
  headerCtaHoverBgValue,
  headerCtaHoverTextValue,
  headerDonateBgValue,
  headerDonateTextValue,
  headerDonateHoverBgValue,
  headerDonateHoverTextValue,
  volunteerModalTitle,
  volunteerModalSuccessTitle,
  volunteerModalSuccessDescription,
  volunteerModalErrorTitle,
  volunteerModalNameLabel,
  volunteerModalEmailLabel,
  volunteerModalSubjectLabel,
  volunteerModalMessageLabel,
  volunteerModalNamePlaceholder,
  volunteerModalEmailPlaceholder,
  volunteerModalSubjectPlaceholder,
  volunteerModalMessagePlaceholder,
  volunteerModalCancelLabel,
  volunteerModalSendLabel,
  volunteerModalSendingLabel,
  volunteerModalNameRequiredMessage,
  volunteerModalEmailRequiredMessage,
  volunteerModalEmailInvalidMessage,
  volunteerModalSubjectRequiredMessage,
  volunteerModalSubjectMinMessage,
  volunteerModalMessageRequiredMessage,
  volunteerModalMessageMinMessage,
  volunteerModalBtnBg,
  volunteerModalBtnText,
  volunteerModalCancelColor,
  headerSectionBg,
  headerSectionPadding,
  headerSectionBorderSize,
  headerSectionBorderStyle,
  headerSectionBorderColor,
  headerSectionShadow,
  footerColumnsCount,
  footerSocialIcons,
  footerLayoutStyle,
  footerLogoUrl,
  footerAddress,
  footerEmail,
  footerPhone,
  footerCol1Links,
  footerCol2Links,
  footerSocialLinks,
  footerBgValue,
  footerBackgroundImageUrl,
  footerTextValue,
  footerCopyrightBarValue,
  children,
}) {
  useSlideTabOrder();
  const hasAppearanceHeader =
    appearanceHeader && appearanceHeader.active !== false;
  const hasAppearanceHeaderRibbon =
    appearanceHeaderRibbon &&
    appearanceHeaderRibbon.active !== false &&
    (
      String(appearanceHeaderRibbon.ribbonNoticeText || "").trim() ||
      (appearanceHeaderRibbon.ribbonActionEnabled !== false &&
        String(appearanceHeaderRibbon.ribbonActionText || "").trim()) ||
      (Array.isArray(appearanceHeaderRibbon.ribbonItems) &&
        appearanceHeaderRibbon.ribbonItems.some((item) =>
          String(
            item?.noticeText ||
              item?.actionText ||
              item?.text ||
              item?.label ||
              "",
          ).trim(),
        ))
    );
  const hasAppearanceFooter =
    appearanceFooter && appearanceFooter.active !== false;

  const themeProps = {
    headerItems,
    footerItems,
    siteTitle,
    tagline,
    logoUrl,
    headerSearchEnabled,
    headerSearchLabel,
    headerSearchOpenAriaLabel,
    headerSearchPlaceholder,
    headerSearchDialogLabel,
    headerSearchInputAriaLabel,
    headerSearchCloseAriaLabel,
    headerSearchMinCharsMessage,
    headerSearchLoadingMessage,
    headerSearchNoResultsMessage,
    headerSearchErrorMessage,
    headerSearchResultTypePageLabel,
    headerSearchResultTypeBlogLabel,
    headerSearchResultTypeEventLabel,
    headerSearchFallbackTitle,
    headerSearchFallbackMeta,
    headerAnnouncementEnabled,
    headerAnnouncementItems,
    headerAnnouncementText,
    headerAnnouncementLinkUrl,
    headerAnnouncementLinkTarget,
    headerAnnouncementFontSize,
    headerAnnouncementFontWeight,
    headerAnnouncementTextColor,
    headerAnnouncementBackgroundColor,
    headerAnnouncementMarqueeSpeed,
    headerAnnouncementDirection,
    headerAnnouncementPaddingX,
    logoType,
    logoImageUrl,
    logoLightUrl,
    logoMobileUrl,
    logoDarkUrl,
    footerCopyrightText,
    headerSticky,
    headerTransparent,
    headerLayout,
    headerMembershipEnabled,
    headerMembershipLabel,
    headerMembershipHref,
    headerMembershipHrefTarget,
    headerMembershipBgValue,
    headerMembershipTextValue,
    headerMembershipHoverBgValue,
    headerMembershipHoverTextValue,
    headerMembershipBorderValue,
    headerVolunteerLabel,
    headerVolunteerHref,
    headerVolunteerHrefTarget,
    headerVolunteerIconUrl,
    headerVolunteerIconUrlMobile,
    headerDonateLabel,
    headerDonateHref,
    headerDonateIconUrl,
    headerDonateIconUrlMobile,
    headerBgValue,
    headerSearchBgValue,
    headerSearchTextValue,
    headerSearchHoverBgValue,
    headerSearchHoverTextValue,
    headerCtaBgValue,
    headerCtaTextValue,
    headerCtaHoverBgValue,
    headerCtaHoverTextValue,
    headerDonateBgValue,
    headerDonateTextValue,
    headerDonateHoverBgValue,
    headerDonateHoverTextValue,
    volunteerModalTitle,
    volunteerModalSuccessTitle,
    volunteerModalSuccessDescription,
    volunteerModalErrorTitle,
    volunteerModalNameLabel,
    volunteerModalEmailLabel,
    volunteerModalSubjectLabel,
    volunteerModalMessageLabel,
    volunteerModalNamePlaceholder,
    volunteerModalEmailPlaceholder,
    volunteerModalSubjectPlaceholder,
    volunteerModalMessagePlaceholder,
    volunteerModalCancelLabel,
    volunteerModalSendLabel,
    volunteerModalSendingLabel,
    volunteerModalNameRequiredMessage,
    volunteerModalEmailRequiredMessage,
    volunteerModalEmailInvalidMessage,
    volunteerModalSubjectRequiredMessage,
    volunteerModalSubjectMinMessage,
    volunteerModalMessageRequiredMessage,
    volunteerModalMessageMinMessage,
    volunteerModalBtnBg,
    volunteerModalBtnText,
    volunteerModalCancelColor,
    headerSectionBg,
    headerSectionPadding,
    headerSectionBorderSize,
    headerSectionBorderStyle,
    headerSectionBorderColor,
    headerSectionShadow,
    footerColumnsCount,
    footerSocialIcons,
    footerLayoutStyle,
    footerLogoUrl,
    footerAddress,
    footerEmail,
    footerPhone,
    footerCol1Links,
    footerCol2Links,
    footerSocialLinks,
    footerBgValue,
    footerBackgroundImageUrl,
    footerTextValue,
    footerCopyrightBarValue,
  };

  const renderGlobalComponent = (id, key) => {
    if (id === "Header") {
      return (
        <AppearanceHeader
          key={key ?? id}
          {...(hasAppearanceHeader ? appearanceHeader : headerThemeProps(themeProps))}
        />
      );
    }
    if (id === "Footer") {
      return (
        <AppearanceFooter
          key={key ?? id}
          {...(hasAppearanceFooter ? appearanceFooter : footerThemeProps(themeProps))}
        />
      );
    }
    const Comp = SiteComponents[id];
    if (!Comp) return null;
    return <Comp key={key ?? id} {...globalComponentProps[id]} />;
  };

  const beforeGlobalIds = Array.isArray(globalBefore) ? globalBefore : [];
  const afterGlobalIds = Array.isArray(globalAfter) ? globalAfter : [];
  const hasGlobalHeader = beforeGlobalIds.includes("Header");
  const hasGlobalFooter = afterGlobalIds.includes("Footer");

  const fallbackHeader =
    hasAppearanceHeader ? (
      <AppearanceHeader key="appearance-header" {...appearanceHeader} />
    ) : (
      <AppearanceHeader key="appearance-header" {...headerThemeProps(themeProps)} />
    );
  const fallbackFooter =
    hasAppearanceFooter ? (
      <AppearanceFooter key="appearance-footer" {...appearanceFooter} />
    ) : (
      <AppearanceFooter key="appearance-footer" {...footerThemeProps(themeProps)} />
    );
  const beforeRenderOrder = hasGlobalHeader
    ? beforeGlobalIds
    : ["__fallback_header__", ...beforeGlobalIds];
  const afterRenderOrder = hasGlobalFooter
    ? afterGlobalIds
    : [...afterGlobalIds, "__fallback_footer__"];

  return (
    <div
      className="public-site"
      data-has-header-ribbon={hasAppearanceHeaderRibbon ? "true" : undefined}
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Shows only when reached with Tab: past the notices and the whole menu. */}
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <RoutePopupHost />
      {hasAppearanceHeaderRibbon ? (
        <AppearanceHeaderRibbon {...appearanceHeaderRibbon} />
      ) : null}
      {beforeRenderOrder.map((id, index) =>
        id === "__fallback_header__"
          ? <Fragment key={`fallback-header-${index}`}>{fallbackHeader}</Fragment>
          : renderGlobalComponent(id, `before-${id}-${index}`),
      )}
      <div id="main-content" tabIndex={-1} style={{ flex: 1, outline: "none" }}>{children}</div>
      {afterRenderOrder.map((id, index) =>
        id === "__fallback_footer__"
          ? <Fragment key={`fallback-footer-${index}`}>{fallbackFooter}</Fragment>
          : renderGlobalComponent(id, `after-${id}-${index}`),
      )}
      <Suspense fallback={null}>
        <PublicPageReadySignal />
      </Suspense>
      <ScrollToTop />
      <ChatbotWidget />
    </div>
  );
}
