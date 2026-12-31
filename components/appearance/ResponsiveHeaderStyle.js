import styled, { keyframes } from "styled-components";
import Theme, { getColor, PageContainer } from "@/styles/Theme";
import { MOBILE_HEADER_MAX_WIDTH } from "./headerBreakpoint";

const HEADER_BREAKPOINT = `${MOBILE_HEADER_MAX_WIDTH}px`;

const dropdownFadeIn = keyframes`
  from {
    opacity: 0;
    transform: translateX(-50%) translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
`;

const announcementTicker = keyframes`
  from {
    transform: translate3d(0, 0, 0);
  }
  to {
    transform: translate3d(
      calc(-1 * var(--announcement-shift, 50%)),
      0,
      0
    );
  }
`;

const blockPadding = (value, edge, fallback) => {
  const tokens = String(value || "").trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return fallback;
  if (edge === "bottom" && tokens.length >= 3) return tokens[2];
  return tokens[0];
};

export const HeaderMainWrapper = styled.div`
  padding: 0 10px 0 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
`;

export const HeaderContent = styled(PageContainer)`
  padding-top: ${(props) => blockPadding(props.$sectionPadding, "top", "16px")};
  padding-bottom: ${(props) => blockPadding(props.$sectionPadding, "bottom", "16px")};
  @media (max-width: ${HEADER_BREAKPOINT}) {
    padding-top: ${(props) => blockPadding(props.$sectionPadding, "top", "12px")};
    padding-bottom: ${(props) => blockPadding(props.$sectionPadding, "bottom", "12px")};
  }
`;

export const HeaderWrapper = styled.header`
  position: ${(props) => (props.$preview ? "relative" : "fixed")};
  top: 0;
  left: 0;
  right: 0;
  width: 100%;
  background: ${(props) => {
    if (props.$sectionBg && String(props.$sectionBg).trim())
      return props.$sectionBg;
    return props.$preview ? "rgba(255, 255, 255, 0.98)" : "transparent";
  }};
  padding: 0;
  z-index: ${(props) => (props.$preview ? 0 : 1000)};
  transition:
    background 0.25s ease,
    box-shadow 0.25s ease;
  ${(props) =>
    props.$sectionBorderSize && String(props.$sectionBorderSize).trim()
      ? `
    border-width: ${props.$sectionBorderSize};
    border-style: ${props.$sectionBorderStyle && String(props.$sectionBorderStyle).trim() ? props.$sectionBorderStyle : "solid"};
    border-color: ${props.$sectionBorderColor && String(props.$sectionBorderColor).trim() ? props.$sectionBorderColor : "transparent"};
  `
      : ""}
  ${(props) =>
    props.$sectionShadow && String(props.$sectionShadow).trim()
      ? `box-shadow: ${props.$sectionShadow};`
      : ""}
  &.is-scrolled {
    background: rgba(255, 255, 255, 0.8);
    backdrop-filter: blur(8px);
    box-shadow: ${(props) =>
      props.$sectionShadow && String(props.$sectionShadow).trim()
        ? props.$sectionShadow
        : "0 2px 12px rgba(0, 0, 0, 0.08)"};
  }
`;

export const AnnouncementBar = styled.div`
  width: 100%;
  overflow: hidden;
  color: ${(props) => props.$textColor || "#fff"};
  background: ${(props) => props.$background || "#d92d20"};
`;

export const AnnouncementTrack = styled.div`
  display: flex;
  align-items: center;
  width: max-content;
  white-space: nowrap;
  will-change: transform;
  animation-name: ${announcementTicker};
  animation-duration: ${(props) => props.$speedSeconds || 20}s;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
  animation-direction: ${(props) =>
    props.$direction === "ltr" ? "reverse" : "normal"};
  animation-fill-mode: none;
  &:hover,
  &:focus-within {
    animation-play-state: paused;
  }
  @media (prefers-reduced-motion: reduce) {
    animation: none;
    transform: translate3d(0, 0, 0);
  }
`;

export const AnnouncementSequence = styled.div`
  display: inline-flex;
  align-items: center;
  min-width: max-content;
`;

const AnnouncementItemBase = styled.span`
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  line-height: 1.2;
  padding: 10px ${(props) => props.$paddingX || 24}px;
  font-size: ${(props) => props.$fontSize || 14}px;
  font-weight: ${(props) => props.$fontWeight || "600"};
`;

export const AnnouncementItemText = styled(AnnouncementItemBase)``;

