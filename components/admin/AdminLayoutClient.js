"use client";

import InlineStyle from "@/components/common/InlineStyle";
import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ConfigProvider,
  Layout,
  Menu,
  Button,
  Dropdown,
  Space,
  Badge,
  Avatar,
  Popover,
  List,
  Typography,
  Divider,
  Tooltip,
} from "antd";
import {
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  DashboardOutlined,
  FileTextOutlined,
  BookOutlined,
  AppstoreOutlined,
  BgColorsOutlined,
  InsertRowAboveOutlined,
  NotificationOutlined,
  InsertRowBelowOutlined,
  MenuOutlined,
  RobotOutlined,
  ShareAltOutlined,
  FormOutlined,
  SlidersOutlined,
  BorderOutlined,
  CalendarOutlined,
  PictureOutlined,
  FolderOpenOutlined,
  CompressOutlined,
  SettingOutlined,
  GlobalOutlined,
  FileProtectOutlined,
  FileDoneOutlined,
  ScheduleOutlined,
  UserAddOutlined,
  SendOutlined,
  ExportOutlined,
  TagsOutlined,
  CommentOutlined,
  InboxOutlined,
  ContactsOutlined,
  TeamOutlined,
  MailOutlined,
  UserOutlined,
  LogoutOutlined,
  BellOutlined,
  ClockCircleOutlined,
  MessageOutlined,
  DollarOutlined,
  CloseOutlined,
  SafetyCertificateOutlined,
  SolutionOutlined,
  QuestionCircleOutlined,
  ReadOutlined,
  IdcardOutlined,
} from "@ant-design/icons";
import { signOut } from "next-auth/react";
import { roleLabelFromKey } from "@/lib/rbac/constants";
import { canAccessMenu } from "@/lib/rbac/clientPermissions";
import { AdminAuthProvider } from "@/components/admin/AdminAuthContext";
import AdminGlobalSearch from "@/components/admin/search/AdminGlobalSearch";
import { adminScreenTitle } from "@/components/admin/search/adminSearchScreens";
import {
  ADMIN_LOADING_STYLE,
  AdminLoadingSpinner,
} from "@/components/admin/loading/AdminLoading";
import {
  clearStoredAdminFilters,
  isRecentAdminPopState,
  markAdminHistoryNavigation,
} from "@/lib/adminSearchState";

const { Header, Content } = Layout;

const SIDEBAR_WIDTH = 248;

// antd's own wording names the field by its key ("'roleKey' is required").
const FORM_MESSAGES = {
  required: "Please fill in ${label}",
  types: { email: "Please enter a valid email address", url: "Please enter a full web address, starting with https://" },
};
const HEADER_HEIGHT = 64;
const MOBILE_BREAKPOINT = 992;
const ADMIN_ROUTE_LOADER_DELAY_MS = 60;
const ADMIN_ROUTE_LOADER_MIN_MS = 280;
const ADMIN_ROUTE_LOADER_POST_PATHNAME_SETTLE_MS = 160;
const ADMIN_ROUTE_LOADER_MAX_MS = 3500;
const ADMIN_NOTIFICATION_POLL_MS = 15000;
const ADMIN_FETCH_CACHE_TTL_MS = 12000;
const ADMIN_FETCH_CACHE_MAX_ENTRIES = 120;
const COMPONENTS_ADMIN_ROUTE = "/admin/components";
const ADMIN_NOTIFICATIONS_CLEARED_AT_PREFIX = "mesco-admin-notifications-cleared-at";

const linkStyle = { textDecoration: "none" };

