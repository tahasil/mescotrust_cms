"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  CloseOutlined,
  DownOutlined,
  DownloadOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  LeftOutlined,
  MenuOutlined,
  MinusOutlined,
  MoreOutlined,
  PlusOutlined,
  PrinterOutlined,
  RightOutlined,
  RotateRightOutlined,
  SearchOutlined,
  UpOutlined,
} from "@ant-design/icons";
import styled, { createGlobalStyle } from "styled-components";
import { Document, Page, Thumbnail, pdfjs } from "react-pdf";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;
const PAGE_GAP = 12;
const MAX_SEARCH_MATCHES = 1000;

const ZOOM_OPTIONS = [
  // Short enough to fit the 126px phone select without being cut off.
  { label: "Auto zoom", value: "auto" },
  { label: "Page Width", value: "page-width" },
  { label: "Page Fit", value: "page-fit" },
  { label: "50%", value: "0.5" },
  { label: "75%", value: "0.75" },
  { label: "100%", value: "1" },
  { label: "125%", value: "1.25" },
  { label: "150%", value: "1.5" },
  { label: "200%", value: "2" },
];

// react-pdf checks this variable on <body> to confirm text-layer styles exist
// (dev warning only). Present only while a viewer is mounted.
const TextLayerFlag = createGlobalStyle`
  body {
    --react-pdf-text-layer: 1;
  }
`;

/*
 * Styles added for continuous scrolling, the text layer and search. The
 * toolbar, sidebar and modal chrome stay in PdfViewerModal's ViewerBody.
 * The text-layer rules mirror react-pdf/dist/Page/TextLayer.css, scoped here
 * so no global stylesheet is needed.
 */
const ViewerRoot = styled.div`
  --react-pdf-text-layer: 1;

  .sharedPdfViewer__pages {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: ${PAGE_GAP}px;
    width: max-content;
    min-width: 100%;
  }

  .sharedPdfViewer__pageSlot {
    position: relative;
    flex: 0 0 auto;
    background: #ffffff;
    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.42);
  }

  .sharedPdfViewer__pageSlot > .react-pdf__Page {
    box-shadow: none;
  }

  .sharedPdfViewer__pagePlaceholder {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: rgba(0, 0, 0, 0.28);
    font: 600 14px/1 "Instrument Sans", system-ui, sans-serif;
  }

  .textLayer {
    position: absolute;
    inset: 0;
    z-index: 2;
    overflow: hidden;
    line-height: 1;
    text-align: initial;
    text-size-adjust: none;
    forced-color-adjust: none;
    transform-origin: 0 0;
  }
  .textLayer[data-main-rotation="90"] {
    transform: rotate(90deg) translateY(-100%);
  }
  .textLayer[data-main-rotation="180"] {
    transform: rotate(180deg) translate(-100%, -100%);
  }
  .textLayer[data-main-rotation="270"] {
    transform: rotate(270deg) translateX(-100%);
  }
  .textLayer :is(span, br) {
    position: absolute;
    margin: 0;
    color: transparent;
    white-space: pre;
    cursor: text;
    transform-origin: 0 0;
  }
  .textLayer span.markedContent {
    top: 0;
    height: 0;
  }
  .textLayer br::selection {
    background: transparent;
  }
  .textLayer ::selection {
    background: rgba(0, 92, 230, 0.3);
  }
  .textLayer .endOfContent {
    position: absolute;
    inset: 100% 0 0;
    z-index: -1;
    display: block;
    cursor: default;
    user-select: none;
  }
  .textLayer.selecting .endOfContent {
    top: 0;
  }
  .textLayer mark.sharedPdfViewer__hit {
    margin: 0;
    padding: 0;
    border-radius: 2px;
    background: rgba(255, 196, 0, 0.45);
    color: transparent;
  }
  .textLayer mark.sharedPdfViewer__hit.isCurrent {
    background: rgba(255, 110, 0, 0.7);
    box-shadow: 0 0 0 2px rgba(255, 110, 0, 0.9);
  }

  .sharedPdfViewer__searchBar {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-bottom: 1px solid #555b61;
    background: #2a2d30;
    color: #ffffff;
    font: 500 13px/1.2 "Instrument Sans", system-ui, sans-serif;
  }
  .sharedPdfViewer__searchBar input {
    flex: 1 1 200px;
    min-width: 0;
    max-width: 360px;
    height: 34px;
    padding: 0 10px;
    border: 1px solid rgba(255, 255, 255, 0.25);
    border-radius: 5px;
    background: #1d1f21;
    color: #ffffff;
    font: inherit;
  }
  .sharedPdfViewer__searchBar input:focus-visible {
    border-color: var(--shared-pdf-accent, #e03c33);
  }
  .sharedPdfViewer__searchBar button {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    min-width: 34px;
    height: 34px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: 5px;
    background: transparent;
    color: inherit;
    font-size: 14px;
    cursor: pointer;
  }
  .sharedPdfViewer__searchBar button:hover:not(:disabled),
  .sharedPdfViewer__searchBar button:focus-visible {
    border-color: rgba(255, 255, 255, 0.25);
    background: rgba(255, 255, 255, 0.12);
  }
  .sharedPdfViewer__searchBar :focus-visible {
    outline: 2px solid #ffffff;
    outline-offset: -2px;
  }
  .sharedPdfViewer__searchBar button:disabled {
    opacity: 0.38;
    cursor: not-allowed;
  }
  .sharedPdfViewer__searchCount {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    color: rgba(255, 255, 255, 0.78);
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (max-width: 479px) {
    .sharedPdfViewer__searchBar {
      gap: 3px;
      padding: 5px 6px;
    }
    .sharedPdfViewer__searchBar input {
      height: 32px;
    }
    .sharedPdfViewer__searchBar button {
      min-width: 30px;
      height: 32px;
      padding: 0 5px;
    }
    .sharedPdfViewer__searchCount {
      font-size: 12px;
    }
  }
`;

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}