export const AnnouncementItemLink = styled.a`
  color: inherit;
  text-decoration: none;
  &:focus-visible {
    outline: 2px solid rgba(255, 255, 255, 0.85);
    outline-offset: -2px;
  }
  ${AnnouncementItemBase} {
    text-decoration: inherit;
  }
`;

export const AnnouncementDivider = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0.5;
  font-size: ${(props) => props.$fontSize || 14}px;
  font-weight: ${(props) => props.$fontWeight || "600"};
  padding: 0 2px;
`;

export const Logo = styled.a`
  display: flex;
  align-items: center;
  text-decoration: none;
  flex-shrink: 0;
  img {
    display: block;
    height: 44px;
    width: clamp(120px, 11vw, 170px);
    object-fit: contain;
    object-position: left center;
  }
`;

export const Nav = styled.nav`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 40px;
  flex: 1;
  max-width: 100%;
  margin: 0 auto;
  @media (max-width: ${HEADER_BREAKPOINT}) {
    display: none;
  }
`;

const DROPDOWN_GAP = 27.5;

export const NavItem = styled.div`
  position: relative;
  &::after {
    content: "";
    position: absolute;
    top: 100%;
    left: -20px;
    right: -20px;
    height: ${DROPDOWN_GAP}px;
  }
`;

export const NavLink = styled.a`
  color: ${getColor("black")};
  text-decoration: none;
  font-size: 0.95rem;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: color 0.2s ease;
  cursor: pointer;
  &:hover {
    color: ${getColor("black")};
  }
`;

export const Dropdown = styled.div`
  position: absolute;
  top: calc(100% + ${DROPDOWN_GAP}px);
  left: 50%;
  transform: translateX(-50%);
  min-width: 260px;
  background: ${getColor("white")};
  border-radius: 0 0 8px 8px;
  padding: 0;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12);
  border: 1px solid rgba(0, 0, 0, 0.06);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity 0.2s ease,
    visibility 0.2s;
  z-index: 1001;
  ${NavItem}:hover & {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
    animation: ${dropdownFadeIn} 0.2s ease-out forwards;
  }
`;

export const DropdownItem = styled.a`
  display: block;
  padding: 10px 20px;
  color: ${getColor("black")};
  text-decoration: none;
  font-size: 0.9rem;
  font-weight: 500;
  transition:
    background 0.2s ease,
    color 0.2s ease;
  &:hover {
    background: #f5f5f5;
    color: ${getColor("black")};
    &:last-child {
      border-radius: 0 0 8px 8px;
    }
  }
`;

export const DropdownLabel = styled.span`
  display: block;
  padding: 8px 20px 4px;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${getColor("black")};
`;

export const DropdownParentRow = styled.div`
  position: relative;
  display: block;
`;

export const DropdownParentTrigger = styled.span`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 20px;
  color: ${getColor("black")};
  font-size: 0.9rem;
  font-weight: 500;
  cursor: default;
  transition:
    background 0.2s ease,
    color 0.2s ease;
  ${DropdownParentRow}:hover & {
    background: #f5f5f5;
  }
  svg {
    flex-shrink: 0;
    margin-left: 8px;
    opacity: 0.7;
  }
`;

export const DropdownSubmenu = styled.div`
  position: absolute;
  top: 0;
  left: 100%;
  min-width: 240px;
  background: ${getColor("white")};
  border-radius: 0 8px 8px 8px;
  padding: 0;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12);
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-left: none;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity 0.2s ease,
    visibility 0.2s;
  z-index: 1002;
  ${DropdownParentRow}:hover & {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }
`;

export const Chevron = styled.span`
  display: inline-flex;
  align-items: center;
  margin-left: 4px;
  color: inherit;
  svg {
    display: block;
  }
`;

export const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  @media (max-width: ${HEADER_BREAKPOINT}) {
    display: none;
  }
`;