// Grouped like the simplified admin agreed with MESCO (UAT3 ADM-04, mockup in
// docs/Client-UAT/UAT3/DEMO UIS/admin-panel-mockup.html). Leaf keys stay equal
// to their URLs: permissions (MENU_PERMISSIONS), highlighting and admin search
// all key off them. "Add post" / "Add event" live on the list pages and in
// Ctrl K search.
const baseMenuItems = [
  {
    key: "/admin",
    icon: <DashboardOutlined />,
    label: (
      <Link href="/admin" style={linkStyle}>
        Dashboard
      </Link>
    ),
  },
  {
    key: "group:admin:content",
    icon: <FileTextOutlined />,
    label: "Content",
    children: [
      {
        key: "/admin/pages",
        icon: <FileTextOutlined />,
        label: (
          <Link href="/admin/pages" style={linkStyle}>
            Pages
          </Link>
        ),
      },
      {
        key: "/admin/blogs",
        icon: <BookOutlined />,
        label: (
          <Link href="/admin/blogs" style={linkStyle}>
            Blog posts
          </Link>
        ),
      },
      {
        key: "/admin/blog-categories",
        icon: <TagsOutlined />,
        label: (
          <Link href="/admin/blog-categories" style={linkStyle}>
            Blog categories
          </Link>
        ),
      },
      {
        key: "/admin/blog-comments",
        icon: <CommentOutlined />,
        label: (
          <Link href="/admin/blog-comments" style={linkStyle}>
            Blog comments
          </Link>
        ),
      },
      {
        key: "/admin/events",
        icon: <CalendarOutlined />,
        label: (
          <Link href="/admin/events" style={linkStyle}>
            Events
          </Link>
        ),
      },
      {
        key: COMPONENTS_ADMIN_ROUTE,
        icon: <AppstoreOutlined />,
        label: (
          <Link href={COMPONENTS_ADMIN_ROUTE} style={linkStyle}>
            Components
          </Link>
        ),
      },
    ],
  },
  {
    key: "group:admin:site-content",
    icon: <TeamOutlined />,
    label: "Site content",
    children: [
      {
        key: "/admin/team",
        icon: <TeamOutlined />,
        label: (
          <Link href="/admin/team" style={linkStyle}>
            Team
          </Link>
        ),
      },
      {
        key: "/admin/testimonials",
        icon: <CommentOutlined />,
        label: (
          <Link href="/admin/testimonials" style={linkStyle}>
            Testimonials
          </Link>
        ),
      },
      {
        key: "/admin/faqs",
        icon: <QuestionCircleOutlined />,
        label: (
          <Link href="/admin/faqs" style={linkStyle}>
            FAQs
          </Link>
        ),
      },
      {
        key: "/admin/gallery",
        icon: <PictureOutlined />,
        label: (
          <Link href="/admin/gallery" style={linkStyle}>
            Gallery
          </Link>
        ),
      },
      {
        key: "/admin/sliders",
        icon: <SlidersOutlined />,
        label: (
          <Link href="/admin/sliders" style={linkStyle}>
            Sliders
          </Link>
        ),
      },
      {
        key: "/admin/popups",
        icon: <BorderOutlined />,
        label: (
          <Link href="/admin/popups" style={linkStyle}>
            Popups
          </Link>
        ),
      },
      {
        key: "/admin/alumni",
        icon: <IdcardOutlined />,
        label: (
          <Link href="/admin/alumni" style={linkStyle}>
            Alumni
          </Link>
        ),
      },
    ],
  },
  {
    key: "group:admin:appearance",
    icon: <BgColorsOutlined />,
    label: "Appearance",
    children: [
      {
        key: "/admin/appearance/header",
        icon: <InsertRowAboveOutlined />,
        label: (
          <Link href="/admin/appearance/header" style={linkStyle}>
            Header
          </Link>
        ),
      },
      {
        key: "/admin/appearance/header-ribbon",
        icon: <NotificationOutlined />,
        label: (
          <Link href="/admin/appearance/header-ribbon" style={linkStyle}>
            Header ribbon
          </Link>
        ),
      },
      {
        key: "/admin/appearance/footer",
        icon: <InsertRowBelowOutlined />,
        label: (
          <Link href="/admin/appearance/footer" style={linkStyle}>
            Footer
          </Link>
        ),
      },
      {
        key: "/admin/menus",
        icon: <MenuOutlined />,
        label: (
          <Link href="/admin/menus" style={linkStyle}>
            Menus
          </Link>
        ),
      },
      {
        key: "/admin/chatbot",
        icon: <RobotOutlined />,
        label: (
          <Link href="/admin/chatbot" style={linkStyle}>
            Chatbot
          </Link>
        ),
      },
      {
        key: "/admin/social-wall",
        icon: <ShareAltOutlined />,
        label: (
          <Link href="/admin/social-wall" style={linkStyle}>
            Social wall
          </Link>
        ),
      },
    ],
  },
  {
    key: "group:admin:media",
    icon: <PictureOutlined />,
    label: "Media",
    children: [
      {
        key: "/admin/media",
        icon: <FolderOpenOutlined />,
        label: (
          <Link href="/admin/media" style={linkStyle}>
            Library
          </Link>
        ),
      },
      {
        key: "/admin/media/bulk-optimize",
        icon: <CompressOutlined />,
        label: (
          <Link href="/admin/media/bulk-optimize" style={linkStyle}>
            Bulk optimize
          </Link>
        ),
      },
      {
        key: "/admin/media/settings",
        icon: <SettingOutlined />,
        label: (
          <Link href="/admin/media/settings" style={linkStyle}>
            Media settings
          </Link>
        ),
      },
    ],
  },
  {
    key: "group:admin:inbox",
    icon: <InboxOutlined />,
    label: "Inbox",
    children: [
      {
        key: "/admin/donations",
        icon: <DollarOutlined />,
        label: (
          <Link href="/admin/donations" style={linkStyle}>
            Donations
          </Link>
        ),
      },
      {
        key: "/admin/contacts",
        icon: <ContactsOutlined />,
        label: (
          <Link href="/admin/contacts" style={linkStyle}>
            Contact messages
          </Link>
        ),
      },
      {
        key: "/admin/volunteer-form",
        icon: <UserAddOutlined />,
        label: (
          <Link href="/admin/volunteer-form" style={linkStyle}>
            Volunteer forms
          </Link>
        ),
      },
      {
        key: "/admin/volunteers-feedback",
        icon: <MessageOutlined />,
        label: (
          <Link href="/admin/volunteers-feedback" style={linkStyle}>
            Volunteer feedback
          </Link>
        ),
      },
      {
        key: "/admin/event-registrations",
        icon: <ScheduleOutlined />,
        label: (
          <Link href="/admin/event-registrations" style={linkStyle}>
            Event registrations
          </Link>
        ),
      },
      {
        key: "/admin/career-submissions",
        icon: <SolutionOutlined />,
        label: (
          <Link href="/admin/career-submissions" style={linkStyle}>
            Career applications
          </Link>
        ),
      },
      {
        key: "/admin/internship-submissions",
        icon: <SolutionOutlined />,
        label: (
          <Link href="/admin/internship-submissions" style={linkStyle}>
            Internship applications
          </Link>
        ),
      },
      {
        key: "/admin/subscribers",
        icon: <MailOutlined />,
        label: (
          <Link href="/admin/subscribers" style={linkStyle}>
            Subscribers
          </Link>
        ),
      },
    ],
  },
  {
    key: "group:admin:outreach",
    icon: <SendOutlined />,
    label: "Outreach",
    children: [
      {
        key: "/admin/form-builder",
        icon: <FormOutlined />,
        label: (
          <Link href="/admin/form-builder" style={linkStyle}>
            Form builder
          </Link>
        ),
      },
      {
        key: "/admin/push-notifications",
        icon: <BellOutlined />,
        label: (
          <Link href="/admin/push-notifications" style={linkStyle}>
            Push notifications
          </Link>
        ),
      },
    ],
  },
  {
    key: "group:admin:system",
    icon: <SettingOutlined />,
    label: "System",
    children: [
      {
        key: "/admin/users",
        icon: <UserOutlined />,
        label: (
          <Link href="/admin/users" style={linkStyle}>
            Users
          </Link>
        ),
      },
      {
        key: "/admin/rbac/roles",
        icon: <SafetyCertificateOutlined />,
        label: (
          <Link href="/admin/rbac/roles" style={linkStyle}>
            Roles & permissions
          </Link>
        ),
      },
      {
        key: "/admin/settings/admin-theme",
        icon: <SettingOutlined />,
        label: (
          <Link href="/admin/settings/admin-theme" style={linkStyle}>
            Admin theme
          </Link>
        ),
      },
      {
        key: "/admin/settings/frontend-theme",
        icon: <BgColorsOutlined />,
        label: (
          <Link href="/admin/settings/frontend-theme" style={linkStyle}>
            Frontend theme
          </Link>
        ),
      },
      {
        key: "/admin/settings/sitemap",
        icon: <GlobalOutlined />,
        label: (
          <Link href="/admin/settings/sitemap" style={linkStyle}>
            Sitemap
          </Link>
        ),
      },
      {
        key: "/admin/settings/robots",
        icon: <FileProtectOutlined />,
        label: (
          <Link href="/admin/settings/robots" style={linkStyle}>
            Robots
          </Link>
        ),
      },
      {
        key: "/admin/settings/donation-receipt",
        icon: <FileDoneOutlined />,
        label: (
          <Link href="/admin/settings/donation-receipt" style={linkStyle}>
            Receipts
          </Link>
        ),
      },
    ],
  },
  {
    key: "/admin/documentation",
    icon: <ReadOutlined />,
    label: (
      <Link href="/admin/documentation" style={linkStyle}>
        Documentation
      </Link>
    ),
  },
];

function filterMenuItemsByPermission(items, authContext) {
  return items
    .map((item) => {
      if (Array.isArray(item.children)) {
        const children = filterMenuItemsByPermission(item.children, authContext);
        return children.length > 0 ? { ...item, children } : null;
      }
      return canAccessMenu(authContext, item.key) ? item : null;
    })
    .filter(Boolean);
}

/** Every leaf key (a URL) in the menu tree. */
function collectLeafKeys(items, out = []) {
  for (const item of items) {
    if (Array.isArray(item.children)) collectLeafKeys(item.children, out);
    else if (typeof item.key === "string" && item.key.startsWith("/admin")) out.push(item.key);
  }
  return out;
}

/**
 * The menu entry for a screen with no entry of its own (an editor or "new"
 * page): the longest leaf whose URL is a parent of it, e.g. /admin/blogs/new
 * → Blog posts. "/admin" itself only matches the dashboard exactly.
 */
function findClosestLeafKey(items, pathname) {
  const path = String(pathname || "");
  let best = "";
  for (const key of collectLeafKeys(items)) {
    if (key === "/admin") continue;
    if ((path === key || path.startsWith(`${key}/`)) && key.length > best.length) best = key;
  }
  return best || path;
}

const OPEN_GROUPS_STORAGE_KEY = "mesco-admin-open-groups";

function findOpenMenuKeys(items, selectedKey, parents = []) {
  for (const item of items) {
    if (item.key === selectedKey) return parents;
    if (Array.isArray(item.children)) {
      const match = findOpenMenuKeys(item.children, selectedKey, [
        ...parents,
        item.key,
      ]);
      if (match) return match;
    }
  }
  return null;
}

const DEFAULT_ADMIN_THEME = {
  adminSiteName: "",
  adminLogoUrl: "",
  adminTextColor: "#333333",
  adminBorderColor: "rgba(0,0,0,0.06)",
  adminCtaBgColor: "#1677ff",
  adminCtaTextColor: "#ffffff",
  adminCtaHoverBgColor: "",
  adminCtaHoverTextColor: "",
  adminSidebarBg: "#ffffff",
  adminSidebarText: "rgba(0,0,0,0.65)",
  adminSidebarHoverBg: "rgba(0,0,0,0.04)",
  adminSidebarHoverText: "#1677ff",
  adminSidebarActiveBg: "#e6f4ff",
  adminSidebarActiveText: "#1677ff",
  adminLoaderColor: "#1677ff",
  adminLoaderBgColor: "rgba(255,255,255,0.5)",
};