function fileNameFromTitle(title) {
  const cleanTitle = String(title || "document")
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return `${cleanTitle || "document"}.pdf`;
}

function triggerBlobDownload(blob, fileName) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.style.display = "none";
  window.document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Query -> case-insensitive regex; any run of spaces matches any (or no) whitespace. */
function buildSearchRegex(query) {
  const words = String(query || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return null;
  return new RegExp(words.join("\\s*"), "gi");
}

/** Joined page text plus where each text item sits in it (keyed by item index). */
async function extractPageText(pdfDocument, pageNumber) {
  const page = await pdfDocument.getPage(pageNumber);
  const content = await page.getTextContent();
  let text = "";
  const spans = [];
  content.items.forEach((item, itemIndex) => {
    if (!item || typeof item.str !== "string") return;
    const start = text.length;
    text += item.str;
    spans.push({ itemIndex, start, end: text.length });
    if (item.hasEOL) text += " ";
  });
  return { text, spans };
}

/** Effective height/width ratio for a page after the user's extra rotation. */
function ratioFor(info, rotation) {
  if (!info) return null;
  return rotation % 180 === 90 ? info.width / info.height : info.height / info.width;
}

/**
 * One page in the continuous list. Memoised so scrolling (which updates the
 * current-page indicator) does not re-render every page; all callbacks passed
 * in are stable per page.
 */
const PageSlot = memo(function PageSlot({
  customTextRenderer,
  devicePixelRatio,
  height,
  numPages,
  onLoadSuccess,
  onRenderError,
  onRenderSuccess,
  onTextLayerReady,
  pageNumber,
  registerSlot,
  rotate,
  shouldRender,
  width,
}) {
  return (
    <div
      className="sharedPdfViewer__pageSlot"
      data-page-number={pageNumber}
      ref={registerSlot}
      role="group"
      aria-label={`Page ${pageNumber} of ${numPages}`}
      style={{ width, height }}
    >
      {shouldRender ? (
        <Page
          pageNumber={pageNumber}
          width={width}
          rotate={rotate}
          devicePixelRatio={devicePixelRatio}
          renderAnnotationLayer={false}
          renderTextLayer
          customTextRenderer={customTextRenderer}
          loading={null}
          error={null}
          onLoadSuccess={onLoadSuccess}
          onRenderError={onRenderError}
          onRenderSuccess={onRenderSuccess}
          onRenderTextLayerSuccess={onTextLayerReady}
        />
      ) : (
        <span className="sharedPdfViewer__pagePlaceholder" aria-hidden="true">
          {pageNumber}
        </span>
      )}
    </div>
  );
});

export default function PdfDocumentViewer({
  initialPage = 1,
  onError,
  onReady,
  source,
  title,
}) {
  const appRef = useRef(null);
  const viewportRef = useRef(null);
  const moreMenuRef = useRef(null);
  const moreButtonRef = useRef(null);
  const searchInputRef = useRef(null);
  const pageInputFocusedRef = useRef(false);
  const slotRefs = useRef(new Map());
  const pageCallbacks = useRef(new Map());
  const pageInfoRef = useRef(new Map());
  const textCacheRef = useRef(new Map());
  const anchorRef = useRef({ page: Math.max(1, initialPage), fraction: 0 });
  const initialScrollDoneRef = useRef(false);
  const readyRef = useRef(false);
  const scrollFrameRef = useRef(0);
  const pendingMatchScrollRef = useRef(false);
  const searchRunRef = useRef(0);
  const callbacksRef = useRef({});

  const [availableSize, setAvailableSize] = useState({ height: 0, width: 0 });
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(Math.max(1, initialPage));
  const [pageInput, setPageInput] = useState(String(Math.max(1, initialPage)));
  const [pdfDocument, setPdfDocument] = useState(null);
  const [defaultInfo, setDefaultInfo] = useState(null);
  const [pageInfoVersion, setPageInfoVersion] = useState(0);
  const [visiblePages, setVisiblePages] = useState(() => new Set());
  const [rotation, setRotation] = useState(0);
  const [zoomMode, setZoomMode] = useState("auto");
  const [customZoom, setCustomZoom] = useState(1);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [moreMenuPosition, setMoreMenuPosition] = useState({ left: 8, top: 8 });
  const [activeAction, setActiveAction] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [search, setSearch] = useState({
    status: "idle",
    matches: [],
    highlights: new Map(),
    scanned: 0,
  });
  const [currentMatch, setCurrentMatch] = useState(-1);

  const devicePixelRatio = useMemo(
    () => (typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 2)),
    [],
  );

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return undefined;

    const updateSize = () =>
      setAvailableSize({
        height: element.clientHeight,
        width: element.clientWidth,
      });
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [pdfDocument]);

  useEffect(() => {
    const handleFullscreenChange = () =>
      setIsFullscreen(window.document.fullscreenElement === appRef.current);
    window.document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () =>
      window.document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useEffect(() => {
    if (!moreMenuOpen) return undefined;

    const closeMenu = (event) => {
      if (!moreMenuRef.current?.contains(event.target)) setMoreMenuOpen(false);
    };
    window.document.addEventListener("pointerdown", closeMenu);
    return () => window.document.removeEventListener("pointerdown", closeMenu);
  }, [moreMenuOpen]);

  const getPageRatio = useCallback(
    (page) =>
      ratioFor(pageInfoRef.current.get(page) || defaultInfo, rotation) || 1.414,
    // pageInfoVersion re-reads the ref after a page reports its real size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [defaultInfo, rotation, pageInfoVersion],
  );

  const pageRatio = getPageRatio(pageNumber);

  const fitWidth = useMemo(() => {
    if (!availableSize.width) return 0;
    const gutter = availableSize.width <= 480 ? 12 : 24;
    return Math.max(220, Math.min(960, availableSize.width - gutter));
  }, [availableSize.width]);

  const pageFitWidth = useMemo(() => {
    if (!fitWidth || !availableSize.height || !pageRatio) return fitWidth;
    const verticalGutter = availableSize.width <= 480 ? 12 : 24;
    const heightLimitedWidth = Math.max(
      160,
      (availableSize.height - verticalGutter) / pageRatio,
    );
    return Math.min(fitWidth, heightLimitedWidth);
  }, [availableSize.height, availableSize.width, fitWidth, pageRatio]);

  const renderedWidth = useMemo(() => {
    if (zoomMode === "page-fit") return pageFitWidth;
    if (zoomMode === "auto" || zoomMode === "page-width") return fitWidth;
    return fitWidth * customZoom;
  }, [customZoom, fitWidth, pageFitWidth, zoomMode]);

  const displayedZoom =
    zoomMode === "auto" || zoomMode === "page-width" || zoomMode === "page-fit"
      ? 1
      : customZoom;

  const slotWidth = Math.round(renderedWidth);

  /* ---------- scrolling and current page ---------- */

  const scrollToPage = useCallback((targetPage, fraction = 0) => {
    const viewport = viewportRef.current;
    const slot = slotRefs.current.get(targetPage);
    if (!viewport || !slot) return;
    viewport.scrollTo({
      top: Math.max(0, slot.offsetTop - PAGE_GAP + fraction * slot.offsetHeight),
      behavior: "auto",
    });
  }, []);

  const updateCurrentPageFromScroll = useCallback(() => {
    scrollFrameRef.current = 0;
    const viewport = viewportRef.current;
    if (!viewport || !numPages) return;
    const probe = viewport.scrollTop + viewport.clientHeight * 0.35;
    // Binary search for the last page whose top is above the probe line.
    let low = 1;
    let high = numPages;
    let found = 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      const slot = slotRefs.current.get(mid);
      if (!slot) break;
      if (slot.offsetTop <= probe) {
        found = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    const slot = slotRefs.current.get(found);
    if (slot) {
      anchorRef.current = {
        page: found,
        fraction: clamp(
          (viewport.scrollTop + PAGE_GAP - slot.offsetTop) / Math.max(1, slot.offsetHeight),
          0,
          1,
        ),
      };
    }
    setPageNumber(found);
    if (!pageInputFocusedRef.current) setPageInput(String(found));
  }, [numPages]);

  const handleViewportScroll = useCallback(() => {
    if (scrollFrameRef.current) return;
    scrollFrameRef.current = window.requestAnimationFrame(updateCurrentPageFromScroll);
  }, [updateCurrentPageFromScroll]);

  useEffect(
    () => () => {
      if (scrollFrameRef.current) window.cancelAnimationFrame(scrollFrameRef.current);
    },
    [],
  );

  const goToPage = useCallback(
    (nextPage) => {
      if (!numPages) return;
      const safePage = clamp(Number(nextPage) || 1, 1, numPages);
      setPageNumber(safePage);
      setPageInput(String(safePage));
      anchorRef.current = { page: safePage, fraction: 0 };
      scrollToPage(safePage);
    },
    [numPages, scrollToPage],
  );

  // First layout: jump to the page requested in the link (#page=N), once
  // placeholder heights are known so the offset is right.
  useLayoutEffect(() => {
    if (initialScrollDoneRef.current || !numPages || !slotWidth || !defaultInfo) return;
    initialScrollDoneRef.current = true;
    const target = clamp(initialPage, 1, numPages);
    if (target > 1) scrollToPage(target);
  }, [defaultInfo, initialPage, numPages, scrollToPage, slotWidth]);

  // Zoom, resize or rotation change page heights: keep the same spot in view.
  const lastLayoutKeyRef = useRef("");
  useLayoutEffect(() => {
    const key = `${slotWidth}/${rotation}`;
    if (!numPages || !slotWidth) return;
    if (lastLayoutKeyRef.current && lastLayoutKeyRef.current !== key) {
      const { page, fraction } = anchorRef.current;
      scrollToPage(page, fraction);
    }
    lastLayoutKeyRef.current = key;
  }, [numPages, rotation, scrollToPage, slotWidth]);

  // Lazy rendering: only pages near the visible area get a canvas + text layer.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !numPages || !slotWidth || typeof IntersectionObserver === "undefined") {
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setVisiblePages((current) => {
          let changed = false;
          const next = new Set(current);
          entries.forEach((entry) => {
            const page = Number(entry.target.getAttribute("data-page-number"));
            if (!page) return;
            if (entry.isIntersecting && !next.has(page)) {
              next.add(page);
              changed = true;
            } else if (!entry.isIntersecting && next.has(page)) {
              next.delete(page);
              changed = true;
            }
          });
          return changed ? next : current;
        });
      },
      { root: viewport, rootMargin: "150% 0px 150% 0px" },
    );
    slotRefs.current.forEach((slot) => observer.observe(slot));
    return () => observer.disconnect();
  }, [numPages, slotWidth]);

  /* ---------- document + page callbacks ---------- */

  const handleDocumentReady = useCallback(
    (nextPdfDocument) => {
      const safePage = clamp(initialPage, 1, nextPdfDocument.numPages);
      slotRefs.current = new Map();
      pageInfoRef.current = new Map();
      textCacheRef.current = new Map();
      initialScrollDoneRef.current = false;
      anchorRef.current = { page: safePage, fraction: 0 };
      setPdfDocument(nextPdfDocument);
      setNumPages(nextPdfDocument.numPages);
      setPageNumber(safePage);
      setPageInput(String(safePage));
      // Size placeholders from the first requested page until each page reports its own size.
      nextPdfDocument
        .getPage(safePage)
        .then((page) => {
          const viewport = page.getViewport({ scale: 1 });
          setDefaultInfo({ width: viewport.width, height: viewport.height, rotate: page.rotate || 0 });
        })
        .catch(() => setDefaultInfo({ width: 1, height: 1.414, rotate: 0 }));
    },
    [initialPage],
  );

  // Latest handlers, read through stable per-page callbacks.
  callbacksRef.current = {
    onPageLoad(page, pdfPage) {
      const viewport = pdfPage.getViewport({ scale: 1, rotation: pdfPage.rotate || 0 });
      const info = { width: viewport.width, height: viewport.height, rotate: pdfPage.rotate || 0 };
      const previous = pageInfoRef.current.get(page);
      if (
        !previous ||
        previous.width !== info.width ||
        previous.height !== info.height ||
        previous.rotate !== info.rotate
      ) {
        pageInfoRef.current.set(page, info);
        setPageInfoVersion((version) => version + 1);
      }
    },
    onPageRendered() {
      if (readyRef.current) return;
      readyRef.current = true;
      onReady?.();
    },
    onPageError() {
      // A single page failing after the document is showing should not hide it.
      if (!readyRef.current) onError?.();
    },
    onTextLayerReady(page) {
      if (!pendingMatchScrollRef.current) return;
      const slot = slotRefs.current.get(page);
      const viewport = viewportRef.current;
      const mark = slot?.querySelector("mark.sharedPdfViewer__hit.isCurrent");
      if (!mark || !viewport) return;
      pendingMatchScrollRef.current = false;
      const markBox = mark.getBoundingClientRect();
      const viewBox = viewport.getBoundingClientRect();
      viewport.scrollBy({
        top: markBox.top - viewBox.top - viewBox.height / 2 + markBox.height / 2,
        left:
          markBox.left < viewBox.left || markBox.right > viewBox.right
            ? markBox.left - viewBox.left - viewBox.width / 2
            : 0,
        behavior: "auto",
      });
    },
  };

  const getPageCallbacks = useCallback((page) => {
    let entry = pageCallbacks.current.get(page);
    if (!entry) {
      entry = {
        registerSlot: (node) => {
          if (node) slotRefs.current.set(page, node);
          else slotRefs.current.delete(page);
        },
        onLoadSuccess: (pdfPage) => callbacksRef.current.onPageLoad(page, pdfPage),
        onRenderSuccess: () => callbacksRef.current.onPageRendered(),
        onRenderError: () => callbacksRef.current.onPageError(),
        onTextLayerReady: () => callbacksRef.current.onTextLayerReady(page),
      };
      pageCallbacks.current.set(page, entry);
    }
    return entry;
  }, []);

  /* ---------- search ---------- */

  useEffect(() => {
    const runId = searchRunRef.current + 1;
    searchRunRef.current = runId;
    const regex = buildSearchRegex(searchQuery);
    if (!pdfDocument || !searchOpen || !regex || searchQuery.trim().length < 2) {
      setSearch({ status: "idle", matches: [], highlights: new Map(), scanned: 0 });
      setCurrentMatch(-1);
      return undefined;
    }

    const timer = window.setTimeout(async () => {
      const matches = [];
      const highlights = new Map();
      let truncated = false;
      setSearch({ status: "searching", matches: [], highlights: new Map(), scanned: 0 });
      for (let page = 1; page <= pdfDocument.numPages; page += 1) {
        if (searchRunRef.current !== runId) return;
        let entry = textCacheRef.current.get(page);
        if (!entry) {
          try {
            entry = await extractPageText(pdfDocument, page);
          } catch {
            entry = { text: "", spans: [] };
          }
          textCacheRef.current.set(page, entry);
        }
        if (searchRunRef.current !== runId) return;
        regex.lastIndex = 0;
        let found = regex.exec(entry.text);
        while (found) {
          if (!found[0].length) {
            regex.lastIndex += 1;
          } else {
            const matchIndex = matches.length;
            const start = found.index;
            const end = start + found[0].length;
            matches.push({ page, start, end });
            // Map the match back onto the text items it covers.
            let pageMap = highlights.get(page);
            if (!pageMap) {
              pageMap = new Map();
              highlights.set(page, pageMap);
            }
            entry.spans.forEach((span) => {
              if (span.end <= start || span.start >= end) return;
              const ranges = pageMap.get(span.itemIndex) || [];
              ranges.push({
                from: Math.max(start, span.start) - span.start,
                to: Math.min(end, span.end) - span.start,
                matchIndex,
              });
              pageMap.set(span.itemIndex, ranges);
            });
            if (matches.length >= MAX_SEARCH_MATCHES) {
              truncated = true;
              break;
            }
          }
          found = regex.exec(entry.text);
        }
        if (truncated) break;
        if (page % 10 === 0 && page < pdfDocument.numPages) {
          // New Map identity so the text-layer renderer picks up the new highlights.
          setSearch({
            status: "searching",
            matches: [...matches],
            highlights: new Map(highlights),
            scanned: page,
          });
        }
      }
      if (searchRunRef.current !== runId) return;
      setSearch({
        status: truncated ? "truncated" : "done",
        matches,
        highlights: new Map(highlights),
        scanned: pdfDocument.numPages,
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [pdfDocument, searchOpen, searchQuery]);

  const goToMatch = useCallback(
    (index) => {
      const match = search.matches[index];
      if (!match) return;
      setCurrentMatch(index);
      pendingMatchScrollRef.current = true;
      const slot = slotRefs.current.get(match.page);
      const viewport = viewportRef.current;
      if (slot && viewport) {
        const top = viewport.scrollTop;
        const bottom = top + viewport.clientHeight;
        // Only jump when the page is out of view; the mark scroll centres it afterwards.
        if (slot.offsetTop > bottom || slot.offsetTop + slot.offsetHeight < top) {
          goToPage(match.page);
        }
      }
    },
    [goToPage, search.matches],
  );

  // When results arrive, select the first match on or after the current page.
  const searchSelectionKey = `${search.status}:${search.matches.length > 0}`;
  useEffect(() => {
    if (!search.matches.length) {
      setCurrentMatch(-1);
      return;
    }
    if (currentMatch >= 0 && currentMatch < search.matches.length) return;
    const firstAhead = search.matches.findIndex((match) => match.page >= pageNumber);
    // While pages are still being scanned, wait for a match at or after the reader's page.
    if (firstAhead < 0 && search.status === "searching") return;
    goToMatch(firstAhead >= 0 ? firstAhead : 0);
    // Runs when a new result set first has matches; not on every scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchSelectionKey]);

  const stepMatch = useCallback(
    (direction) => {
      const total = search.matches.length;
      if (!total) return;
      const base = currentMatch < 0 ? (direction > 0 ? -1 : 0) : currentMatch;
      goToMatch((base + direction + total) % total);
    },
    [currentMatch, goToMatch, search.matches.length],
  );

  const customTextRenderer = useMemo(() => {
    if (!search.highlights.size) return undefined;
    return ({ pageNumber: itemPage, itemIndex, str }) => {
      const ranges = search.highlights.get(itemPage)?.get(itemIndex);
      if (!ranges?.length) return escapeHtml(str);
      let html = "";
      let cursor = 0;
      [...ranges]
        .sort((a, b) => a.from - b.from)
        .forEach((range) => {
          if (range.from < cursor) return;
          html += escapeHtml(str.slice(cursor, range.from));
          html += `<mark class="sharedPdfViewer__hit${
            range.matchIndex === currentMatch ? " isCurrent" : ""
          }">${escapeHtml(str.slice(range.from, range.to))}</mark>`;
          cursor = range.to;
        });
      return html + escapeHtml(str.slice(cursor));
    };
  }, [currentMatch, search.highlights]);

  const openSearch = useCallback(() => {
    setSearchOpen(true);
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
  }, []);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setSearchQuery("");
    window.requestAnimationFrame(() => viewportRef.current?.focus());
  }, []);

  const handleAppKeyDown = useCallback(
    (event) => {
      if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === "f") {
        event.preventDefault();
        openSearch();
      }
    },
    [openSearch],
  );

  let searchStatusText = "";
  if (search.status === "searching") {
    searchStatusText = search.matches.length
      ? `${search.matches.length} found, searching…`
      : `Searching… ${numPages ? Math.round((search.scanned / numPages) * 100) : 0}%`;
  } else if (search.status === "done" || search.status === "truncated") {
    searchStatusText = search.matches.length
      ? `${currentMatch >= 0 ? currentMatch + 1 : 0} of ${search.matches.length}${
          search.status === "truncated" ? "+" : ""
        }`
      : "No matches";
  } else if (searchQuery.trim().length === 1) {
    searchStatusText = "Type 2 or more letters";
  }

  /* ---------- toolbar actions (unchanged behaviour) ---------- */

  const commitPageInput = useCallback(() => {
    goToPage(pageInput);
  }, [goToPage, pageInput]);

  const setNumericZoom = useCallback((nextZoom) => {
    const safeZoom = clamp(Number(nextZoom) || 1, MIN_ZOOM, MAX_ZOOM);
    setCustomZoom(safeZoom);
    setZoomMode(String(safeZoom));
  }, []);

  const changeZoom = useCallback(
    (amount) => {
      setNumericZoom(Number((displayedZoom + amount).toFixed(2)));
    },
    [displayedZoom, setNumericZoom],
  );

  const handleZoomSelect = useCallback((event) => {
    const value = event.target.value;
    if (["auto", "page-width", "page-fit"].includes(value)) {
      setZoomMode(value);
      return;
    }
    const numericZoom = clamp(Number(value) || 1, MIN_ZOOM, MAX_ZOOM);
    setCustomZoom(numericZoom);
    setZoomMode(value);
  }, []);

  const rotateClockwise = useCallback(() => {
    setRotation((current) => (current + 90) % 360);
    setMoreMenuOpen(false);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (window.document.fullscreenElement) {
        await window.document.exitFullscreen();
      } else {
        await appRef.current?.requestFullscreen();
      }
    } catch {
      setActionMessage("Fullscreen is not available in this browser.");
    }
  }, []);

  const downloadPdf = useCallback(async () => {
    if (activeAction) return;
    setActiveAction("download");
    setActionMessage("");
    try {
      const response = await fetch(source);
      if (!response.ok) throw new Error("Download failed");
      triggerBlobDownload(await response.blob(), fileNameFromTitle(title));
    } catch {
      setActionMessage("The PDF could not be downloaded. Please try again.");
    } finally {
      setActiveAction("");
      setMoreMenuOpen(false);
    }
  }, [activeAction, source, title]);

  const printPdf = useCallback(async () => {
    if (!pdfDocument || activeAction) return;

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      setActionMessage("Allow pop-ups to print this PDF.");
      return;
    }

    printWindow.opener = null;
    printWindow.document.write(
      "<!doctype html><html><head><title>Print PDF</title>" +
        "<style>html,body{margin:0;background:#777}main{display:grid;gap:12px;padding:12px;justify-content:center}img{display:block;max-width:100%;height:auto;background:white;box-shadow:0 1px 8px #333}@media print{html,body{background:white}main{display:block;padding:0}img{width:100%;page-break-after:always;box-shadow:none}img:last-child{page-break-after:auto}}</style>" +
        "</head><body><main id=pages><p id=status style=\"color:white;font:16px system-ui\">Preparing PDF for printing…</p></main></body></html>",
    );
    printWindow.document.close();
    printWindow.document.title = fileNameFromTitle(title);

    setActiveAction("print");
    setActionMessage("Preparing all PDF pages for printing…");
    setMoreMenuOpen(false);

    try {
      const pagesRoot = printWindow.document.getElementById("pages");
      const statusNode = printWindow.document.getElementById("status");
      for (let pageIndex = 1; pageIndex <= pdfDocument.numPages; pageIndex += 1) {
        if (printWindow.closed) throw new Error("Print window closed");
        statusNode.textContent = `Preparing page ${pageIndex} of ${pdfDocument.numPages}…`;
        const page = await pdfDocument.getPage(pageIndex);
        const naturalViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 1500 / naturalViewport.width);
        const printViewport = page.getViewport({ scale });
        const canvas = window.document.createElement("canvas");
        canvas.width = Math.ceil(printViewport.width);
        canvas.height = Math.ceil(printViewport.height);
        await page.render({
          canvasContext: canvas.getContext("2d", { alpha: false }),
          viewport: printViewport,
        }).promise;
        const image = printWindow.document.createElement("img");
        image.alt = `Page ${pageIndex}`;
        image.src = canvas.toDataURL("image/jpeg", 0.94);
        pagesRoot.appendChild(image);
      }
      statusNode.remove();
      printWindow.focus();
      window.setTimeout(() => printWindow.print(), 250);
      setActionMessage("");
    } catch {
      if (!printWindow.closed) printWindow.close();
      setActionMessage("The PDF could not be prepared for printing.");
    } finally {
      setActiveAction("");
    }
  }, [activeAction, pdfDocument, title]);

  const selectThumbnail = useCallback(
    (nextPage) => {
      goToPage(nextPage);
      if (window.matchMedia("(max-width: 767px)").matches) setSidebarOpen(false);
    },
    [goToPage],
  );

  const toggleMoreMenu = useCallback(() => {
    if (moreMenuOpen) {
      setMoreMenuOpen(false);
      return;
    }

    const buttonBox = moreButtonRef.current?.getBoundingClientRect();
    if (buttonBox) {
      const menuWidth = 180;
      const menuHeight = 230;
      const preferredTop = buttonBox.bottom + 5;
      setMoreMenuPosition({
        left: clamp(buttonBox.right - menuWidth, 8, window.innerWidth - menuWidth - 8),
        top:
          preferredTop + menuHeight <= window.innerHeight - 8
            ? preferredTop
            : Math.max(8, buttonBox.top - menuHeight - 5),
      });
    }
    setMoreMenuOpen(true);
  }, [moreMenuOpen]);

  const pages = useMemo(
    () => Array.from({ length: numPages }, (_, index) => index + 1),
    [numPages],
  );

  return (
    <ViewerRoot
      className="sharedPdfViewer__app"
      ref={appRef}
      onKeyDown={handleAppKeyDown}
      data-lenis-prevent
      data-lenis-prevent-wheel
      data-lenis-prevent-touch
    >
      <TextLayerFlag />
      <div className="sharedPdfViewer__toolbar" role="toolbar" aria-label="PDF controls">
        <div className="sharedPdfViewer__toolbarTrack">
          <div className="sharedPdfViewer__controlGroup sharedPdfViewer__sidebarGroup">
            <button
              type="button"
              className={sidebarOpen ? "isActive" : ""}
              aria-label={sidebarOpen ? "Hide page thumbnails" : "Show page thumbnails"}
              aria-pressed={sidebarOpen}
              title={sidebarOpen ? "Hide page thumbnails" : "Show page thumbnails"}
              onClick={() => setSidebarOpen((current) => !current)}
            >
              <MenuOutlined />
            </button>
            <button
              type="button"
              className={searchOpen ? "isActive" : ""}
              aria-label="Search in PDF"
              aria-expanded={searchOpen}
              title="Search in PDF (Ctrl+F)"
              disabled={!pdfDocument}
              onClick={() => (searchOpen ? closeSearch() : openSearch())}
            >
              <SearchOutlined />
            </button>
          </div>

          <div className="sharedPdfViewer__separator" aria-hidden="true" />

          <div className="sharedPdfViewer__controlGroup">
            <button
              type="button"
              aria-label="Previous page"
              title="Previous page"
              disabled={pageNumber <= 1}
              onClick={() => goToPage(pageNumber - 1)}
            >
              <LeftOutlined />
            </button>
            <label className="sharedPdfViewer__pageControl">
              <span className="sharedPdfViewer__srOnly">Go to page</span>
              <input
                type="number"
                min="1"
                max={numPages || 1}
                inputMode="numeric"
                value={pageInput}
                onFocus={() => {
                  pageInputFocusedRef.current = true;
                }}
                onBlur={() => {
                  pageInputFocusedRef.current = false;
                  commitPageInput();
                }}
                onChange={(event) => setPageInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    commitPageInput();
                    event.currentTarget.blur();
                  }
                }}
              />
              <span aria-hidden="true">/</span>
              <span aria-label={`${numPages || 1} pages`}>{numPages || "-"}</span>
            </label>
            <button
              type="button"
              aria-label="Next page"
              title="Next page"
              disabled={!numPages || pageNumber >= numPages}
              onClick={() => goToPage(pageNumber + 1)}
            >
              <RightOutlined />
            </button>
          </div>

          <div className="sharedPdfViewer__separator" aria-hidden="true" />

          <div className="sharedPdfViewer__controlGroup sharedPdfViewer__zoomGroup">
            <button
              type="button"
              aria-label="Zoom out"
              title="Zoom out"
              disabled={displayedZoom <= MIN_ZOOM}
              onClick={() => changeZoom(-ZOOM_STEP)}
            >
              <MinusOutlined />
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              title="Zoom in"
              disabled={displayedZoom >= MAX_ZOOM}
              onClick={() => changeZoom(ZOOM_STEP)}
            >
              <PlusOutlined />
            </button>
            <label className="sharedPdfViewer__zoomSelectLabel">
              <span className="sharedPdfViewer__srOnly">Zoom</span>
              <select value={zoomMode} onChange={handleZoomSelect} title="Zoom level">
                {ZOOM_OPTIONS.map((option) => (
                  <option value={option.value} key={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="sharedPdfViewer__toolbarSpacer" />

          <div className="sharedPdfViewer__controlGroup sharedPdfViewer__actionGroup">
            <button
              type="button"
              aria-label="Rotate clockwise"
              title="Rotate clockwise"
              onClick={rotateClockwise}
            >
              <RotateRightOutlined />
            </button>
            <button
              type="button"
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              onClick={toggleFullscreen}
            >
              {isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
            </button>
            <button
              type="button"
              aria-label="Download PDF"
              title="Download PDF"
              disabled={Boolean(activeAction)}
              onClick={downloadPdf}
            >
              <DownloadOutlined />
            </button>
            <button
              type="button"
              aria-label="Print PDF"
              title="Print PDF"
              disabled={!pdfDocument || Boolean(activeAction)}
              onClick={printPdf}
            >
              <PrinterOutlined />
            </button>
            <div className="sharedPdfViewer__more" ref={moreMenuRef}>
              <button
                ref={moreButtonRef}
                type="button"
                aria-label="More PDF actions"
                title="More PDF actions"
                aria-haspopup="menu"
                aria-expanded={moreMenuOpen}
                onClick={toggleMoreMenu}
              >
                <MoreOutlined />
              </button>
              {moreMenuOpen ? (
                <div
                  className="sharedPdfViewer__moreMenu"
                  role="menu"
                  style={moreMenuPosition}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      openSearch();
                    }}
                  >
                    Search in PDF
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      goToPage(1);
                    }}
                  >
                    First page
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      goToPage(numPages);
                    }}
                  >
                    Last page
                  </button>
                  <button type="button" role="menuitem" onClick={rotateClockwise}>
                    Rotate clockwise
                  </button>
                  <button type="button" role="menuitem" onClick={downloadPdf}>
                    Download PDF
                  </button>
                  <button type="button" role="menuitem" onClick={printPdf}>
                    Print PDF
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {searchOpen ? (
        <div className="sharedPdfViewer__searchBar" role="search">
          <label className="sharedPdfViewer__srOnly" htmlFor="shared-pdf-search-input">
            Find in document
          </label>
          <input
            id="shared-pdf-search-input"
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            placeholder="Find in document"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                stepMatch(event.shiftKey ? -1 : 1);
              } else if (event.key === "Escape") {
                // Close only the search bar, not the whole PDF modal.
                event.preventDefault();
                event.stopPropagation();
                closeSearch();
              }
            }}
          />
          <span className="sharedPdfViewer__searchCount" role="status" aria-live="polite">
            {searchStatusText}
          </span>
          <button
            type="button"
            aria-label="Previous match"
            title="Previous match (Shift+Enter)"
            disabled={!search.matches.length}
            onClick={() => stepMatch(-1)}
          >
            <UpOutlined />
          </button>
          <button
            type="button"
            aria-label="Next match"
            title="Next match (Enter)"
            disabled={!search.matches.length}
            onClick={() => stepMatch(1)}
          >
            <DownOutlined />
          </button>
          <button type="button" aria-label="Close search" title="Close search" onClick={closeSearch}>
            <CloseOutlined />
          </button>
        </div>
      ) : null}

      {actionMessage ? (
        <div className="sharedPdfViewer__actionMessage" role="status" aria-live="polite">
          {actionMessage}
        </div>
      ) : null}

      <Document
        file={source}
        loading={null}
        error={null}
        onLoadSuccess={handleDocumentReady}
        onLoadError={onError}
        onSourceError={onError}
      >
        <div className={`sharedPdfViewer__workspace${sidebarOpen ? " hasSidebar" : ""}`}>
          {sidebarOpen ? (
            <aside className="sharedPdfViewer__sidebar" aria-label="PDF page thumbnails">
              {pages.map((thumbnailPage) => (
                <button
                  type="button"
                  className={thumbnailPage === pageNumber ? "isActive" : ""}
                  aria-label={`Open page ${thumbnailPage}`}
                  aria-current={thumbnailPage === pageNumber ? "page" : undefined}
                  onClick={() => selectThumbnail(thumbnailPage)}
                  key={thumbnailPage}
                >
                  <Thumbnail
                    pageNumber={thumbnailPage}
                    width={112}
                    devicePixelRatio={1}
                  />
                  <span>{thumbnailPage}</span>
                </button>
              ))}
            </aside>
          ) : null}

          <div
            className="sharedPdfViewer__viewport"
            ref={viewportRef}
            tabIndex="0"
            aria-label={`${title} PDF viewer, page ${pageNumber} of ${numPages || 1}`}
            onScroll={handleViewportScroll}
          >
            {slotWidth && numPages ? (
              <div className="sharedPdfViewer__pages">
                {pages.map((page) => {
                  const callbacks = getPageCallbacks(page);
                  const info = pageInfoRef.current.get(page);
                  // Add the user's rotation to the page's own /Rotate value.
                  const rotate = ((info?.rotate ?? defaultInfo?.rotate ?? 0) + rotation) % 360;
                  return (
                    <PageSlot
                      key={page}
                      pageNumber={page}
                      numPages={numPages}
                      width={slotWidth}
                      height={Math.round(slotWidth * getPageRatio(page))}
                      rotate={rotate}
                      devicePixelRatio={devicePixelRatio}
                      shouldRender={visiblePages.has(page) || page === pageNumber}
                      customTextRenderer={customTextRenderer}
                      registerSlot={callbacks.registerSlot}
                      onLoadSuccess={callbacks.onLoadSuccess}
                      onRenderSuccess={callbacks.onRenderSuccess}
                      onRenderError={callbacks.onRenderError}
                      onTextLayerReady={callbacks.onTextLayerReady}
                    />
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      </Document>
    </ViewerRoot>
  );
}