export const SearchBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 30px;
  border: 1px solid rgba(0, 0, 0, 0.14);
  background: ${(props) =>
    props.$headerSearchBgValue || "rgba(255, 255, 255, 0.86)"};
  color: ${(props) => props.$headerSearchTextValue || getColor("black")};
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    background 0.2s ease,
    color 0.2s ease,
    border-color 0.2s ease,
    transform 0.2s ease;
  svg {
    display: block;
    stroke: currentColor;
  }
  &:hover {
    background: ${(props) =>
      props.$headerSearchHoverBgValue ||
      (props.$headerSearchBgValue && props.$headerSearchBgValue !== "transparent"
        ? props.$headerSearchBgValue
        : "#fff")};
    color: ${(props) =>
      props.$headerSearchHoverTextValue ||
      props.$headerSearchTextValue ||
      getColor("black")};
    border-color: rgba(0, 0, 0, 0.24);
    transform: translateY(-1px);
    svg {
      stroke: currentColor;
    }
  }
  &:focus-visible {
    outline: 2px solid rgba(0, 0, 0, 0.3);
    outline-offset: 2px;
  }
`;

export const Btn = styled.a`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: relative;
  padding: 6px 50px 6px 18px;
  min-height: 44px;
  border-radius: 999px;
  white-space: nowrap;
  font-size: 0.95rem;
  font-weight: 600;
  line-height: 1.1;
  text-decoration: none;
  transition:
    background 0.2s,
    box-shadow 0.2s,
    filter 0.2s;
  border: none;
  .btn-label {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    text-align: center;
  }
  &:hover {
    filter: brightness(1.05);
  }
`;

export const IconWrap = styled.span`
  --icon-wrap-size: 34px;
  --icon-size: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  width: var(--icon-wrap-size);
  height: var(--icon-wrap-size);
  min-width: var(--icon-wrap-size);
  min-height: var(--icon-wrap-size);
  flex-shrink: 0;
  background: #fff;
  border-radius: 50%;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  img {
    width: var(--icon-size);
    height: var(--icon-size);
    object-fit: contain;
    display: block;
    vertical-align: middle;
  }
`;

export const BtnMembership = styled(Btn)`
  background: ${(props) => props.$headerMembershipBgValue || "#ffffff"};
  color: ${(props) => props.$headerMembershipTextValue || "#A82D2D"};
  border: 1.5px solid ${(props) => props.$headerMembershipBorderValue || "#A82D2D"};
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  border-radius: 999px;
  padding-left: 20px;
  padding-right: 20px;
  &:hover {
    background: ${(props) =>
      props.$headerMembershipHoverBgValue ||
      props.$headerMembershipBgValue ||
      "#FDF1F1"};
    color: ${(props) =>
      props.$headerMembershipHoverTextValue ||
      props.$headerMembershipTextValue ||
      "#A82D2D"};
    border-color: ${(props) =>
      props.$headerMembershipBorderValue ||
      "#A82D2D"};
    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.12);
  }
  @media (max-width: 1280px) {
    min-height: 40px;
    padding: 5px 16px;
    font-size: 0.9rem;
  }
`;

export const BtnVolunteer = styled(Btn)`
  background: ${(props) => props.$headerCtaBgValue || "transparent"};
  color: ${(props) => props.$headerCtaTextValue || "currentColor"};
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  border-radius: 999px;
  padding-left: 18px;
  padding-right: 50px;
  ${IconWrap} {
    --icon-wrap-size: 34px;
    --icon-size: 14px;
  }
  &:hover {
    background: ${(props) =>
      props.$headerCtaHoverBgValue ||
      props.$headerCtaBgValue ||
      "transparent"};
    color: ${(props) =>
      props.$headerCtaHoverTextValue ||
      props.$headerCtaTextValue ||
      "currentColor"};
    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.12);
  }
  @media (max-width: 1280px) {
    min-height: 40px;
    padding: 5px 45px 5px 15px;
    font-size: 0.9rem;
    ${IconWrap} {
      --icon-wrap-size: 31px;
      --icon-size: 14px;
    }
  }
`;

export const BtnDonate = styled(Btn)`
  background: ${(props) => props.$headerDonateBgValue || "transparent"};
  color: ${(props) => props.$headerDonateTextValue || "currentColor"};
  box-shadow: 0 6px 16px rgba(122, 22, 17, 0.22);
  border-radius: 999px;
  padding-left: 20px;
  padding-right: 50px;
  ${IconWrap} {
    --icon-wrap-size: 34px;
    --icon-size: 14px;
  }
  &:hover {
    background: ${(props) =>
      props.$headerDonateHoverBgValue ||
      props.$headerDonateBgValue ||
      "transparent"};
    color: ${(props) =>
      props.$headerDonateHoverTextValue ||
      props.$headerDonateTextValue ||
      "currentColor"};
    box-shadow: 0 8px 18px rgba(122, 22, 17, 0.26);
  }
  @media (max-width: 1280px) {
    min-height: 40px;
    padding: 5px 45px 5px 16px;
    font-size: 0.9rem;
    ${IconWrap} {
      --icon-wrap-size: 31px;
      --icon-size: 14px;
    }
  }
