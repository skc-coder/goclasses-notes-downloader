// Background script runs persistently even if the popup is closed
let downloadQueue = [];
let isDownloading = false;
let currentProgress = { done: 0, total: 0, currentTitle: "", statusText: "Ready" };

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "START_DOWNLOAD_QUEUE") {
    downloadQueue = message.items;
    const subjectFolder = message.subjectFolder || "GOClasses_Notes";
    const courseTabId = message.courseTabId;

    if (!isDownloading) {
      runQueue(downloadQueue, subjectFolder, courseTabId);
    }
    sendResponse({ success: true, running: true });
    return true;
  } else if (message.action === "GET_QUEUE_STATUS") {
    sendResponse({
      success: true,
      isDownloading: isDownloading,
      progress: currentProgress
    });
    return true;
  }
});

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

// Fetch signed CDN link by hitting /s/courses/.../pdfs/.../download
async function fetchSignedCdnUrl(downloadUrl) {
  try {
    console.log("[Background] Resolving signed CDN URL for:", downloadUrl);
    // Method A: fetch with redirect follow
    const res = await fetch(downloadUrl, {
      method: "GET",
      redirect: "follow",
      credentials: "include"
    });
    
    // Check if the final redirected URL points to vcdn.spayee.in or cloudfront or S3
    if (res.url && res.url !== downloadUrl && res.url.includes(".pdf")) {
      console.log("[Background] Redirect resolved to signed URL:", res.url);
      return res.url;
    }

    // Method B: inspect if response is HTML or redirect header
    const text = await res.text();
    // Look for vcdn.spayee.in or .pdf?Expires= inside
    const match = text.match(/https?:\/\/[^\s"']+\.pdf\?[^\s"']+/);
    if (match) {
      return match[0].replace(/&amp;/g, "&");
    }

    // If res.url has pdf
    return res.url;
  } catch (err) {
    console.warn("[Background] Fetch redirect error:", err);
    return downloadUrl;
  }
}

async function runQueue(items, subjectFolder, tabId) {
  isDownloading = true;
  currentProgress = {
    done: 0,
    total: items.length,
    currentTitle: "",
    statusText: `Starting download of ${items.length} notes...`
  };

  let downloadedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    currentProgress.done = i;
    currentProgress.currentTitle = item.title;
    currentProgress.statusText = `[${i + 1}/${items.length}] Processing: ${item.title}...`;

    console.log(`[Background Queue] Processing note ${i + 1}/${items.length}:`, item.title);

    let finalDownloadUrl = null;

    // 1. Resolve note's download URL from content script in the course tab
    try {
      const resolveRes = await browser.tabs.sendMessage(tabId, {
        action: "RESOLVE_NOTE_DOWNLOAD_URL",
        item: item
      });

      if (resolveRes && resolveRes.success && resolveRes.downloadUrl) {
        finalDownloadUrl = resolveRes.downloadUrl;
      }
    } catch (tabErr) {
      console.warn("[Background] Could not communicate with course tab:", tabErr);
    }

    if (!finalDownloadUrl) {
      console.warn(`[Background] Failed to find download URL for: ${item.title}`);
      failedCount++;
      continue;
    }

    // 2. Resolve the final signed CDN URL (e.g. vcdn.spayee.in/spees/.../original.pdf?Expires=...&Signature=...)
    let signedUrl = finalDownloadUrl;
    if (finalDownloadUrl.includes("/pdfs/") && finalDownloadUrl.includes("/download")) {
      signedUrl = await fetchSignedCdnUrl(finalDownloadUrl);
    }

    // 3. Initiate native download to structured folder
    const modClean = (item.module || "General").replace(/[/\\?%*:|"<>]/g, "-").trim();
    const titleClean = (item.title || `Note_${i+1}`).replace(/[/\\?%*:|"<>]/g, "-").trim();
    const targetFilename = `${subjectFolder}/${modClean}/${titleClean}.pdf`;

    try {
      console.log(`[Background] Initiating download of ${targetFilename} from ${signedUrl}`);
      await browser.downloads.download({
        url: signedUrl,
        filename: targetFilename,
        conflictAction: "uniquify",
        saveAs: false
      });
      downloadedCount++;
    } catch (dlErr) {
      console.error(`[Background] Download failed for ${targetFilename}:`, dlErr);
      failedCount++;
    }

    await sleep(400);
  }

  isDownloading = false;
  currentProgress.done = items.length;
  currentProgress.statusText = `Done! Downloaded ${downloadedCount} notes (${failedCount} failed). Saved in '${subjectFolder}/'.`;
}
