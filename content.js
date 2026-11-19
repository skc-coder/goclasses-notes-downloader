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

// Scan course items
async function scanCourseNotes() {
  console.log("[GOClasses Downloader] Expanding sidebar modules & scanning...");
  await expandAllModules();

  const results = [];
  const seenIds = new Set();

  const titleEl = document.querySelector(".course-title, h1, .header-title");
  const courseTitle = titleEl ? sanitize(titleEl.innerText.trim()) : "GOClasses_Course";

  const accordions = document.querySelectorAll('#sidebar .accordion, .courseItems .accordion, div.accordion');

  if (accordions.length > 0) {
    accordions.forEach((acc, accIdx) => {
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
      const candidateItems = acc.querySelectorAll('a, .courseItem, .curriculum-item, div[onclick], div[data-id], div[class*="item"]');
      
      candidateItems.forEach((el, itemIdx) => {
        const text = (el.innerText || "").trim();
        const href = el.getAttribute('href') || el.getAttribute('data-href') || "";
        
        if (el.children.length > 3 && !href) return;

        const isNoteOrPdf = (
          href.includes('/pdfs/') ||
          text.toLowerCase().includes('notes') ||
          text.toLowerCase().includes('annotated') ||
          text.toLowerCase().includes('pdf') ||
          el.querySelector('i.icon-bookmark, i.material-icons, i[class*="pdf"], i[class*="note"]') !== null
        );

        if (isNoteOrPdf) {
          let cleanTitle = text
            .replace(/^[>»°•\s]+/, "")
            .split("\n")[0]
            .trim();
          
          if (!cleanTitle || cleanTitle.length > 120) {
            cleanTitle = `Annotated Notes ${itemIdx + 1}`;
          }
          cleanTitle = sanitize(cleanTitle);

          // Assign a unique attribute to the element directly in DOM so we can reliably find and click it
          const uniqueDomId = `goclasses-note-${accIdx}-${itemIdx}`;
          el.setAttribute("data-gcdl-id", uniqueDomId);

          let fullUrl = href;
          if (fullUrl && !fullUrl.startsWith("http") && !fullUrl.startsWith("#") && !fullUrl.startsWith("javascript")) {
            fullUrl = window.location.origin + fullUrl;
          }

          const isDirectDownload = href.includes('/download');
          const key = fullUrl || `${moduleTitle}_${cleanTitle}_${itemIdx}`;

          if (!seenIds.has(key)) {
            seenIds.add(key);
            results.push({
              module: moduleTitle,
              title: cleanTitle,
              url: fullUrl,
              domMarkerId: uniqueDomId,
              direct: isDirectDownload
            });
          }
        }
      });
    });
  }

  return {
    courseTitle: courseTitle,
    items: results
  };
}

// Find download button element in DOM
function findDownloadButton() {
  return document.querySelector(
    "a#download, #download, a[data-tooltip='Download'], a[href*='/pdfs/'][href*='/download'], a i.material-icons"
  );
}

// Extract download URL from button element
function getHrefFromDownloadButton(btn) {
  if (!btn) return null;
  let target = btn;
  if (btn.tagName !== 'A') {
    target = btn.closest('a') || btn;
  }
  let href = target.getAttribute('href') || target.getAttribute('data-href');
  if (href && href !== '#' && !href.startsWith('javascript')) {
    if (!href.startsWith('http')) {
      href = window.location.origin + href;
    }
    return href;
  }
  return null;
}

// Click note in sidebar, wait for view, and click/extract #download
async function activateItemAndGetDownloadUrl(item) {
  console.log("[GOClasses Content] Activating item:", item.title);

  // 1. Locate the sidebar note element using the assigned data-gcdl-id marker
  let targetElem = null;
  if (item.domMarkerId) {
    targetElem = document.querySelector(`[data-gcdl-id="${item.domMarkerId}"]`);
  }

  // Fallback find by text content
  if (!targetElem) {
    const allItems = document.querySelectorAll('#sidebar a, #sidebar .courseItem, .courseItems a, .courseItems div');
    for (const el of allItems) {
      if (el.innerText && el.innerText.trim().startsWith(item.title.substring(0, 15))) {
        targetElem = el;
        break;
      }
    }
  }

  if (targetElem) {
    console.log("[GOClasses Content] Clicking sidebar note element:", targetElem);
    // Dispatch full mouse click sequence to satisfy SPA listeners
    targetElem.scrollIntoView({ block: 'nearest' });
    targetElem.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    targetElem.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    targetElem.click();
  }

  // 2. Poll for download button to appear/update with href
  const startTime = Date.now();
  let foundUrl = null;

  while (Date.now() - startTime < 4000) {
    await sleep(200);

    const btn = findDownloadButton();
    if (btn) {
      const href = getHrefFromDownloadButton(btn);
      if (href && href.includes('/download')) {
        foundUrl = href;
        console.log("[GOClasses Content] Found download href from #download:", foundUrl);
        break;
      }
      
      // If button has no href or href='#', it uses an onclick listener! Let's click it!
      // When clicked, it might open window.open(...) or navigate
      // Let's hook or trigger click
    }
  }

  // 3. If found download URL, return it
  if (foundUrl) {
    return foundUrl;
  }

  // 4. If button exists but has no direct href, trigger click on #download directly!
  const dlBtn = findDownloadButton();
  if (dlBtn) {
    console.log("[GOClasses Content] Triggering click directly on download button:", dlBtn);
    let clickTarget = dlBtn.tagName === 'A' ? dlBtn : (dlBtn.closest('a') || dlBtn);
    
    // In case the click opens a new tab via window.open, let's also trigger click
    clickTarget.click();
    await sleep(500);

    const hrefAfterClick = getHrefFromDownloadButton(clickTarget);
    if (hrefAfterClick) return hrefAfterClick;
  }

  return null;
}

// Listen for messages from popup / background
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
        sendResponse({ success: false, error: "Download link not found on note page" });
      }
    }).catch(err => {
      sendResponse({ success: false, error: err.message });
    });
    return true;
  }
});