`;

export const HamburgerBtn = styled.button`
  display: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: ${getColor("black")};
  cursor: pointer;
  transition: background 0.2s;
  &:hover {
    background: rgba(0, 0, 0, 0.06);
  }
  @media (max-width: ${HEADER_BREAKPOINT}) {
    display: flex;
    flex: 0 0 44px;
  }
`;

export const MobileQuickActions = styled.div`
  display: none;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
  @media (max-width: ${HEADER_BREAKPOINT}) {
    display: flex;
  }
`;

export const MobileQuickActionBtn = styled.a`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex: 0 0 44px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid rgba(250, 246, 239, 0.32);
  background: transparent;
  color: inherit;
  text-decoration: none;
  cursor: pointer;
  transition:
    transform 0.25s,
    border-color 0.25s;
  img {
    width: 20px;
    height: 20px;
    object-fit: contain;
    display: block;
  }
  &:hover {
    transform: translateY(-2px);
    border-color: currentColor;
  }
`;

export const MobileOverlay = styled.div`
  display: none;
  position: ${(props) => (props.$preview ? "absolute" : "fixed")};
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  z-index: ${(props) => (props.$preview ? 1 : 1002)};
  opacity: ${(props) => (props.$open ? 1 : 0)};
  visibility: ${(props) => (props.$open ? "visible" : "hidden")};
  transition:
    opacity 0.2s,
    visibility 0.2s;
  @media (max-width: ${HEADER_BREAKPOINT}) {
    display: block;
  }
`;

export const MobileMenu = styled.div`
  display: none;
  position: ${(props) => (props.$preview ? "absolute" : "fixed")};
  top: 0;
  right: 0;
  bottom: 0;
  width: min(320px, 85vw);
  background: ${(props) => props.$headerBgValue || "transparent"};
  /* Only while it's open: closed, it waits just off-screen and its shadow darkened the page's right edge. */
  box-shadow: ${(props) => (props.$open ? "-4px 0 24px rgba(0, 0, 0, 0.3)" : "none")};
  z-index: ${(props) => (props.$preview ? 2 : 1003)};
  padding: 80px 24px 24px;
  overflow-y: auto;
  overflow-x: hidden;
  transform: translateX(${(props) => (props.$open ? "0" : "100%")});
  /* Hidden as well, or Tab goes through the whole closed menu off the screen. */
  visibility: ${(props) => (props.$open ? "visible" : "hidden")};
  transition: transform 0.25s ease, visibility 0s linear ${(props) => (props.$open ? "0s" : "0.25s")};
  @media (max-width: ${HEADER_BREAKPOINT}) {
    display: block;
    padding: 20px;
    background: #fff;
  }
`;

export const MobileMenuHeader = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 20px;
  border-bottom: none;
  &::after {
    content: "";
    position: absolute;
    left: -20px;
    right: -20px;
    bottom: 0;
    height: 1px;
    background: rgba(42, 40, 62, 0.12);
  }
`;

export const MobileMenuLogo = styled.a`
  display: block;
  text-decoration: none;
  color: ${getColor("black")};
  img {
    display: block;
    max-height: 40px;
    width: auto;
    object-fit: contain;
  }
`;

export const MobileMenuCloseBtn = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: ${getColor("black")};
  cursor: pointer;
  transition: background 0.2s;
  &:hover {
    background: rgba(0, 0, 0, 0.1);
  }
`;

export const MobileNav = styled.nav`
  display: flex;
  flex-direction: column;
  gap: 0;
`;

export const MobileNavLink = styled.a`
  display: block;
  padding: 14px 0;
  color: ${getColor("black")};
  text-decoration: none;
  font-size: 1rem;
  font-weight: 500;
  border-bottom: 1px solid ${getColor("themeBorder")};
  &:hover {
    opacity: 0.9;
  }
`;

export const MobileNavItem = styled.div`
  border-bottom: 1px solid ${getColor("themeBorder")};
`;

export const MobileAccordionTrigger = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 14px 0;
  background: none;
  border: none;
  color: ${getColor("black")};
  font-size: 1rem;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  &:hover {
    opacity: 0.9;
  }
  svg {
    flex-shrink: 0;
    margin-left: 8px;
    transition: transform 0.2s ease;
    transform: rotate(${(props) => (props.$open ? "180deg" : "0")});
  }
`;

