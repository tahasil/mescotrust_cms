"use client";

import {
  FacebookFilled,
  EnvironmentOutlined,
  GlobalOutlined,
  InstagramFilled,
  LinkedinFilled,
  MailOutlined,
  PhoneOutlined,
  WhatsAppOutlined,
  YoutubeFilled,
  XOutlined,
} from "@ant-design/icons";
import { resolveYearPlaceholder } from "@/lib/yearPlaceholder";
import { PageContainer } from "@/styles/Theme";
import { sanitizeUrl } from "@/lib/security/sanitize";
import FooterFeedback from "./FooterFeedback";

const SOCIAL_ICONS = {
  facebook: FacebookFilled,
  instagram: InstagramFilled,
  linkedin: LinkedinFilled,
  youtube: YoutubeFilled,
  x: XOutlined,
  twitter: XOutlined,
  website: GlobalOutlined,
};

function LinkColumn({ title, links = [], titleClassName = "" }) {
  if (!Array.isArray(links) || links.length === 0) return null;
  return (
    <nav className={`footer-column${titleClassName ? ` ${titleClassName}` : ""}`} aria-label={title}>
      <h2>{title}</h2>
      {links.map((item, index) => (
        <a
          key={`${item?.label}-${index}`}
          href={sanitizeUrl(item?.url, "#")}
          target={item?.target === "_blank" ? "_blank" : "_self"}
          rel={item?.target === "_blank" ? "noopener noreferrer" : undefined}
        >
          {item?.label || ""}
        </a>
      ))}
    </nav>
  );
}

// wa.me needs the country code, so a bare 10-digit Indian number gets +91.
function getWhatsappUrl(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
}

