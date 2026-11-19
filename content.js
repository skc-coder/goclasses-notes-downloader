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
  
  // If off-canvas toggle exists and sidebar isn't active/visible, click it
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

  // Find all accordions / module toggle headers
  // Spectre CSS / Spayee structure: .accordion, .accordion-header, input[type="checkbox"][id^="accordion-"]
  const accordionCheckboxes = document.querySelectorAll('.accordion input[type="checkbox"], #sidebar input[type="checkbox"]');
  if (accordionCheckboxes.length > 0) {
    console.log(`[GOClasses Downloader] Found ${accordionCheckboxes.length} accordion checkboxes, expanding...`);
    accordionCheckboxes.forEach(cb => {
      if (!cb.checked) {
        cb.checked = true;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await sleep(400);
  }

  // Also click on any accordion headers or summary elements that are closed
  const accordionHeaders = document.querySelectorAll(
    '.accordion-header, .accordion label, #sidebar .accordion-header, .courseItems .accordion, .curriculum-header'
  );
  for (const header of accordionHeaders) {
    const accordionBody = header.parentElement ? header.parentElement.querySelector('.accordion-body, div:nth-child(2)') : null;
    if (accordionBody && window.getComputedStyle(accordionBody).display === 'none') {
      header.click();
      await sleep(100);
    }
  }
}

// Scrape course structure and PDF links from the page
async function scanCourseNotes() {
  console.log("[GOClasses Downloader] Expanding sidebar modules & scanning...");
  await expandAllModules();

  const results = [];
  const seenIds = new Set();

  // Structure in Spayee / Spectre CSS:
  // Container: #sidebar or .courseItems
  // Modules: .accordion, div.accordion
  // Inside accordion: header (module title) & body (items/lectures/notes)
  const accordions = document.querySelectorAll('#sidebar .accordion, .courseItems .accordion, div.accordion');

  if (accordions.length > 0) {
    console.log(`[GOClasses Downloader] Processing ${accordions.length} accordion modules...`);
    
    accordions.forEach((acc, accIdx) => {
      // Find module title
      let moduleTitle = "";
      const headerElem = acc.querySelector('.accordion-header, label, h3, h4, h5, .module-title');
      if (headerElem) {
        moduleTitle = sanitize(headerElem.innerText.replace(/^[>»▼▲\s]+/, "").trim());
      }
      if (!moduleTitle) {
        moduleTitle = `Module_${accIdx + 1}`;
      }

      // Now find items inside this accordion
      const items = acc.querySelectorAll('a, .courseItem, .curriculum-item, li, div[data-id], div[id]');
      
      items.forEach(item => {
        const text = (item.innerText || "").trim();
        const href = item.getAttribute('href') || item.getAttribute('data-href') || "";
        
        // Check if this item represents a note or PDF
        const isNoteOrPdf = (
          href.includes('/pdfs/') ||
          text.toLowerCase().includes('notes') ||
          text.toLowerCase().includes('annotated notes') ||
          text.toLowerCase().includes('pdf') ||
          item.querySelector('.icon-bookmark, .material-icons, i[class*="pdf"], i[class*="note"]') !== null
        );

        if (isNoteOrPdf) {
          // Clean title
          let cleanTitle = text
            .replace(/^[>»°•\s]+/, "")
            .replace(/\n.*/g, "")
            .trim();
          
          if (!cleanTitle || cleanTitle.length > 120) {
            cleanTitle = "Annotated Notes";
          }
          cleanTitle = sanitize(cleanTitle);

          let fullUrl = href;
          if (fullUrl && !fullUrl.startsWith("http") && !fullUrl.startsWith("#") && !fullUrl.startsWith("javascript")) {
            fullUrl = window.location.origin + fullUrl;
          }

          // Check if direct download or page link
          const isDirectDownload = href.includes('/download');
          
          const uniqueKey = fullUrl || `${moduleTitle}_${cleanTitle}`;
          if (!seenIds.has(uniqueKey)) {
            seenIds.add(uniqueKey);
            results.push({
              module: moduleTitle,
              title: cleanTitle,
              url: fullUrl,
              direct: isDirectDownload
            });
          }
        }
      });
    });
  }

  // Supplementary scan: any direct download button or links matching pattern
  const allDownloadBtns = document.querySelectorAll("a[href*='/pdfs/'][href*='/download'], a#download");
  allDownloadBtns.forEach((btn, idx) => {
    let href = btn.getAttribute("href");
    if (!href.startsWith("http")) href = window.location.origin + href;
    if (!seenIds.has(href)) {
      seenIds.add(href);
      const closestAcc = btn.closest(".accordion");
      let modName = "General";
      if (closestAcc) {
        const h = closestAcc.querySelector(".accordion-header, label");
        if (h) modName = sanitize(h.innerText.trim());
      }
      results.push({
        module: modName,
        title: `Note_${idx + 1}`,
        url: href,
        direct: true
      });
    }
  });

  // Current page active note if present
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
        const h = closestAcc.querySelector(".accordion-header, label");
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
    items: results,
    currentPageNote: currentPageNote
  };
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
    const itemUrl = request.url;
    if (itemUrl.includes("/pdfs/") && itemUrl.includes("/download")) {
      sendResponse({ success: true, downloadUrl: itemUrl });
      return;
    }

    // Try fetching the page HTML directly to find <a id="download" ... href="/s/courses/.../pdfs/.../download">
    fetch(itemUrl)
      .then(res => res.text())
      .then(html => {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, "text/html");
        const dlBtn = doc.querySelector("a#download, a[data-tooltip='Download'], a[href*='/pdfs/'][href*='/download']");
        if (dlBtn && dlBtn.getAttribute("href")) {
          let href = dlBtn.getAttribute("href");
          if (!href.startsWith("http")) href = window.location.origin + href;
          sendResponse({ success: true, downloadUrl: href });
        } else {
          // Fallback regex in HTML: /s/courses/[id]/pdfs/[pdfId]/download
          const match = html.match(/\/s\/courses\/[a-zA-Z0-9_-]+\/pdfs\/[a-zA-Z0-9_-]+\/download/);
          if (match) {
            sendResponse({ success: true, downloadUrl: window.location.origin + match[0] });
          } else {
            sendResponse({ success: false, error: "Download link not found in note page" });
          }
        }
      })
      .catch(err => {
        sendResponse({ success: false, error: err.message });
      });
    return true;
  }
});
