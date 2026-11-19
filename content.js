// Helper to sanitize path components for local OS filenames
function sanitize(name) {
  if (!name) return "Untitled";
  return name
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

// Extract courseId from current URL
function getCourseId() {
  const match = window.location.pathname.match(/\/s\/courses\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

// Scrape courseItems directly using the site's data attributes
function scanCourseNotes() {
  console.log("[GOClasses Downloader] Scanning course items from DOM attributes...");

  const courseId = getCourseId();
  if (!courseId) {
    throw new Error("Could not find course ID in URL: " + window.location.href);
  }

  // Find course title
  let courseTitle = "";
  const titleEl = document.querySelector(".course-title, h1, .header-title");
  if (titleEl) {
    courseTitle = sanitize(titleEl.innerText.trim());
  }
  if (!courseTitle) {
    courseTitle = "GOClasses_Course";
  }

  // All courseItems have data-type and data-title
  const allCourseItems = document.querySelectorAll(".courseItem[data-type]");
  console.log(`[GOClasses Downloader] Found ${allCourseItems.length} courseItems with data-type.`);

  const results = [];
  let currentModule = "General";
  const seenIds = new Set();

  allCourseItems.forEach((el, index) => {
    const dataType = el.getAttribute("data-type");
    const dataTitle = el.getAttribute("data-title") || el.innerText.trim();
    const dataId = el.getAttribute("data-id");

    if (dataType === "label" && dataTitle) {
      currentModule = sanitize(dataTitle.trim());
    } else if (dataType === "pdf" && dataId) {
      if (!seenIds.has(dataId)) {
        seenIds.add(dataId);
        
        let titleClean = sanitize(dataTitle.trim());
        if (!titleClean) titleClean = `Annotated Notes ${results.length + 1}`;

        // The direct download endpoint on GO Classes
        const downloadEndpoint = `https://www.goclasses.in/s/courses/${courseId}/pdfs/${dataId}/download`;

        results.push({
          courseId: courseId,
          pdfId: dataId,
          module: currentModule,
          title: titleClean,
          downloadUrl: downloadEndpoint
        });
      }
    }
  });

  console.log(`[GOClasses Downloader] Successfully discovered ${results.length} PDF notes across modules!`, results);

  return {
    courseId: courseId,
    courseTitle: courseTitle,
    items: results
  };
}

// Listen for messages from popup
browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "SCAN_NOTES") {
    try {
      const data = scanCourseNotes();
      sendResponse({ success: true, data: data });
    } catch (err) {
      console.error("[GOClasses Downloader] Scan error:", err);
      sendResponse({ success: false, error: err.message });
    }
    return true;
  }
});
