// Helper to sanitize path components for local OS filenames
function sanitize(name) {
  if (!name) return "Untitled";
  return name
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Automatically ensure the sidebar is open
async function ensureSidebarOpen() {
  const sidebar = document.querySelector("#sidebar, .off-canvas-sidebar, .course-sidebar");
  const toggleBtn = document.querySelector("a.off-canvas-toggle[href='#sidebar'], .off-canvas-toggle");
  
  if (toggleBtn) {
    const isSidebarVisible = sidebar && (
      sidebar.classList.contains("active") ||
      (window.getComputedStyle(sidebar).display !== "none" &&
       window.getComputedStyle(sidebar).visibility !== "hidden")
    );
    if (!isSidebarVisible) {
      console.log("[GOClasses Downloader] Opening sidebar via toggle button...");
      toggleBtn.click();
      await sleep(400);
    }
  }
}

// Automatically expand all collapsed accordion modules so all lecture items are in the DOM
async function expandAllModules() {
  await ensureSidebarOpen();

  // Spectre CSS / Spayee structure: .accordion, .accordion-header, input[type="checkbox"][id^="accordion-"]
  const accordionCheckboxes = document.querySelectorAll('.accordion input[type="checkbox"], #sidebar input[type="checkbox"]');
  if (accordionCheckboxes.length > 0) {
    accordionCheckboxes.forEach(cb => {
      if (!cb.checked) {
        cb.checked = true;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await sleep(300);
  }

  const accordionHeaders = document.querySelectorAll(
    '.accordion-header, .accordion label, #sidebar .accordion-header, .courseItems .accordion, .curriculum-header'
  );
  for (const header of accordionHeaders) {
    const accordionBody = header.parentElement ? header.parentElement.querySelector('.accordion-body, div:nth-child(2)') : null;
    if (accordionBody && window.getComputedStyle(accordionBody).display === 'none') {
      header.click();
      await sleep(50);
    }
  }
}

// Extract course structure by traversing all accordions and items
async function scanCourseNotes() {
  console.log("[GOClasses Downloader] Expanding sidebar modules & scanning...");
  await expandAllModules();

  const results = [];
  const seenUrls = new Set();

  // Try extracting course title
  const titleEl = document.querySelector(".course-title, h1, .header-title");
  const courseTitle = titleEl ? sanitize(titleEl.innerText.trim()) : "GOClasses_Course";

  // Accordions in Spayee
  const accordions = document.querySelectorAll('#sidebar .accordion, .courseItems .accordion, div.accordion');

  if (accordions.length > 0) {
    accordions.forEach((acc, accIdx) => {
      // Find module title: often in label or header
      let moduleTitle = "";
      const headerElem = acc.querySelector('label, .accordion-header, h3, h4, h5, .module-title, div:first-child');
      if (headerElem) {
        moduleTitle = headerElem.innerText
          .replace(/^[>»▼▲\s]+/, "")
          .split("\n")[0]
          .trim();
      }
      if (!moduleTitle || moduleTitle.length > 80) {
        moduleTitle = `Module_${accIdx + 1}`;
      }
      moduleTitle = sanitize(moduleTitle);

      // Find all clickable course items in this module
      // Each lecture or note in Spayee is usually a div or a inside the accordion body
      const candidateItems = acc.querySelectorAll('a, .courseItem, .curriculum-item, div[onclick], div[data-id], div[class*="item"]');
      
      candidateItems.forEach((el, itemIdx) => {
        const text = (el.innerText || "").trim();
        const href = el.getAttribute('href') || el.getAttribute('data-href') || "";
        
        // Skip pure container elements
        if (el.children.length > 3 && !href) return;

        const isNoteOrPdf = (
          href.includes('/pdfs/') ||
          text.toLowerCase().includes('notes') ||
          text.toLowerCase().includes('annotated') ||
          text.toLowerCase().includes('pdf') ||
          el.querySelector('i.icon-bookmark, i.material-icons, i[class*="pdf"], i[class*="note"]') !== null
        );

        if (isNoteOrPdf) {
          // Clean title
          let cleanTitle = text
            .replace(/^[>»°•\s]+/, "")
            .split("\n")[0]
            .trim();
          
          if (!cleanTitle || cleanTitle.length > 120) {
            cleanTitle = `Annotated Notes ${itemIdx + 1}`;
          }
          cleanTitle = sanitize(cleanTitle);

          // Get unique item identifier or selector so we can click it if needed
          let elId = el.id ? `#${el.id}` : null;
          if (!elId && el.getAttribute("data-id")) {
            elId = `[data-id="${el.getAttribute("data-id")}"]`;
          }

          let fullUrl = href;
          if (fullUrl && !fullUrl.startsWith("http") && !fullUrl.startsWith("#") && !fullUrl.startsWith("javascript")) {
            fullUrl = window.location.origin + fullUrl;
          }

          const isDirectDownload = href.includes('/download');
          const key = fullUrl || `${moduleTitle}_${cleanTitle}_${itemIdx}`;

          if (!seenUrls.has(key)) {
            seenUrls.add(key);
            results.push({
              module: moduleTitle,
              title: cleanTitle,
              url: fullUrl,
              elementId: elId,
              itemIndexInModule: itemIdx,
              accordionIndex: accIdx,
              direct: isDirectDownload
            });
          }
        }
      });
    });
  }

  // If download button is currently active on the page, include it
  const currentDownloadBtn = document.querySelector("a#download, a[data-tooltip='Download'], a[href*='/pdfs/'][href*='/download']");
  let currentPageNote = null;
  if (currentDownloadBtn) {
    let activeHref = currentDownloadBtn.getAttribute("href");
    if (activeHref) {
      if (!activeHref.startsWith("http")) activeHref = window.location.origin + activeHref;
      const selectedItem = document.querySelector(".courseItems .selected, #sidebar .selected, .active");
      const title = selectedItem ? selectedItem.innerText.split("\n")[0] : "Current Note";
      const closestAcc = selectedItem ? selectedItem.closest(".accordion") : null;
      let mod = "General";
      if (closestAcc) {
        const h = closestAcc.querySelector("label, .accordion-header");
        if (h) mod = sanitize(h.innerText.trim());
      }
      currentPageNote = {
        module: mod,
        title: sanitize(title),
        url: activeHref,
        direct: true
      };
    }
  }

  return {
    courseTitle: courseTitle,
    items: results,
    currentPageNote: currentPageNote
  };
}

// Click an item in the sidebar, wait for note page to load, and grab the download URL
async function activateItemAndGetDownloadUrl(item) {
  console.log("[GOClasses Downloader] Activating item:", item);
  
  // Method 1: If direct download URL is already known
  if (item.url && item.url.includes("/pdfs/") && item.url.includes("/download")) {
    return item.url;
  }

  // Method 2: Click the element in the DOM
  let targetElem = null;
  if (item.elementId) {
    targetElem = document.querySelector(item.elementId);
  }
  
  if (!targetElem && typeof item.accordionIndex === "number") {
    const accordions = document.querySelectorAll('#sidebar .accordion, .courseItems .accordion, div.accordion');
    const acc = accordions[item.accordionIndex];
    if (acc) {
      const candidates = acc.querySelectorAll('a, .courseItem, .curriculum-item, div[onclick], div[data-id], div[class*="item"]');
      // Find element matching title text
      for (const c of candidates) {
        if (c.innerText && c.innerText.includes(item.title.substring(0, 15))) {
          targetElem = c;
          break;
        }
      }
      if (!targetElem && candidates[item.itemIndexInModule]) {
        targetElem = candidates[item.itemIndexInModule];
      }
    }
  }

  if (targetElem) {
    // Click the element to trigger SPA router navigation
    console.log("[GOClasses Downloader] Clicking element in sidebar:", targetElem);
    targetElem.click();
    
    // Poll for up to 3 seconds for a#download to update in the DOM
    const startTime = Date.now();
    while (Date.now() - startTime < 3500) {
      await sleep(250);
      const dlBtn = document.querySelector("a#download, a[data-tooltip='Download'], a[href*='/pdfs/'][href*='/download']");
      if (dlBtn && dlBtn.getAttribute("href")) {
        let href = dlBtn.getAttribute("href");
        if (!href.startsWith("http")) href = window.location.origin + href;
        return href;
      }
    }
  }

  // Method 3: Try fetching the item url if it's a valid link
  if (item.url && item.url.startsWith("http")) {
    try {
      const res = await fetch(item.url);
      const html = await res.text();
      const match = html.match(/\/s\/courses\/[a-zA-Z0-9_-]+\/pdfs\/[a-zA-Z0-9_-]+\/download/);
      if (match) {
        return window.location.origin + match[0];
      }
    } catch (e) {
      console.warn("Fetch error:", e);
    }
  }

  return null;
}

// Listen for messages from popup
browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "SCAN_NOTES") {
    scanCourseNotes().then(data => {
      sendResponse({ success: true, data: data });
    }).catch(err => {
      sendResponse({ success: false, error: err.message });
    });
    return true; // async
  } else if (request.action === "RESOLVE_NOTE_DOWNLOAD_URL") {
    activateItemAndGetDownloadUrl(request.item).then(downloadUrl => {
      if (downloadUrl) {
        sendResponse({ success: true, downloadUrl: downloadUrl });
      } else {
        sendResponse({ success: false, error: "Could not find download link for this note" });
      }
    }).catch(err => {
      sendResponse({ success: false, error: err.message });
    });
    return true;
  }
});