/* Opens to the height of its own list. A fixed maximum cut off the last links
   of a long submenu. Closed, its links are out of the tab order. */
export const MobileAccordionContent = styled.div`
  display: grid;
  grid-template-rows: ${(props) => (props.$open ? "1fr" : "0fr")};
  visibility: ${(props) => (props.$open ? "visible" : "hidden")};
  transition: grid-template-rows 0.25s ease, visibility 0.25s;
  > div {
    min-height: 0;
    overflow: hidden;
  }
`;

export const MobileNavLabel = styled.span`
  display: block;
  padding: 12px 0 6px;
  color: ${getColor("black")};
  font-size: 1rem;
  font-weight: 500;
  opacity: 0.9;
  cursor: default;
`;

export const MobileSubLink = styled.a`
  display: block;
  padding: 10px 0 10px 16px;
  color: ${getColor("black")};
  text-decoration: none;
  font-size: 0.9rem;
  &:hover {
    color: ${getColor("black")};
  }
`;

export const MobileSubLinkNested = styled(MobileSubLink)`
  padding-left: 28px;
  font-size: 0.85rem;
`;

export const MobileActions = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 24px;
`;

export const MobileBtn = styled(Btn)`
  justify-content: center;
  width: 100%;
  padding: 10px 18px;
`;

export const MobileBtnSearch = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 10px 18px;
  border-radius: 999px;
  font-size: 0.9rem;
  font-weight: 600;
  border: 1px solid rgba(0, 0, 0, 0.14);
  background: ${(props) => props.$headerSearchBgValue || "#fff"};
  color: ${(props) => props.$headerSearchTextValue || getColor("black")};
  cursor: pointer;
  transition:
    background 0.2s ease,
    color 0.2s ease,
    border-color 0.2s ease;
  svg {
    display: block;
    stroke: currentColor;
  }
  &:hover {
    background: ${(props) =>
      props.$headerSearchHoverBgValue ||
      (props.$headerSearchBgValue && props.$headerSearchBgValue !== "transparent"
        ? props.$headerSearchBgValue
        : "#fafafa")};
    color: ${(props) =>
      props.$headerSearchHoverTextValue ||
      props.$headerSearchTextValue ||
      getColor("black")};
    border-color: rgba(0, 0, 0, 0.24);
    svg {
      stroke: currentColor;
    }
  }
  &:focus-visible {
    outline: 2px solid rgba(0, 0, 0, 0.3);
    outline-offset: 2px;
  }
`;

export const MobileBtnMembership = styled(MobileBtn)`
  background: ${(props) => props.$headerMembershipBgValue || "#ffffff"};
  color: ${(props) => props.$headerMembershipTextValue || "#A82D2D"};
  border: 1.5px solid ${(props) => props.$headerMembershipBorderValue || "#A82D2D"};
  border-radius: 999px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  transition:
    background 0.2s ease,
    color 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;
  &:hover {
    background: ${(props) =>
      props.$headerMembershipHoverBgValue ||
      props.$headerMembershipBgValue ||
      "#FDF1F1"};
    color: ${(props) =>
      props.$headerMembershipHoverTextValue ||
      props.$headerMembershipTextValue ||
      "#A82D2D"};
    border-color: ${(props) =>
      props.$headerMembershipBorderValue ||
      "#A82D2D"};
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  }
`;

export const MobileBtnVolunteer = styled(MobileBtn)`
  background: ${(props) => props.$headerCtaBgValue || "transparent"};
  color: ${(props) => props.$headerCtaTextValue || "currentColor"};
  border-radius: 999px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  transition:
    background 0.2s ease,
    color 0.2s ease,
    box-shadow 0.2s ease;
  &:hover {
    background: ${(props) =>
      props.$headerCtaHoverBgValue ||
      props.$headerCtaBgValue ||
      "transparent"};
    color: ${(props) =>
      props.$headerCtaHoverTextValue ||
      props.$headerCtaTextValue ||
      "currentColor"};
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  }
`;