export default function AdminLayoutClient({
  children,
  userName,
  userEmail = "",
  userId = "",
  userRole,
  userRoleKey,
  permissionKeys = [],
  initialAdminTheme = null,
}) {
  const router = useRouter();
  const normalizedRoleKey = String(userRoleKey || userRole || "").trim().toLowerCase();
  const roleLabel = userRole || roleLabelFromKey(normalizedRoleKey);
  const [collapsed, setCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  const [adminTheme, setAdminTheme] = useState(() => {
    if (!initialAdminTheme || typeof initialAdminTheme !== "object") return DEFAULT_ADMIN_THEME;
    const next = { ...DEFAULT_ADMIN_THEME };
    for (const key of Object.keys(DEFAULT_ADMIN_THEME)) {
      if (initialAdminTheme[key] !== undefined && initialAdminTheme[key] !== "") {
        next[key] = initialAdminTheme[key];
      }
    }
    return next;
  });
  const [notifications, setNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [bellShake, setBellShake] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);
  const routeLoadingRef = useRef(false);
  const routeStartedAtRef = useRef(0);
  const routeShowTimerRef = useRef(null);
  const routeHideTimerRef = useRef(null);
  const routeSettleTimerRef = useRef(null);
  const routeMaxTimerRef = useRef(null);
  const prevCountRef = useRef(0);
  const adminFetchCacheRef = useRef(new Map());
  const adminFetchInFlightRef = useRef(new Map());
  const notificationClearStorageKey = `${ADMIN_NOTIFICATIONS_CLEARED_AT_PREFIX}:${encodeURIComponent(
    String(userName || normalizedRoleKey || "admin").trim().toLowerCase(),
  )}`;
  const applyAdminTheme = useCallback((data) => {
    const next = { ...DEFAULT_ADMIN_THEME };
    if (data && typeof data === "object") {
      for (const key of Object.keys(DEFAULT_ADMIN_THEME)) {
        if (data[key] !== undefined && data[key] !== "") {
          next[key] = data[key];
        }
      }
    }
    setAdminTheme(next);
  }, []);

  const clearRouteLoaderTimers = useCallback(() => {
    if (routeShowTimerRef.current) {
      window.clearTimeout(routeShowTimerRef.current);
      routeShowTimerRef.current = null;
    }
    if (routeHideTimerRef.current) {
      window.clearTimeout(routeHideTimerRef.current);
      routeHideTimerRef.current = null;
    }
    if (routeSettleTimerRef.current) {
      window.clearTimeout(routeSettleTimerRef.current);
      routeSettleTimerRef.current = null;
    }
    if (routeMaxTimerRef.current) {
      window.clearTimeout(routeMaxTimerRef.current);
      routeMaxTimerRef.current = null;
    }
  }, []);

  const startRouteLoader = useCallback(() => {
    if (routeLoadingRef.current || routeShowTimerRef.current) return;
    clearRouteLoaderTimers();
    routeShowTimerRef.current = window.setTimeout(() => {
      routeStartedAtRef.current = Date.now();
      routeLoadingRef.current = true;
      setRouteLoading(true);
      routeMaxTimerRef.current = window.setTimeout(() => {
        routeLoadingRef.current = false;
        setRouteLoading(false);
        routeMaxTimerRef.current = null;
      }, ADMIN_ROUTE_LOADER_MAX_MS);
      routeShowTimerRef.current = null;
    }, ADMIN_ROUTE_LOADER_DELAY_MS);
  }, [clearRouteLoaderTimers]);

  const stopRouteLoader = useCallback(() => {
    if (routeSettleTimerRef.current) {
      window.clearTimeout(routeSettleTimerRef.current);
      routeSettleTimerRef.current = null;
    }
    if (routeMaxTimerRef.current) {
      window.clearTimeout(routeMaxTimerRef.current);
      routeMaxTimerRef.current = null;
    }
    if (routeShowTimerRef.current) {
      window.clearTimeout(routeShowTimerRef.current);
      routeShowTimerRef.current = null;
    }
    if (!routeLoadingRef.current) return;
    const elapsed = Date.now() - routeStartedAtRef.current;
    const wait = Math.max(0, ADMIN_ROUTE_LOADER_MIN_MS - elapsed);
    if (routeHideTimerRef.current) {
      window.clearTimeout(routeHideTimerRef.current);
      routeHideTimerRef.current = null;
    }
    routeHideTimerRef.current = window.setTimeout(() => {
      routeLoadingRef.current = false;
      setRouteLoading(false);
      routeHideTimerRef.current = null;
    }, wait);
  }, []);

  // Fetch admin theme settings
  useEffect(() => {
    const handleAdminThemeUpdated = (event) => {
      applyAdminTheme(event?.detail);
    };
    fetch("/api/theme")
      .then((res) => (res.ok ? res.json() : {}))
      .then((data) => applyAdminTheme(data))
      .catch(() => {});
    window.addEventListener("admin-theme-updated", handleAdminThemeUpdated);
    return () =>
      window.removeEventListener("admin-theme-updated", handleAdminThemeUpdated);
  }, [applyAdminTheme]);

  // Flag browser back/forward so list pages only restore their search box then.
  useEffect(() => {
    const handlePopState = () => markAdminHistoryNavigation();
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Open every admin screen at the top. Next.js doesn't always do it here: a
  // long list swaps to a short loading placeholder, the browser clamps the
  // scroll, and when the editor fills in, scroll anchoring pushes the view back
  // down to where the list was (T3 report: page editor opened ~1100px down).
  // Back/forward and #anchors keep their position; same-path query changes
  // (filters, search terms) don't count as a new screen.
  const lastPathnameRef = useRef(pathname);
  useEffect(() => {
    if (lastPathnameRef.current === pathname) return;
    lastPathnameRef.current = pathname;
    if (isRecentAdminPopState() || window.location.hash) return;
    window.scrollTo(0, 0);
  }, [pathname]);

  // Every screen had the site's name in the browser tab. Next.js puts it back when it changes screens, hence the observer.
  useEffect(() => {
    // A slider is edited on a Components screen, opened from Sliders.
    const fromSliders = new URLSearchParams(window.location.search).get("from") === "sliders";
    const title = adminScreenTitle(fromSliders ? "/admin/sliders" : pathname);
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname]);

  // Responsive detection
  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth < MOBILE_BREAKPOINT;
      setIsMobile(mobile);
      if (mobile) setCollapsed(true);
      else setMobileOpen(false);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // Close mobile sidebar on route change
  useEffect(() => {
    if (isMobile) setMobileOpen(false);
    if (routeSettleTimerRef.current) {
      window.clearTimeout(routeSettleTimerRef.current);
      routeSettleTimerRef.current = null;
    }
    // Let destination content mount, then close the transition loader quickly.
    if (routeLoadingRef.current) {
      routeSettleTimerRef.current = window.setTimeout(() => {
        if (routeLoadingRef.current) {
          stopRouteLoader();
        }
        routeSettleTimerRef.current = null;
      }, ADMIN_ROUTE_LOADER_POST_PATHNAME_SETTLE_MS);
    }
  }, [pathname, isMobile, stopRouteLoader]);

  // Single global admin route loader for sidebar/link/programmatic navigation.
  useEffect(() => {
    const isAdminHref = (href) =>
      typeof href === "string" && href.startsWith("/admin");

    const onClickCapture = (event) => {
      if (event.defaultPrevented) return;
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target?.closest?.("a[href]");
      if (!anchor) return;
      if (anchor.hasAttribute("download")) return;
      if ((anchor.getAttribute("target") || "").toLowerCase() === "_blank") return;
      const raw = anchor.getAttribute("href") || "";
      if (!raw || raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("tel:")) return;
      let url;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (!isAdminHref(url.pathname)) return;
      // Only show route transition loader for real page-path transitions.
      if (url.pathname === window.location.pathname) return;
      startRouteLoader();
    };

    const originalPushState = window.history.pushState;
    const originalReplaceState = window.history.replaceState;
    const originalFetch = window.fetch;
    const adminFetchCache = adminFetchCacheRef.current;
    const adminFetchInFlight = adminFetchInFlightRef.current;
    const handleHistoryTarget = (targetLike) => {
      if (targetLike == null) return;
      try {
        const target = new URL(String(targetLike), window.location.href);
        const current = new URL(window.location.href);
        // Query/hash-only updates should not trigger route-level loader.
        if (target.pathname !== current.pathname && isAdminHref(target.pathname)) {
          startRouteLoader();
        }
      } catch {}
    };

    window.history.pushState = function patchedPushState(...args) {
      handleHistoryTarget(args[2]);
      return originalPushState.apply(window.history, args);
    };
    window.history.replaceState = function patchedReplaceState(...args) {
      handleHistoryTarget(args[2]);
      return originalReplaceState.apply(window.history, args);
    };

    window.fetch = function patchedFetch(input, init) {
      const method =
        String(
          init?.method ||
            (typeof input === "object" && input?.method) ||
            "GET",
        ).toUpperCase();

      let url = null;
      try {
        url =
          typeof input === "string"
            ? new URL(input, window.location.href)
            : new URL(input?.url || "", window.location.href);
      } catch {}

      const isSameOriginApi =
        !!url &&
        url.origin === window.location.origin &&
        (url.pathname.startsWith("/api/admin") ||
          url.pathname.startsWith("/api/theme") ||
          url.pathname.startsWith("/api/public"));

      if (
        isSameOriginApi &&
        (method === "POST" ||
          method === "PUT" ||
          method === "PATCH" ||
          method === "DELETE")
      ) {
        adminFetchCache.clear();
        adminFetchInFlight.clear();
      }

      const requestCacheMode = String(
        init?.cache ||
          (typeof input === "object" ? input?.cache : "") ||
          "",
      ).toLowerCase();
      const canUseCache =
        method === "GET" &&
        isSameOriginApi &&
        requestCacheMode !== "no-store" &&
        requestCacheMode !== "reload" &&
        !url.searchParams.has("_ts");

      if (!canUseCache || !url) {
        return originalFetch.call(window, input, init);
      }

      const cacheKey = `${method}:${url.pathname}${url.search}`;
      const now = Date.now();
      const cache = adminFetchCache;
      const inFlight = adminFetchInFlight;
      const cached = cache.get(cacheKey);
      if (cached && now - cached.time < ADMIN_FETCH_CACHE_TTL_MS) {
        return Promise.resolve(cached.response.clone());
      }
      if (cached) {
        cache.delete(cacheKey);
      }
      if (inFlight.has(cacheKey)) {
        return inFlight.get(cacheKey).then((response) => response.clone());
      }

      const requestPromise = Promise.resolve(originalFetch.call(window, input, init))
        .then((response) => {
          if (response?.ok) {
            cache.set(cacheKey, { response: response.clone(), time: Date.now() });
            if (cache.size > ADMIN_FETCH_CACHE_MAX_ENTRIES) {
              const oldestKey = cache.keys().next().value;
              if (oldestKey) cache.delete(oldestKey);
            }
          }
          return response;
        })
        .finally(() => {
          inFlight.delete(cacheKey);
        });

      inFlight.set(cacheKey, requestPromise);
      return requestPromise.then((response) => response.clone());
    };

    const onPopState = () => {
      const currentPath = window.location.pathname;
      if (currentPath.startsWith("/admin") && currentPath !== pathname) {
        startRouteLoader();
      }
    };
    const onWindowError = () => stopRouteLoader();
    const onUnhandledRejection = () => stopRouteLoader();

    document.addEventListener("click", onClickCapture, true);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    return () => {
      document.removeEventListener("click", onClickCapture, true);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
      window.history.pushState = originalPushState;
      window.history.replaceState = originalReplaceState;
      window.fetch = originalFetch;
      adminFetchCache.clear();
      adminFetchInFlight.clear();
      clearRouteLoaderTimers();
    };
  }, [clearRouteLoaderTimers, pathname, startRouteLoader, stopRouteLoader]);

  // Marks the document as the admin shell. All admin loader CSS is scoped to
  // `.admin-shell` so portalled modals/drawers/dropdowns are covered too and
  // the public website is never affected.
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    document.body.classList.add("admin-shell");
    return () => document.body.classList.remove("admin-shell");
  }, []);

  const toggleSidebar = () => {
    if (isMobile) {
      setMobileOpen(!mobileOpen);
    } else {
      setCollapsed(!collapsed);
    }
  };

  const sidebarVisible = isMobile ? mobileOpen : !collapsed;
  const contentMarginLeft = isMobile ? 0 : collapsed ? 0 : SIDEBAR_WIDTH;
  const authContext = {
    role: userRole,
    roleKey: normalizedRoleKey,
    permissionKeys,
    email: userEmail,
    userId: userId,
    userName: userName,
  };
  const menuItems = filterMenuItemsByPermission(baseMenuItems, authContext);
  const isComponentsSubPath = String(pathname || "").startsWith("/admin/components/");
  const isFromSliders =
    isComponentsSubPath &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("from") === "sliders";

  const selectedMenuKey = String(pathname || "").startsWith("/admin/popups/")
    ? "/admin/popups"
    : String(pathname || "").startsWith("/admin/documentation/")
      ? "/admin/documentation"
    : String(pathname || "").startsWith("/admin/form-builder/")
      ? "/admin/form-builder"
    : String(pathname || "").startsWith("/admin/social-wall/")
      ? "/admin/social-wall"
    : isComponentsSubPath
      ? isFromSliders
        ? "/admin/sliders"
        : "/admin/components"
    : findClosestLeafKey(menuItems, pathname);
  const routeOpenMenuKeys = findOpenMenuKeys(menuItems, selectedMenuKey) || [];
  const routeOpenMenuKeysId = routeOpenMenuKeys.join("|");

  // Groups the person opened stay open between visits; the group holding the
  // current screen is always open.
  const [openMenuKeys, setOpenMenuKeys] = useState(routeOpenMenuKeys);
  useEffect(() => {
    let stored = [];
    try {
      stored = JSON.parse(localStorage.getItem(OPEN_GROUPS_STORAGE_KEY) || "[]");
    } catch {}
    const route = routeOpenMenuKeysId ? routeOpenMenuKeysId.split("|") : [];
    setOpenMenuKeys([...new Set([...(Array.isArray(stored) ? stored : []), ...route])]);
  }, [routeOpenMenuKeysId]);
  const handleOpenMenuChange = useCallback((keys) => {
    setOpenMenuKeys(keys);
    try {
      localStorage.setItem(OPEN_GROUPS_STORAGE_KEY, JSON.stringify(keys));
    } catch {}
  }, []);

  const fetchNotifications = useCallback(() => {
    if (normalizedRoleKey === "author") {
      fetch("/api/admin/workflow/notifications")
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((data) => {
          const notifs = (data.items || []).map((item) => ({
            id: item.id,
            type: "workflow",
            icon: <FileTextOutlined style={{ color: "#fa8c16" }} />,
            title: item.title,
            time: item.time,
            link: item.link,
          }));
          setNotifications(notifs);
        })
        .catch(() => {});
      return;
    }
    Promise.all([
      fetch("/api/admin/contacts?limit=20").then((r) =>
        r.ok ? r.json() : { items: [] },
      ),
      fetch("/api/admin/donations?limit=20").then((r) =>
        r.ok ? r.json() : { items: [] },
      ),
      fetch("/api/admin/subscribers?limit=10").then((r) =>
        r.ok ? r.json() : { items: [] },
      ),
      fetch("/api/admin/event-registrations?limit=20").then((r) =>
        r.ok ? r.json() : { items: [] },
      ),
      fetch("/api/admin/forms/submissions/unread?limit=10").then((r) =>
        r.ok ? r.json() : { items: [] },
      ),
      fetch("/api/admin/workflow/notifications").then((r) =>
        r.ok ? r.json() : { items: [] },
      ),
    ])
      .then(([contacts, donations, subscribers, eventRegs, formSubmissions, workflow]) => {
        const notifs = [];
        (workflow.items || []).forEach((w) => {
          notifs.push({
            id: w.id,
            type: "workflow-review",
            icon: <ClockCircleOutlined style={{ color: "#fa8c16" }} />,
            title: w.title,
            time: w.time,
            link: w.link,
          });
        });
        (contacts.items || []).forEach((c) => {
          if (!c.isRead) {
            notifs.push({
              id: c._id,
              type: "contact",
              icon: <MessageOutlined style={{ color: "#1677ff" }} />,
              title: `New message from ${c.payload?.name || "Unknown"}`,
              time: c.createdAt,
              link: "/admin/contacts",
            });
          }
        });
        (donations.items || []).forEach((d) => {
          if (d.status === "success") {
            notifs.push({
              id: d._id,
              type: "donation",
              icon: <DollarOutlined style={{ color: "#52c41a" }} />,
              title: `₹${Number(d.amount).toLocaleString("en-IN")} donation from ${d.donor?.name || "Unknown"}`,
              time: d.createdAt,
              link: "/admin/donations",
            });
          }
        });
        const oneDayAgo = Date.now() - 86400000;
        (subscribers.items || []).forEach((s) => {
          if (
            s.status === "active" &&
            new Date(s.createdAt).getTime() > oneDayAgo
          ) {
            notifs.push({
              id: s._id,
              type: "subscriber",
              icon: <MailOutlined style={{ color: "#722ed1" }} />,
              title: `New subscriber: ${s.email}`,
              time: s.createdAt,
              link: "/admin/subscribers",
            });
          }
        });
        (eventRegs.items || []).forEach((r) => {
          if (!r.isRead) {
            notifs.push({
              id: r._id,
              type: "event-registration",
              icon: <ClockCircleOutlined style={{ color: "#fa8c16" }} />,
              title: `New event registration: ${r.payload?.name || "Unknown"} → ${r.eventTitle || "Event"}`,
              time: r.createdAt,
              link: "/admin/event-registrations",
            });
          }
        });
        (formSubmissions.items || []).forEach((submission) => {
          const payload = submission?.payloadByFieldNameSnapshot || {};
          // Whoever the answer is from: the first question about a name, else an email or phone.
          const answerTo = (words) =>
            Object.entries(payload).find(([key, value]) => words.test(key) && typeof value === "string" && value.trim())?.[1];
          const identity = answerTo(/name/i) || answerTo(/mail/i) || answerTo(/phone|mobile/i);
          notifs.push({
            id: submission._id,
            type: "form-submission",
            icon: <FileTextOutlined style={{ color: "#13c2c2" }} />,
            title: `New answer to "${submission.formName || submission.formId}"${identity ? `: ${identity}` : ""}`,
            time: submission.createdAt,
            link: `/admin/form-builder/${encodeURIComponent(submission.formId)}/submissions`,
          });
        });
        notifs.sort((a, b) => new Date(b.time) - new Date(a.time));
        let clearedAt = 0;
        try {
          const storedValue = Number(
            window.localStorage.getItem(notificationClearStorageKey),
          );
          clearedAt = Number.isFinite(storedValue) ? storedValue : 0;
        } catch {}
        const sliced = notifs
          .filter((item) => new Date(item.time).getTime() > clearedAt)
          .slice(0, 10);
        if (
          sliced.length > prevCountRef.current &&
          prevCountRef.current !== 0
        ) {
          setBellShake(true);
          setTimeout(() => setBellShake(false), 1500);
        }
        prevCountRef.current = sliced.length;
        setNotifications(sliced);
      })
      .catch(() => {});
  }, [normalizedRoleKey, notificationClearStorageKey]);

  const handleClearNotifications = useCallback(() => {
    try {
      window.localStorage.setItem(
        notificationClearStorageKey,
        String(Date.now()),
      );
    } catch {}
    prevCountRef.current = 0;
    setBellShake(false);
    setNotifications([]);
    setNotifOpen(false);
  }, [notificationClearStorageKey]);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, ADMIN_NOTIFICATION_POLL_MS);
    const handleNewSubmission = () => setTimeout(fetchNotifications, 500);
    window.addEventListener("new-contact-submission", handleNewSubmission);
    window.addEventListener("new-donation", handleNewSubmission);
    window.addEventListener("new-form-submission", handleNewSubmission);
    return () => {
      clearInterval(interval);
      window.removeEventListener("new-contact-submission", handleNewSubmission);
      window.removeEventListener("new-donation", handleNewSubmission);
      window.removeEventListener("new-form-submission", handleNewSubmission);
    };
  }, [fetchNotifications]);

  const timeAgo = (dateStr) => {
    if (!dateStr) return "";
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs} hrs ago`;
    const days = Math.floor(hrs / 24);
    return `${days} day${days > 1 ? "s" : ""} ago`;
  };

  const notificationContent = (
    <div style={{ width: 320, maxWidth: "90vw" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "12px 16px",
        }}
      >
        <Typography.Text strong>
          {`${notifications.length} new notification${notifications.length === 1 ? "" : "s"}`}
        </Typography.Text>
        <Button type="link" size="small" onClick={handleClearNotifications} style={{ fontSize: 13 }}>
          Clear all
        </Button>
      </div>
      <Divider style={{ margin: 0 }} />
      <List
        dataSource={notifications}
        locale={{ emptyText: "No new notifications" }}
        renderItem={(item) => (
          <List.Item
            style={{
              padding: "10px 16px",
              cursor: "pointer",
              transition: "background 0.2s",
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              event.currentTarget.click();
            }}
            onClick={() => {
              setNotifOpen(false);
              router.push(item.link);
            }}
            onMouseEnter={(e) =>
              (e.currentTarget.style.background = "rgba(0,0,0,0.02)")
            }
            onMouseLeave={(e) =>
              (e.currentTarget.style.background = "transparent")
            }
          >
            <List.Item.Meta
              avatar={
                <Avatar
                  size={36}
                  icon={item.icon}
                  style={{ background: "rgba(0,0,0,0.04)" }}
                />
              }
              title={
                <span style={{ fontSize: 13, fontWeight: 500 }}>
                  {item.title}
                </span>
              }
              description={
                <span
                  style={{
                    fontSize: 12,
                    color: "#999",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <ClockCircleOutlined style={{ fontSize: 11 }} />{" "}
                  {timeAgo(item.time)}
                </span>
              }
            />
          </List.Item>
        )}
      />
      {notifications.length > 0 && (
        <>
          <Divider style={{ margin: 0 }} />
          <div style={{ textAlign: "center", padding: "10px 16px" }}>
            <Button
              type="link"
              size="small"
              onClick={() => {
                setNotifOpen(false);
                router.push("/admin");
              }}
              style={{ fontSize: 13 }}
            >
              See everything on the dashboard
            </Button>
          </div>
        </>
      )}
    </div>
  );

  const handleSignOut = async () => {
    try {
      // Invalidate the session without following NextAuth's server-generated
      // callback URL, which is derived from NEXTAUTH_URL.
      await signOut({ redirect: false, callbackUrl: "/admin/login" });
    } finally {
      // Keep navigation on the origin that is currently serving the admin UI.
      window.location.assign("/admin/login");
    }
  };

  const userMenu = {
    items: [
      {
        key: "logout",
        icon: <LogoutOutlined />,
        label: "Sign out",
        onClick: handleSignOut,
      },
    ],
  };

  const at = adminTheme;
  const logoDisplay = at.adminLogoUrl ? (
    <img
      src={at.adminLogoUrl}
      alt="logo"
      style={{ maxHeight: 36, maxWidth: 140, objectFit: "contain" }}
    />
  ) : (
    at.adminSiteName || "CMS"
  );

  return (
    <Layout className="admin-shell" style={{ minHeight: "100vh" }}>
      <a className="admin-skip-link" href="#admin-content">Skip to content</a>
      <InlineStyle cssText={`
        /* "hidden" (from globals.css) makes body a scroll box of its own, so
           nothing sticky in the admin ever stuck. */
        body.admin-shell {
          overflow-x: clip;
        }
        .admin-skip-link {
          position: fixed;
          top: -60px;
          left: 12px;
          z-index: 2000;
          padding: 10px 16px;
          border-radius: 8px;
          background: #fff;
          color: #2a283e;
          box-shadow: 0 4px 16px rgba(27, 24, 38, 0.25);
        }
        .admin-skip-link:focus {
          top: 12px;
        }
        .admin-shell .ant-menu-item:focus-visible,
        .admin-shell .ant-menu-submenu-title:focus-visible,
        .admin-shell .ant-menu-item:has(a:focus-visible) {
          outline: 2px solid #2a283e !important;
          outline-offset: -2px;
        }
        ${ADMIN_LOADING_STYLE}
        @keyframes bellShake {
          0% { transform: rotate(0); }
          10% { transform: rotate(14deg); }
          20% { transform: rotate(-14deg); }
          30% { transform: rotate(10deg); }
          40% { transform: rotate(-10deg); }
          50% { transform: rotate(6deg); }
          60% { transform: rotate(-6deg); }
          70% { transform: rotate(2deg); }
          80% { transform: rotate(-2deg); }
          90% { transform: rotate(0); }
          100% { transform: rotate(0); }
        }
        @keyframes badgePulse {
          0% { box-shadow: 0 0 0 0 rgba(255, 77, 79, 0.7); }
          70% { box-shadow: 0 0 0 8px rgba(255, 77, 79, 0); }
          100% { box-shadow: 0 0 0 0 rgba(255, 77, 79, 0); }
        }
        .bell-shake .anticon-bell {
          display: inline-block;
          animation: bellShake 0.8s ease-in-out;
          transform-origin: top center;
        }
        .bell-shake + .ant-badge-count,
        .ant-badge .ant-badge-count {
          animation: badgePulse 1.5s infinite;
        }
        .admin-route-loader {
          position: fixed;
          inset: 0;
          z-index: 1200;
          display: flex;
          align-items: center;
          justify-content: center;
          background: ${at.adminLoaderBgColor};
          opacity: 0;
          visibility: hidden;
          pointer-events: none;
          transition: opacity 0.2s ease, visibility 0.2s ease;
        }
        .admin-route-loader.visible {
          opacity: 1;
          visibility: visible;
          pointer-events: auto;
        }
        .admin-content.admin-route-loading .ant-spin-nested-loading > .ant-spin {
          opacity: 0 !important;
          visibility: hidden !important;
          pointer-events: none !important;
        }
        .admin-content.admin-route-loading .ant-spin {
          opacity: 0 !important;
          visibility: hidden !important;
        }
        .admin-content .ant-spin-nested-loading > .ant-spin {
          position: fixed !important;
          inset: 0 !important;
          max-height: none !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          pointer-events: none !important;
          z-index: 1100 !important;
        }

        /* Admin sidebar overlay drawer */
        .admin-sidebar-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.45);
          z-index: 199;
          opacity: 0;
          visibility: hidden;
          transition: opacity 0.3s ease, visibility 0.3s ease;
        }
        .admin-sidebar-backdrop.visible {
          opacity: 1;
          visibility: visible;
        }

        .admin-sidebar {
          position: fixed !important;
          left: 0;
          top: 0;
          bottom: 0;
          z-index: 200;
          height: 100vh;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          box-shadow: 5px 0 15px rgba(0, 0, 0, 0.04);
          transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), width 0.2s ease;
        }
        /* Room for the "0 / 200" counter, which otherwise sits on the help text below it */
        .ant-form-item .ant-input-textarea-show-count {
          margin-bottom: 22px;
        }
        .admin-sidebar-menu-wrap {
          flex: 1;
          overflow-y: auto;
          overflow-x: hidden;
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
        .admin-sidebar-menu-wrap::-webkit-scrollbar {
          display: none;
        }

        .admin-sidebar .ant-menu-item:hover {
          background: ${at.adminSidebarHoverBg} !important;
          color: ${at.adminSidebarHoverText} !important;
        }
        .admin-sidebar .ant-menu-item:hover a {
          color: ${at.adminSidebarHoverText} !important;
        }
        .admin-sidebar .ant-menu-item-selected {
          background: ${at.adminSidebarActiveBg} !important;
          color: ${at.adminSidebarActiveText} !important;
        }
        .admin-sidebar .ant-menu-item-selected a {
          color: ${at.adminSidebarActiveText} !important;
        }
        .admin-sidebar .ant-menu-submenu-title:hover {
          background: ${at.adminSidebarHoverBg} !important;
          color: ${at.adminSidebarHoverText} !important;
        }
        .admin-sidebar .ant-menu-item a {
          color: ${at.adminSidebarText};
        }
        .admin-sidebar .ant-menu-submenu-title {
          color: ${at.adminSidebarText} !important;
        }
        .admin-sidebar .ant-menu-light {
          background: transparent;
        }

        /* Inject admin loader color as CSS variable */
        :root {
          --admin-loader-color: ${at.adminLoaderColor};
          --admin-text-color: ${at.adminTextColor};
          --admin-border-color: ${at.adminBorderColor};
          --admin-cta-bg-color: ${at.adminCtaBgColor};
          --admin-cta-text-color: ${at.adminCtaTextColor};
          --admin-cta-hover-bg-color: ${at.adminCtaHoverBgColor || at.adminCtaBgColor};
          --admin-cta-hover-text-color: ${at.adminCtaHoverTextColor || at.adminCtaTextColor};
        }

        /* Override Ant Design Spin color globally for admin */
        .admin-content .ant-spin .ant-spin-dot-item,
        .ant-drawer .ant-spin .ant-spin-dot-item,
        .ant-modal-root .ant-spin .ant-spin-dot-item {
          background-color: ${at.adminLoaderColor} !important;
        }
        .admin-content .ant-spin {
          color: ${at.adminLoaderColor} !important;
        }

        /* Admin form controls default colors (content + drawers + modals + popovers) */
        .admin-content .ant-input,
        .admin-content .ant-input-affix-wrapper,
        .admin-content .ant-input-number,
        .admin-content .ant-select-selector,
        .admin-content .ant-picker,
        .ant-drawer .ant-input,
        .ant-drawer .ant-input-affix-wrapper,
        .ant-drawer .ant-input-number,
        .ant-drawer .ant-select-selector,
        .ant-drawer .ant-picker,
        .ant-modal-root .ant-input,
        .ant-modal-root .ant-input-affix-wrapper,
        .ant-modal-root .ant-input-number,
        .ant-modal-root .ant-select-selector,
        .ant-modal-root .ant-picker,
        .ant-popover .ant-input,
        .ant-popover .ant-input-affix-wrapper,
        .ant-popover .ant-input-number,
        .ant-popover .ant-select-selector,
        .ant-popover .ant-picker {
          border-color: ${at.adminBorderColor} !important;
          color: ${at.adminTextColor} !important;
        }

        .admin-content .ant-form-item-label > label,
        .ant-drawer .ant-form-item-label > label,
        .ant-modal-root .ant-form-item-label > label,
        .ant-popover .ant-form-item-label > label,
        .admin-content .ant-typography,
        .ant-drawer .ant-typography,
        .ant-modal-root .ant-typography,
        .ant-popover .ant-typography,
        .admin-content .ant-select-selection-item,
        .admin-content .ant-select-selection-placeholder,
        .ant-drawer .ant-select-selection-item,
        .ant-drawer .ant-select-selection-placeholder,
        .ant-modal-root .ant-select-selection-item,
        .ant-modal-root .ant-select-selection-placeholder,
        .ant-popover .ant-select-selection-item,
        .ant-popover .ant-select-selection-placeholder {
          color: ${at.adminTextColor} !important;
        }

        .admin-content .ant-input:hover,
        .admin-content .ant-input-affix-wrapper:hover,
        .admin-content .ant-input-number:hover,
        .admin-content .ant-select:hover .ant-select-selector,
        .admin-content .ant-picker:hover,
        .ant-drawer .ant-input:hover,
        .ant-drawer .ant-input-affix-wrapper:hover,
        .ant-drawer .ant-input-number:hover,
        .ant-drawer .ant-select:hover .ant-select-selector,
        .ant-drawer .ant-picker:hover,
        .ant-modal-root .ant-input:hover,
        .ant-modal-root .ant-input-affix-wrapper:hover,
        .ant-modal-root .ant-input-number:hover,
        .ant-modal-root .ant-select:hover .ant-select-selector,
        .ant-modal-root .ant-picker:hover,
        .ant-popover .ant-input:hover,
        .ant-popover .ant-input-affix-wrapper:hover,
        .ant-popover .ant-input-number:hover,
        .ant-popover .ant-select:hover .ant-select-selector,
        .ant-popover .ant-picker:hover {
          border-color: ${at.adminCtaBgColor} !important;
        }

        .admin-content .ant-input:focus,
        .admin-content .ant-input-focused,
        .admin-content .ant-input-affix-wrapper:focus,
        .admin-content .ant-input-affix-wrapper-focused,
        .admin-content .ant-input-number-focused,
        .admin-content .ant-select-focused .ant-select-selector,
        .admin-content .ant-picker-focused,
        .ant-drawer .ant-input:focus,
        .ant-drawer .ant-input-focused,
        .ant-drawer .ant-input-affix-wrapper:focus,
        .ant-drawer .ant-input-affix-wrapper-focused,
        .ant-drawer .ant-input-number-focused,
        .ant-drawer .ant-select-focused .ant-select-selector,
        .ant-drawer .ant-picker-focused,
        .ant-modal-root .ant-input:focus,
        .ant-modal-root .ant-input-focused,
        .ant-modal-root .ant-input-affix-wrapper:focus,
        .ant-modal-root .ant-input-affix-wrapper-focused,
        .ant-modal-root .ant-input-number-focused,
        .ant-modal-root .ant-select-focused .ant-select-selector,
        .ant-modal-root .ant-picker-focused,
        .ant-popover .ant-input:focus,
        .ant-popover .ant-input-focused,
        .ant-popover .ant-input-affix-wrapper:focus,
        .ant-popover .ant-input-affix-wrapper-focused,
        .ant-popover .ant-input-number-focused,
        .ant-popover .ant-select-focused .ant-select-selector,
        .ant-popover .ant-picker-focused {
          border-color: ${at.adminCtaBgColor} !important;
          box-shadow: 0 0 0 2px color-mix(in srgb, ${at.adminCtaBgColor} 18%, transparent) !important;
        }

        /* What was refused stays red: the colours above painted over it, hover and focus included. */
        :is(.admin-content, .ant-drawer, .ant-modal-root, .ant-popover) .ant-typography-danger:not(#_) {
          color: #C0322A !important;
        }
        :is(.admin-content, .ant-drawer, .ant-modal-root, .ant-popover)
          :is(.ant-input-status-error, .ant-input-affix-wrapper-status-error, .ant-input-number-status-error, .ant-picker-status-error, .ant-select-status-error .ant-select-selector):not(#_) {
          border-color: #C0322A !important;
        }

        .admin-content .ant-btn:not(.ant-btn-primary):not(.ant-btn-link):not(.ant-btn-text),
        .ant-drawer .ant-btn:not(.ant-btn-primary):not(.ant-btn-link):not(.ant-btn-text),
        .ant-modal-root .ant-btn:not(.ant-btn-primary):not(.ant-btn-link):not(.ant-btn-text),
        .ant-popover .ant-btn:not(.ant-btn-primary):not(.ant-btn-link):not(.ant-btn-text) {
          border-color: ${at.adminBorderColor} !important;
          color: ${at.adminTextColor} !important;
        }

        .admin-content .ant-btn:not(.ant-btn-primary):not(.ant-btn-link):not(.ant-btn-text):hover,
        .ant-drawer .ant-btn:not(.ant-btn-primary):not(.ant-btn-link):not(.ant-btn-text):hover,
        .ant-modal-root .ant-btn:not(.ant-btn-primary):not(.ant-btn-link):not(.ant-btn-text):hover,
        .ant-popover .ant-btn:not(.ant-btn-primary):not(.ant-btn-link):not(.ant-btn-text):hover {
          border-color: ${at.adminCtaBgColor} !important;
          color: ${at.adminCtaBgColor} !important;
        }

        .admin-content .ant-switch.ant-switch-checked,
        .ant-drawer .ant-switch.ant-switch-checked,
        .ant-modal-root .ant-switch.ant-switch-checked,
        .ant-popover .ant-switch.ant-switch-checked {
          background: ${at.adminCtaBgColor} !important;
        }

        .admin-content .ant-checkbox-checked .ant-checkbox-inner,
        .admin-content .ant-checkbox-indeterminate .ant-checkbox-inner:after,
        .ant-drawer .ant-checkbox-checked .ant-checkbox-inner,
        .ant-drawer .ant-checkbox-indeterminate .ant-checkbox-inner:after,
        .ant-modal-root .ant-checkbox-checked .ant-checkbox-inner,
        .ant-modal-root .ant-checkbox-indeterminate .ant-checkbox-inner:after,
        .ant-popover .ant-checkbox-checked .ant-checkbox-inner,
        .ant-popover .ant-checkbox-indeterminate .ant-checkbox-inner:after {
          background-color: ${at.adminCtaBgColor} !important;
          border-color: ${at.adminCtaBgColor} !important;
        }

        .admin-content .ant-radio-checked .ant-radio-inner,
        .ant-drawer .ant-radio-checked .ant-radio-inner,
        .ant-modal-root .ant-radio-checked .ant-radio-inner,
        .ant-popover .ant-radio-checked .ant-radio-inner {
          border-color: ${at.adminCtaBgColor} !important;
        }
        .admin-content .ant-radio-checked .ant-radio-inner:after,
        .ant-drawer .ant-radio-checked .ant-radio-inner:after,
        .ant-modal-root .ant-radio-checked .ant-radio-inner:after,
        .ant-popover .ant-radio-checked .ant-radio-inner:after {
          background-color: ${at.adminCtaBgColor} !important;
        }

        /* Admin CTA button override — covers content, drawers, modals, popovers */
        .admin-content .ant-btn-primary,
        .ant-drawer .ant-btn-primary,
        .ant-modal-root .ant-btn-primary,
        .ant-popover .ant-btn-primary {
          background: ${at.adminCtaBgColor} !important;
          border-color: ${at.adminCtaBgColor} !important;
          color: ${at.adminCtaTextColor} !important;
        }
        .admin-content .ant-btn-primary:hover,
        .ant-drawer .ant-btn-primary:hover,
        .ant-modal-root .ant-btn-primary:hover,
        .ant-popover .ant-btn-primary:hover {
          background: ${at.adminCtaHoverBgColor || at.adminCtaBgColor} !important;
          border-color: ${at.adminCtaHoverBgColor || at.adminCtaBgColor} !important;
          color: ${at.adminCtaHoverTextColor || at.adminCtaTextColor} !important;
          opacity: ${at.adminCtaHoverBgColor ? 1 : 0.85};
        }

        /* Make all admin tables horizontally scrollable on small screens */
        .admin-content .ant-table-wrapper .ant-table {
          overflow-x: auto;
        }

        /* Responsive overrides */
        @media (max-width: ${MOBILE_BREAKPOINT - 1}px) {
          .admin-sidebar {
            transform: translateX(-100%);
          }
          .admin-sidebar.mobile-open {
            transform: translateX(0);
          }
          .admin-header {
            left: 0 !important;
            padding: 0 12px 0 4px !important;
          }
          .admin-header .admin-search-input {
            display: none;
          }
          /* Tables scroll sideways here, so a shortcode stays on one line
             instead of breaking into pieces of three letters. */
          .admin-content .ant-table-cell code {
            white-space: nowrap;
          }
        }

        /* Global Print Rules for Admin Shell: strips sidebar offset & fixed header */
        @media print {
          .admin-sidebar,
          .admin-sidebar-backdrop,
          .admin-header,
          .admin-route-loader,
          .no-print {
            display: none !important;
            visibility: hidden !important;
          }
          .admin-content {
            margin: 0 !important;
            margin-left: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            min-height: auto !important;
            left: 0 !important;
            background: #ffffff !important;
          }
          .admin-content > div {
            margin-top: 0 !important;
            min-height: auto !important;
            padding: 0 !important;
          }
          .admin-content .ant-layout-content {
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
          }
        }
      `} />

      {/* Mobile backdrop */}
      <div
        className={`admin-sidebar-backdrop ${isMobile && mobileOpen ? "visible" : ""}`}
        onClick={() => setMobileOpen(false)}
      />

      {/* Sidebar */}
      <div
        className={`admin-sidebar ${isMobile && mobileOpen ? "mobile-open" : ""}`}
        style={{
          width: sidebarVisible ? SIDEBAR_WIDTH : 0,
          background: at.adminSidebarBg,
          ...(isMobile ? { width: SIDEBAR_WIDTH } : {}),
        }}
      >
        <div
          style={{
            height: HEADER_HEIGHT,
            minHeight: HEADER_HEIGHT,
            color: at.adminSidebarText,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 16,
            fontWeight: 600,
            overflow: "hidden",
            borderBottom: `1px solid ${at.adminBorderColor}`,
            padding: "0 12px",
            position: "relative",
            flexShrink: 0,
          }}
        >
          {typeof logoDisplay === "string" ? (
            <span
              style={{
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {logoDisplay}
            </span>
          ) : (
            logoDisplay
          )}
          {isMobile && (
            <Tooltip title="Close menu" placement="bottom">
              <Button
                type="text"
                aria-label="Close menu"
                icon={<CloseOutlined />}
                onClick={() => setMobileOpen(false)}
                style={{
                  position: "absolute",
                  right: 4,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: at.adminSidebarText,
                  fontSize: 16,
                }}
              />
            </Tooltip>
          )}
        </div>
        <div className="admin-sidebar-menu-wrap">
          <Menu
            theme="light"
            mode="inline"
            selectedKeys={[selectedMenuKey]}
            openKeys={collapsed && !isMobile ? undefined : openMenuKeys}
            onOpenChange={handleOpenMenuChange}
            items={menuItems}
            // Sidebar navigation starts a fresh section: drop any stored
            // search/filter so every list opens clean.
            onClick={() => clearStoredAdminFilters()}
            style={{
              borderRight: 0,
              color: at.adminSidebarText,
              paddingTop: 8,
            }}
          />
        </div>
      </div>

      <Layout
        className={`admin-content ${routeLoading ? "admin-route-loading" : ""}`}
        style={{
          marginLeft: contentMarginLeft,
          minHeight: "100vh",
          transition: "margin-left 0.2s ease",
        }}
      >
        <Header
          className="admin-header"
          style={{
            position: "fixed",
            top: 0,
            left: contentMarginLeft,
            right: 0,
            zIndex: 99,
            padding: "0 16px 0 8px",
            background: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            height: HEADER_HEIGHT,
            borderBottom: `1px solid ${at.adminBorderColor}`,
            boxShadow: "0px 4px 6px rgba(0, 0, 0, 0.04)",
            transition: "left 0.2s ease",
          }}
        >
          <Tooltip
            title={
              isMobile
                ? mobileOpen
                  ? "Close menu"
                  : "Open menu"
                : collapsed
                  ? "Show sidebar"
                  : "Hide sidebar"
            }
            placement="bottomLeft"
          >
          <Button
            type="text"
            aria-label={
              isMobile
                ? mobileOpen
                  ? "Close menu"
                  : "Open menu"
                : collapsed
                  ? "Show sidebar"
                  : "Hide sidebar"
            }
            icon={
              isMobile ? (
                mobileOpen ? (
                  <CloseOutlined />
                ) : (
                  <MenuUnfoldOutlined />
                )
              ) : collapsed ? (
                <MenuUnfoldOutlined />
              ) : (
                <MenuFoldOutlined />
              )
            }
            onClick={toggleSidebar}
            style={{ fontSize: 18, color: at.adminTextColor, flexShrink: 0 }}
          />
          </Tooltip>
          <Space size={isMobile ? "small" : "middle"} style={{ marginLeft: "auto" }}>
            <AdminGlobalSearch
              compact={isMobile}
              textColor={at.adminTextColor}
              borderColor={at.adminBorderColor}
              permissionKeys={permissionKeys}
            />
            {!isMobile ? (
              <Button
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                icon={<ExportOutlined />}
                aria-label="View site (opens in a new tab)"
              >
                View site
              </Button>
            ) : null}
            {roleLabel ? (
              <Typography.Text
                style={{
                  color: at.adminTextColor,
                  background: "rgba(0, 0, 0, 0.05)",
                  padding: "2px 10px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {roleLabel}
              </Typography.Text>
            ) : null}
            <Popover
              content={notificationContent}
              trigger="click"
              open={notifOpen}
              onOpenChange={setNotifOpen}
              placement="bottomRight"
              arrow={false}
              overlayInnerStyle={{
                padding: 0,
                borderRadius: 12,
                overflow: "hidden",
              }}
            >
              <Badge count={notifications.length} size="small" offset={[-2, 2]}>
                <Tooltip title={notifOpen ? "" : "Notifications"}>
                  <Button
                    type="text"
                    aria-label="Notifications"
                    className={bellShake ? "bell-shake" : ""}
                    icon={
                      <BellOutlined
                        style={{ fontSize: 18, color: at.adminTextColor }}
                      />
                    }
                  />
                </Tooltip>
              </Badge>
            </Popover>
            <Dropdown menu={userMenu} placement="bottomRight">
              <button
                type="button"
                aria-label="Your account"
                style={{ background: "none", border: 0, padding: 0, borderRadius: "50%", cursor: "pointer" }}
              >
                <Avatar
                  size="default"
                  icon={<UserOutlined />}
                  style={{ backgroundColor: "rgba(0, 0, 0, 0.08)", color: at.adminTextColor, display: "block" }}
                />
              </button>
            </Dropdown>
          </Space>
        </Header>
        <div
          style={{
            marginTop: HEADER_HEIGHT,
            minHeight: `calc(100vh - ${HEADER_HEIGHT}px)`,
            position: "relative",
          }}
        >
          {/* Enter confirms a date; without this it also submits the form around the date box. */}
          <Content
            id="admin-content"
            tabIndex={-1}
            style={{ padding: isMobile ? 8 : 10, outline: "none" }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.target.closest?.(".ant-picker")) event.preventDefault();
            }}
          >
            <AdminAuthProvider value={authContext}>
              <ConfigProvider form={{ validateMessages: FORM_MESSAGES }}>{children}</ConfigProvider>
            </AdminAuthProvider>
          </Content>
          <div className={`admin-route-loader ${routeLoading ? "visible" : ""}`}>
            <AdminLoadingSpinner />
          </div>
        </div>
      </Layout>
    </Layout>
  );
}
