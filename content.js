// Helper to sanitize path components for local OS filenames
function sanitize(name) {
  if (!name) return "Untitled";
  return name
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

// Scrape course structure and PDF links from the page
function scanCourseNotes() {
  console.log("[GOClasses Downloader] Scanning course items...");

  // Try to find course title
  let courseTitle = "";
  const headerElem = document.querySelector(".course-title, h1, .header-title, .course-name");
  if (headerElem) {
    courseTitle = headerElem.innerText.trim();
  }

  const results = [];
  
  // Strategy A: Scan modules/sections in sidebar
  // Course players commonly use accordion items, section lists, or li items
  // Let's identify module containers or headings
  const moduleSelectors = [
    ".curriculum-item",
    ".course-section",
    ".accordion-item",
    ".chapter-item",
    ".module-item",
    ".section-item",
    "li.section",
    "div.section"
  ];

  // Also look for sidebar links directly
  const allLinks = Array.from(document.querySelectorAll("a, [role='button'], div.item, li"));
  
  let currentModuleName = "General";
  let moduleCount = 0;

  // Walk through candidate elements in the sidebar or curriculum container
  const sidebar = document.querySelector("#sidebar, .sidebar, .course-sidebar, .course-outline, .curriculum, body");
  
  // Find all elements that either look like module headers or item links
  const elements = sidebar ? sidebar.querySelectorAll("*") : document.querySelectorAll("*");

  // Track items found to prevent duplicates
  const seenUrls = new Set();

  // Alternative targeted search:
  // Find all text or nodes mentioning "Module" or containing collapsible toggles
  // Also look for links or items with notes / pdf icons / download links
  
  // Let's inspect all elements with text or attributes
  for (const el of elements) {
    // Check if element is a module header
    const text = (el.innerText || "").trim();
    
    // Check if this element is specifically a section/module title header
    const isModuleHeader = (
      (el.tagName === 'H3' || el.tagName === 'H4' || el.tagName === 'H5' || el.classList.contains('section-title') || el.classList.contains('chapter-title') || el.classList.contains('accordion-toggle') || el.classList.contains('panel-title')) &&
      text.length > 0 && text.length < 120 &&
      (text.toLowerCase().includes("module") || text.toLowerCase().includes("chapter") || text.toLowerCase().includes("section"))
    );

    if (isModuleHeader && text !== currentModuleName) {
      currentModuleName = sanitize(text.split("\n")[0]);
      continue;
    }

    // Check if element is a link or item for notes
    // User mentioned:
    // "Annotated Notes -Fixed Point Representation"
    // "download button <a id='download' class='btn btn-sm btn-link tooltip tooltip-left' data-tooltip='Download' href='/s/courses/.../pdfs/.../download' target='_blank'>"
    // Also the sidebar item itself may have href or data-id or navigate to the notes view
    let href = el.getAttribute("href") || el.getAttribute("data-href") || "";
    
    // Case 1: Direct PDF download link or item link
    const isPdfDownload = href.includes("/pdfs/") && href.includes("/download");
    const isNoteItem = (
      el.tagName === 'A' && (
        href.includes("/pdfs/") ||
        href.includes("/notes") ||
        href.includes("/materials") ||
        text.toLowerCase().includes("annotated notes") ||
        text.toLowerCase().includes("notes")
      )
    );

    if (isPdfDownload) {
      const fullUrl = href.startsWith("http") ? href : window.location.origin + href;
      if (!seenUrls.has(fullUrl)) {
        seenUrls.add(fullUrl);
        let noteTitle = text.replace(/download/i, "").trim() || "Annotated Notes";
        if (noteTitle.length === 0 || noteTitle.length > 100) {
          noteTitle = "Annotated Notes";
        }
        results.push({
          module: currentModuleName,
          title: sanitize(noteTitle),
          url: fullUrl,
          direct: true
        });
      }
    } else if (isNoteItem && href && !href.startsWith("#") && !href.startsWith("javascript")) {
      const fullUrl = href.startsWith("http") ? href : window.location.origin + href;
      if (!seenUrls.has(fullUrl)) {
        seenUrls.add(fullUrl);
        results.push({
          module: currentModuleName,
          title: sanitize(text.split("\n")[0]),
          url: fullUrl,
          direct: false
        });
      }
    }
  }

  // If download button is currently present on the active page (the currently viewed note)
  const currentDownloadBtn = document.querySelector("a#download, a[data-tooltip='Download'], a[href*='/pdfs/'][href*='/download']");
  let currentPageNote = null;
  if (currentDownloadBtn) {
    const activeHref = currentDownloadBtn.getAttribute("href");
    if (activeHref) {
      const fullActiveUrl = activeHref.startsWith("http") ? activeHref : window.location.origin + activeHref;
      // Get title from active lecture/item in sidebar or page
      const activeItem = document.querySelector(".active, .current, .selected, h2, h1");
      const activeTitle = activeItem ? activeItem.innerText.trim().split("\n")[0] : "Current Note";
      currentPageNote = {
        module: currentModuleName || "Current Module",
        title: sanitize(activeTitle),
        url: fullActiveUrl,
        direct: true
      };
    }
  }

  // Also query Spayee / Graphy API / window state if present!
  // Spayee / Graphy is the LMS platform powering goclasses.in (very standard structure)
  // They store course curriculum in window.__INITIAL_STATE__ or similar objects
  let stateItems = [];
  try {
    if (window.courseData || window.__INITIAL_STATE__ || window.spayeeData) {
      console.log("[GOClasses Downloader] LMS state object found");
    }
  } catch (e) {}

  return {
    courseTitle: sanitize(courseTitle) || "GOClasses",
    items: results,
    currentPageNote: currentPageNote
  };
}

// Listen for messages from popup
browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "SCAN_NOTES") {
    const data = scanCourseNotes();
    sendResponse({ success: true, data: data });
  } else if (request.action === "FETCH_PDF_URL_FROM_PAGE") {
    // If an item needs to be fetched by opening or fetching HTML to find a#download
    fetch(request.url)
      .then(r => r.text())
      .then(html => {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, "text/html");
        const downloadBtn = doc.querySelector("a#download, a[data-tooltip='Download'], a[href*='/pdfs/'][href*='/download']");
        if (downloadBtn && downloadBtn.getAttribute("href")) {
          let href = downloadBtn.getAttribute("href");
          if (!href.startsWith("http")) href = window.location.origin + href;
          sendResponse({ success: true, downloadUrl: href });
        } else {
          // Check for iframe or embedded PDF viewer
          const iframe = doc.querySelector("iframe[src*='pdf'], embed[src*='pdf'], object[data*='pdf']");
          if (iframe) {
            let src = iframe.getAttribute("src") || iframe.getAttribute("data");
            if (!src.startsWith("http")) src = window.location.origin + src;
            sendResponse({ success: true, downloadUrl: src });
          } else {
            sendResponse({ success: false, error: "Download link not found in page" });
          }
        }
      })
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true; // asynchronous response
  }
});