export const MobileBtnDonate = styled(MobileBtn)`
  background: ${(props) => props.$headerDonateBgValue || "transparent"};
  color: ${(props) => props.$headerDonateTextValue || "currentColor"};
  border-radius: 999px;
  box-shadow: 0 6px 16px rgba(122, 22, 17, 0.22);
  transition:
    background 0.2s ease,
    color 0.2s ease,
    box-shadow 0.2s ease;
  &:hover {
    background: ${(props) =>
      props.$headerDonateHoverBgValue ||
      props.$headerDonateBgValue ||
      "transparent"};
    color: ${(props) =>
      props.$headerDonateHoverTextValue ||
      props.$headerDonateTextValue ||
      "currentColor"};
    box-shadow: 0 8px 18px rgba(122, 22, 17, 0.26);
  }
`;

export const SearchOverlay = styled.div`
  position: ${(props) => (props.$preview ? "absolute" : "fixed")};
  inset: 0;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: clamp(84px, 14vh, 130px) 16px 18px;
  background: rgba(10, 15, 25, 0.6);
  z-index: ${(props) => (props.$preview ? 5 : 1400)};
  opacity: ${(props) => (props.$open ? 1 : 0)};
  visibility: ${(props) => (props.$open ? "visible" : "hidden")};
  pointer-events: ${(props) => (props.$open ? "auto" : "none")};
  transition:
    opacity 0.25s ease,
    visibility 0.25s ease;
  @media (max-width: ${HEADER_BREAKPOINT}) {
    padding-top: 72px;
  }
`;

export const SearchPanel = styled.div`
  width: min(840px, 100%);
  max-height: min(70vh, 640px);
  background: #fff;
  border-radius: 18px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 26px 60px rgba(0, 0, 0, 0.22);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform: ${(props) =>
    props.$open ? "translateY(0) scale(1)" : "translateY(12px) scale(0.98)"};
  opacity: ${(props) => (props.$open ? 1 : 0)};
  transition:
    transform 0.28s cubic-bezier(0.2, 0.85, 0.32, 1),
    opacity 0.2s ease;
  @media (max-width: ${HEADER_BREAKPOINT}) {
    max-height: calc(100vh - 96px);
    border-radius: 14px;
  }
`;

export const SearchTopRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
  padding: 14px 16px;
`;

export const SearchTopIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgba(0, 0, 0, 0.55);
  flex-shrink: 0;
`;

export const SearchInput = styled.input`
  flex: 1;
  border: none;
  background: transparent;
  color: ${getColor("black")};
  font-size: 1rem;
  font-weight: 500;
  min-width: 0;
  outline: none;
  &::placeholder {
    color: rgba(0, 0, 0, 0.45);
    font-weight: 400;
  }
`;

export const SearchCloseBtn = styled.button`
  width: 34px;
  height: 34px;
  border: none;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  color: rgba(0, 0, 0, 0.65);
  cursor: pointer;
  transition: background 0.2s ease;
  &:hover {
    background: rgba(0, 0, 0, 0.07);
  }
`;

export const SearchResults = styled.div`
  overflow-y: auto;
  overflow-x: hidden;
  padding: 8px 8px 12px;
`;

export const SearchResultLink = styled.a`
  display: block;
  text-decoration: none;
  border-radius: 12px;
  padding: 12px 14px;
  margin: 4px 0;
  color: ${getColor("black")};
  transition: background 0.2s ease;
  &:hover {
    background: rgba(0, 0, 0, 0.05);
  }
`;

export const SearchResultType = styled.span`
  display: inline-flex;
  align-items: center;
  text-transform: uppercase;
  font-size: 0.67rem;
  letter-spacing: 0.08em;
  font-weight: 700;
  color: #8c1c13;
  margin-bottom: 4px;
`;

export const SearchResultTitle = styled.div`
  font-size: 0.97rem;
  font-weight: 600;
  line-height: 1.35;
`;

export const SearchResultMeta = styled.div`
  margin-top: 4px;
  font-size: 0.83rem;
  color: rgba(0, 0, 0, 0.57);
  line-height: 1.4;
`;

export const SearchState = styled.div`
  padding: 24px 18px 20px;
  color: rgba(0, 0, 0, 0.65);
  font-size: 0.95rem;
  line-height: 1.5;
`;

export const SearchViewAllLink = styled.a`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 8px 4px 4px;
  padding: 12px 14px;
  background: rgba(168, 45, 45, 0.06);
  border: 1px solid rgba(168, 45, 45, 0.16);
  border-radius: 12px;
  color: #a82d2d !important;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none !important;
  cursor: pointer;
  transition: background 0.2s ease, transform 0.2s ease;
  &:hover {
    background: rgba(168, 45, 45, 0.12);
    transform: translateY(-1px);
  }
`;