export default function AppearanceFooter({
  siteTitle = "MESCO Trust",
  footerLogoUrl = "",
  footerLogoHref = "/",
  footerLogoTarget = "_self",
  footerDescription = "",
  footerAddress = "",
  footerEmail = "",
  footerEmailTarget = "_self",
  footerPhone = "",
  footerPhoneTarget = "_self",
  footerWhatsapp = "",
  footerCol1Title = "Our Works",
  footerCol1Links = [],
  footerCol2Title = "Media",
  footerCol2Links = [],
  footerContactTitle = "Contact",
  footerSocialLinks = [],
  footerCopyrightText = "",
  footerPrivacyLabel = "Privacy Policy",
  footerPrivacyUrl = "",
  footerPrivacyTarget = "_self",
  footerRefundLabel = "Refund & Cancellation Policy",
  footerRefundUrl = "",
  footerRefundTarget = "_self",
  footerFeedbackEnabled = true,
  footerFeedbackLabel = "Feedback",
  footerBgValue = "",
  footerBackgroundImageUrl = "",
  footerTextValue = "",
  footerCopyrightBarValue = "",
  footerSectionTitleValue = "",
  footerTopBorderValue = "",
  footerCopyrightTopBorderValue = "",
  footerCopyrightTextValue = "",
  footerLinkHoverValue = "",
  footerBrandDescriptionValue = "",
}) {
  const whatsappUrl = getWhatsappUrl(footerWhatsapp);
  const socials = Array.isArray(footerSocialLinks)
    ? footerSocialLinks.filter((item) => String(item?.url || "").trim())
    : [];
  const copyright = resolveYearPlaceholder(footerCopyrightText);
  const backgroundImage = String(footerBackgroundImageUrl || "").trim();
  const sectionTitleColor = footerSectionTitleValue || "#ffffff";
  const topBorderColor = String(footerTopBorderValue || "").trim();
  const copyrightBorderColor =
    footerCopyrightTopBorderValue || "rgba(250,246,239,.14)";
  const copyrightTextColor =
    footerCopyrightTextValue ||
    footerTextValue ||
    "rgba(250,246,239,.82)";
  const linkHoverColor =
    footerLinkHoverValue || footerTextValue || "#ffffff";
  const bodyTextColor = footerTextValue || "rgba(250,246,239,.82)";
  const brandDescriptionColor =
    footerBrandDescriptionValue || bodyTextColor;

  return (
    <footer
      id="contact"
      className="appearance-footer"
      style={{
        backgroundColor: footerBgValue || undefined,
        backgroundImage: backgroundImage ? `url(${JSON.stringify(backgroundImage)})` : undefined,
        color: footerTextValue || undefined,
        borderTop: topBorderColor ? `1px solid ${topBorderColor}` : undefined,
        "--appearance-footer-section-title": sectionTitleColor,
        "--appearance-footer-copyright-border": copyrightBorderColor,
        "--appearance-footer-copyright-text": copyrightTextColor,
        "--appearance-footer-link-hover": linkHoverColor,
        "--appearance-footer-body-text": bodyTextColor,
        "--appearance-footer-brand-description": brandDescriptionColor,
      }}
    >
      <PageContainer className="footer-grid page-container-footer">
        <div className="footer-brand">
          {footerLogoUrl ? (
            <a
              className="footer-logo-link"
              href={sanitizeUrl(footerLogoHref, "/")}
              target={footerLogoTarget === "_blank" ? "_blank" : "_self"}
              rel={footerLogoTarget === "_blank" ? "noopener noreferrer" : undefined}
            >
              <img src={footerLogoUrl} alt={siteTitle} />
            </a>
          ) : <strong>{siteTitle}</strong>}
          {footerDescription ? <p>{footerDescription}</p> : null}
          {socials.length > 0 ? (
            <div className="footer-socials">
              {socials.map((item, index) => {
                const Icon = SOCIAL_ICONS[String(item?.platform || "").toLowerCase()] || GlobalOutlined;
                const safeSocialUrl = sanitizeUrl(item.url, "");
                if (!safeSocialUrl) return null;
                return (
                  <a
                    key={`${item.platform}-${index}`}
                    href={safeSocialUrl}
                    target={item?.target === "_blank" ? "_blank" : "_self"}
                    rel={item?.target === "_blank" ? "noopener noreferrer" : undefined}
                    aria-label={item.platform}
                    className="footer-social-link"
                  >
                    <Icon />
                  </a>
                );
              })}
            </div>
          ) : null}
        </div>
        <LinkColumn title={footerCol1Title} links={footerCol1Links} />
        <LinkColumn title={footerCol2Title} links={footerCol2Links} />
        <div className="footer-column footer-contact">
          <h2>{footerContactTitle}</h2>
          {footerAddress ? <p><EnvironmentOutlined className="contact-icon" aria-hidden="true" /><span>{footerAddress}</span></p> : null}
          {footerEmail ? <p><MailOutlined className="contact-icon" aria-hidden="true" /><a href={`mailto:${footerEmail}`} target={footerEmailTarget === "_blank" ? "_blank" : "_self"} rel={footerEmailTarget === "_blank" ? "noopener noreferrer" : undefined}>{footerEmail}</a></p> : null}
          {footerPhone ? <p><PhoneOutlined className="contact-icon" aria-hidden="true" /><a href={`tel:${footerPhone.replace(/[^+\d]/g, "")}`} target={footerPhoneTarget === "_blank" ? "_blank" : "_self"} rel={footerPhoneTarget === "_blank" ? "noopener noreferrer" : undefined}>{footerPhone}</a></p> : null}
          {whatsappUrl ? <p><WhatsAppOutlined className="contact-icon" aria-hidden="true" /><a href={whatsappUrl} target="_blank" rel="noopener noreferrer">{footerWhatsapp}</a></p> : null}
        </div>
      </PageContainer>
      <div
        className="footer-copyright-shell"
        style={{ background: footerCopyrightBarValue || undefined }}
      >
        <PageContainer className="footer-bottom page-container-footer">
          <p>{copyright}</p>
          <div className="footer-legal">
            {sanitizeUrl(footerPrivacyUrl, "") ? <a href={sanitizeUrl(footerPrivacyUrl, "#")} target={footerPrivacyTarget === "_blank" ? "_blank" : "_self"} rel={footerPrivacyTarget === "_blank" ? "noopener noreferrer" : undefined}>{footerPrivacyLabel}</a> : null}
            {sanitizeUrl(footerRefundUrl, "") ? <a href={sanitizeUrl(footerRefundUrl, "#")} target={footerRefundTarget === "_blank" ? "_blank" : "_self"} rel={footerRefundTarget === "_blank" ? "noopener noreferrer" : undefined}>{footerRefundLabel}</a> : null}
            {footerFeedbackEnabled !== false ? <FooterFeedback label={String(footerFeedbackLabel || "").trim() || "Feedback"} /> : null}
            {/* The cookie banner promises this link: it reopens the banner so a visitor can change their choice. */}
            <button
              type="button"
              className="footer-feedback-link footer-cookie-settings"
              onClick={() => window.dispatchEvent(new Event("mesco:open-cookie-settings"))}
            >
              Cookie Settings
            </button>
          </div>
        </PageContainer>
      </div>
      <style dangerouslySetInnerHTML={{ __html: `
        .appearance-footer, .appearance-footer * { box-sizing: border-box; }
        .appearance-footer { --appearance-font-body: "Instrument Sans", system-ui, sans-serif; width: 100%; color: rgba(250,246,239,.82); background: #211e30 center/cover no-repeat; font-family: var(--appearance-font-body); font-synthesis: none; -webkit-font-smoothing: antialiased; line-height: 1.6; }
        .appearance-footer *, .appearance-footer *::before, .appearance-footer *::after { font-family: var(--appearance-font-body); }
        .appearance-footer .footer-grid { padding-top: calc(clamp(64px, 7vw, 96px) * 0.7); padding-bottom: calc(clamp(64px, 7vw, 96px) * 0.7); display: grid; grid-template-columns: 1.5fr 1fr 1fr 1.4fr; gap: clamp(32px,3.6vw,64px); }
        .appearance-footer .footer-brand { display: flex; flex-direction: column; gap: 20px; align-items: flex-start; }
        .appearance-footer .footer-logo-link { display: inline-flex; text-decoration: none !important; }
        .appearance-footer .footer-brand img { display: block; width: 198px; height: auto; max-height: 95.04px; object-fit: contain; background: transparent; border-radius: 0; padding: 0; }
        .appearance-footer .footer-brand p { margin: 0; max-width: 36ch; color: var(--appearance-footer-brand-description, rgba(250,246,239,.82)) !important; -webkit-text-fill-color: var(--appearance-footer-brand-description, rgba(250,246,239,.82)) !important; font-size: 15px; line-height: 1.7; }
        .appearance-footer .footer-column { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; font-size: 15px; }
        .appearance-footer .footer-column h2 { margin: 0 0 6px; color: var(--appearance-footer-section-title, #fff) !important; -webkit-text-fill-color: var(--appearance-footer-section-title, #fff) !important; font: inherit; font-weight: 650; line-height: 1.6; }
        .appearance-footer .footer-copyright-shell { width: 100%; border-top: 1px solid var(--appearance-footer-copyright-border, rgba(250,246,239,.14)); }
        .appearance-footer .footer-column a,
        .appearance-footer .footer-contact p,
        .appearance-footer .footer-contact p > span,
        .appearance-footer .footer-contact p > a { color: var(--appearance-footer-body-text, rgba(250,246,239,.82)) !important; -webkit-text-fill-color: var(--appearance-footer-body-text, rgba(250,246,239,.82)) !important; text-decoration: none !important; transition: color .2s; }
        .appearance-footer .footer-contact p { display: grid; grid-template-columns: 18px minmax(0,1fr); align-items: start; column-gap: 10px; margin: 0; font-size: 15px; line-height: 24px; }
        .appearance-footer .footer-column a:hover,
        .appearance-footer .footer-contact p > a:hover { color: var(--appearance-footer-link-hover, #fff) !important; -webkit-text-fill-color: var(--appearance-footer-link-hover, #fff) !important; }
        .appearance-footer .footer-contact p > span:last-child,
        .appearance-footer .footer-contact p > a { min-width: 0; line-height: 24px; }
        .appearance-footer .footer-contact .contact-icon { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 24px; margin: 0; color: #e03c33; font-size: 18px; line-height: 1; }
        .appearance-footer .footer-contact .contact-icon svg { display: block; }
        .appearance-footer .footer-socials { display: flex; align-items: center; flex-wrap: wrap; gap: 18px; }
        .appearance-footer .footer-socials a.footer-social-link { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 30px; width: 30px; height: 30px; padding: 0; border-radius: 50%; background: #fff; color: #000 !important; -webkit-text-fill-color: #000 !important; opacity: 1; line-height: 1; text-decoration: none !important; transition: transform .2s ease,opacity .2s ease; }
        .appearance-footer .footer-socials a.footer-social-link:hover { color: #000 !important; -webkit-text-fill-color: #000 !important; opacity: 1; transform: translateY(-1px); }
        .appearance-footer .footer-socials a.footer-social-link .anticon { display: inline-flex; color: #000 !important; font-size: 16px; line-height: 1; }
        .appearance-footer .footer-socials a.footer-social-link svg { display: block; width: 1em; height: 1em; color: #000 !important; fill: currentColor; }
        .appearance-footer .footer-bottom { padding-top: 18.2px; padding-bottom: 18.2px; border-top: 0; display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; font-size: 14px; background: transparent; }
        .appearance-footer .footer-bottom p { margin: 0; color: var(--appearance-footer-copyright-text, rgba(250,246,239,.82)) !important; -webkit-text-fill-color: var(--appearance-footer-copyright-text, rgba(250,246,239,.82)) !important; opacity: 1; }
        .appearance-footer .footer-legal { display: flex; flex-wrap: wrap; gap: 24px; opacity: 1; }
        .appearance-footer .footer-legal a { color: var(--appearance-footer-copyright-text, rgba(250,246,239,.82)) !important; -webkit-text-fill-color: var(--appearance-footer-copyright-text, rgba(250,246,239,.82)) !important; text-decoration: none !important; }
        .appearance-footer .footer-feedback-link { appearance: none; padding: 0; border: 0; background: none; cursor: pointer; font: inherit; color: var(--appearance-footer-copyright-text, rgba(250,246,239,.82)) !important; -webkit-text-fill-color: var(--appearance-footer-copyright-text, rgba(250,246,239,.82)) !important; }
        .appearance-footer .footer-feedback-link:hover, .appearance-footer .footer-feedback-link:focus-visible { text-decoration: underline; }
        .footer-feedback-dialog { margin: auto; width: min(520px, calc(100vw - 32px)); max-height: calc(100vh - 32px); padding: 0; border: 0; border-radius: 20px; background: #fff; color: #211e30; box-shadow: 0 30px 80px rgba(20,16,40,.35); }
        .footer-feedback-dialog::backdrop { background: rgba(20,16,40,.55); }
        /* The dialog sits inside .footer-bottom, whose p/a rules (!important,
           footer colours) would otherwise win: match them with a longer selector. */
        .appearance-footer .footer-bottom .footer-feedback-dialog * { color: #211e30 !important; -webkit-text-fill-color: #211e30 !important; }
        .footer-feedback-panel { padding: clamp(20px, 4vw, 30px); display: grid; gap: 10px; }
        .footer-feedback-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
        .footer-feedback-head h2 { margin: 0; font-size: 22px; font-weight: 650; letter-spacing: -.01em; }
        .footer-feedback-close { width: 36px; height: 36px; border: 0; border-radius: 50%; background: #f2efe8; cursor: pointer; font-size: 22px; line-height: 1; }
        .footer-feedback-intro, .footer-feedback-hint { margin: 0; font-size: 14px; opacity: .78; }
        .footer-feedback-panel form { display: grid; gap: 10px; }
        .footer-feedback-panel label { font-size: 14px; font-weight: 600; }
        .footer-feedback-panel textarea, .footer-feedback-panel input { width: 100%; padding: 10px 12px; border: 1px solid rgba(33,30,48,.22); border-radius: 10px; font-size: 16px; background: #fff; }
        .footer-feedback-panel textarea:focus, .footer-feedback-panel input:focus { outline: 2px solid var(--theme-primary, #c0392b); outline-offset: 1px; }
        .footer-feedback-row { display: grid; grid-template-columns: 1fr 1fr; align-items: start; gap: 12px; }
        .footer-feedback-row > div { display: grid; gap: 6px; }
        .footer-feedback-trap { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
        .appearance-footer .footer-bottom .footer-feedback-error { margin: 0; font-size: 14px; color: #b42318 !important; -webkit-text-fill-color: #b42318 !important; }
        .appearance-footer .footer-bottom .footer-feedback-submit { justify-self: start; min-height: 44px; padding: 10px 24px; border: 0; border-radius: 999px; background: var(--theme-primary, #c0392b); color: #fff !important; -webkit-text-fill-color: #fff !important; font-weight: 600; font-size: 15px; cursor: pointer; }
        .footer-feedback-submit[aria-disabled="true"] { opacity: .6; cursor: progress; }
        .footer-feedback-done { display: grid; gap: 16px; }
        .footer-feedback-done p { margin: 0; font-size: 16px; }
        @media (max-width: 520px) { .footer-feedback-row { grid-template-columns: 1fr; } }
        /* The chat button floats in this corner and can't be scrolled away from the last line. */
        @media (min-width: 768px) and (max-width: 1439px) {
          .appearance-footer .footer-legal { padding-right: 64px; }
        }
        @media (max-width: 1023px) {
          .appearance-footer .footer-grid { grid-template-columns: 1fr 1fr; }
        }
        @media (max-width: 767px) {
          .appearance-footer .footer-grid { grid-template-columns: 1fr; padding-top: 33.6px; padding-bottom: 33.6px; gap: 38px; }
          .appearance-footer .footer-brand p { max-width: none; }
          .appearance-footer .footer-bottom { flex-direction: column; padding-top: 15.4px; padding-bottom: 15.4px; }
          .appearance-footer .footer-legal { gap: 12px 20px; }
        }
      ` }} />
    </footer>
  );
}
