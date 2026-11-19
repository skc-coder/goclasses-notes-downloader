let downloadQueue = [];
let isDownloading = false;
let currentProgress = { done: 0, total: 0, currentTitle: "", statusText: "Ready" };

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "START_DOWNLOAD_QUEUE") {
    downloadQueue = message.items;
    const subjectFolder = message.subjectFolder || "GOClasses_Notes";

    if (!isDownloading) {
      runQueue(downloadQueue, subjectFolder);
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

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

// Download pipeline with progress logging
async function runQueue(items, subjectFolder) {
  isDownloading = true;
  currentProgress = {
    done: 0,
    total: items.length,
    currentTitle: "",
    statusText: `Starting download of ${items.length} notes...`
  };

  let downloadedCount = 0;
  let failedCount = 0;

  console.log(`[Background Queue] Starting batch download of ${items.length} notes to '${subjectFolder}'`);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    currentProgress.done = i;
    currentProgress.currentTitle = item.title;
    currentProgress.statusText = `[${i + 1}/${items.length}] Downloading: ${item.title}...`;

    console.log(`[Background Queue] [${i + 1}/${items.length}] ${item.module} -> ${item.title}`);

    const modClean = (item.module || "General").replace(/[/\\?%*:|"<>]/g, "-").trim();
    const titleClean = (item.title || `Note_${i+1}`).replace(/[/\\?%*:|"<>]/g, "-").trim();
    const targetFilename = `${subjectFolder}/${modClean}/${titleClean}.pdf`;

    try {
      // Firefox browser.downloads.download natively follows 302 redirects to the signed S3/CDN PDF
      // and preserves cookies/session credentials from goclasses.in!
      const downloadId = await browser.downloads.download({
        url: item.downloadUrl,
        filename: targetFilename,
        conflictAction: "uniquify",
        saveAs: false
      });
      console.log(`[Background Queue] Download initiated with ID: ${downloadId} -> ${targetFilename}`);
      downloadedCount++;
    } catch (dlErr) {
      console.error(`[Background Queue] Download failed for ${item.title}:`, dlErr);
      failedCount++;
    }

    // Gentle pacing between downloads
    await sleep(400);
  }

  isDownloading = false;
  currentProgress.done = items.length;
  currentProgress.statusText = `Finished! Downloaded ${downloadedCount}/${items.length} notes to '${subjectFolder}/'.`;
  console.log(`[Background Queue] Completed! Downloaded: ${downloadedCount}, Failed: ${failedCount}`);
}
