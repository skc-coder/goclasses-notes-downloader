let scannedItems = [];

const btnScan = document.getElementById("btn-scan");
const btnDownload = document.getElementById("btn-download");
const statusDiv = document.getElementById("status");
const subfolderInput = document.getElementById("subfolder");
const treeContainer = document.getElementById("tree-container");
const progressWrap = document.getElementById("progress-wrap");
const progressFill = document.getElementById("progress-fill");

function setStatus(text, isError = false) {
  statusDiv.textContent = text;
  statusDiv.style.color = isError ? "#f85149" : "#c9d1d9";
}

function updateProgress(done, total) {
  progressWrap.style.display = "block";
  const pct = Math.round((done / total) * 100);
  progressFill.style.width = pct + "%";
}

btnScan.addEventListener("click", async () => {
  setStatus("Scanning page sidebar for notes...");
  btnScan.disabled = true;
  treeContainer.style.display = "none";
  treeContainer.innerHTML = "";

  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tabs || tabs.length === 0) {
      setStatus("Error: No active tab found.", true);
      btnScan.disabled = false;
      return;
    }

    const tab = tabs[0];
    if (!tab.url || !tab.url.includes("goclasses.in")) {
      setStatus("Please open a goclasses.in course page first!", true);
      btnScan.disabled = false;
      return;
    }

    // Try messaging content script
    let response;
    try {
      response = await browser.tabs.sendMessage(tab.id, { action: "SCAN_NOTES" });
    } catch (e) {
      // Content script might need to be injected manually
      await browser.tabs.executeScript(tab.id, { file: "content.js" });
      response = await browser.tabs.sendMessage(tab.id, { action: "SCAN_NOTES" });
    }

    if (response && response.success) {
      const data = response.data;
      scannedItems = data.items || [];
      
      // If current page note was found and not already in items, prepend or add
      if (data.currentPageNote) {
        const exists = scannedItems.some(i => i.url === data.currentPageNote.url);
        if (!exists) {
          scannedItems.unshift(data.currentPageNote);
        }
      }

      if (scannedItems.length === 0) {
        setStatus("No notes found. Make sure the sidebar is expanded.", true);
        btnDownload.disabled = true;
      } else {
        setStatus(`Found ${scannedItems.length} notes across modules!`);
        btnDownload.disabled = false;
        renderTree(scannedItems);
      }
    } else {
      setStatus("Failed to scan: " + (response ? response.error : "Unknown error"), true);
    }
  } catch (err) {
    setStatus("Error: " + err.message, true);
  } finally {
    btnScan.disabled = false;
  }
});

function renderTree(items) {
  treeContainer.innerHTML = "";
  treeContainer.style.display = "block";

  // Group by module
  const groups = {};
  for (const it of items) {
    const mod = it.module || "General";
    if (!groups[mod]) groups[mod] = [];
    groups[mod].push(it);
  }

  for (const mod in groups) {
    const modDiv = document.createElement("div");
    modDiv.className = "tree-module";
    modDiv.textContent = `📁 ${mod} (${groups[mod].length})`;
    treeContainer.appendChild(modDiv);

    for (const item of groups[mod]) {
      const itDiv = document.createElement("div");
      itDiv.className = "tree-item";
      itDiv.textContent = `📄 ${item.title}.pdf`;
      treeContainer.appendChild(itDiv);
    }
  }
}

btnDownload.addEventListener("click", async () => {
  if (scannedItems.length === 0) return;

  btnDownload.disabled = true;
  btnScan.disabled = true;
  updateProgress(0, scannedItems.length);

  const subjectFolder = (subfolderInput.value || "GOClasses_Notes")
    .replace(/[/\\?%*:|"<>]/g, "-")
    .trim();

  let downloadedCount = 0;
  let failedCount = 0;

  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const activeTabId = tabs[0]?.id;

  for (let i = 0; i < scannedItems.length; i++) {
    const item = scannedItems[i];
    setStatus(`[${i + 1}/${scannedItems.length}] Processing: ${item.title}...`);

    let downloadUrl = item.url;

    // If item link is a page instead of direct pdf download link, fetch download link from it
    if (!item.direct) {
      try {
        const fetchRes = await browser.tabs.sendMessage(activeTabId, {
          action: "RESOLVE_NOTE_DOWNLOAD_URL",
          item: item
        });
        if (fetchRes && fetchRes.success && fetchRes.downloadUrl) {
          downloadUrl = fetchRes.downloadUrl;
        } else {
          console.warn("Could not find download URL for:", item.title, fetchRes ? fetchRes.error : "");
          downloadUrl = null;
        }
      } catch (err) {
        console.warn("Error fetching note page for:", item.title, err);
        downloadUrl = null;
      }
    }

    if (!downloadUrl) {
      console.warn("Skipping item without valid download URL:", item.title);
      failedCount++;
      continue;
    }

    // Prepare filename formatted with module directory
    const modClean = (item.module || "General").replace(/[/\\?%*:|"<>]/g, "-").trim();
    const titleClean = (item.title || `Note_${i+1}`).replace(/[/\\?%*:|"<>]/g, "-").trim();
    const finalFilename = `${subjectFolder}/${modClean}/${titleClean}.pdf`;

    try {
      await browser.downloads.download({
        url: downloadUrl,
        filename: finalFilename,
        conflictAction: "uniquify",
        saveAs: false
      });
      downloadedCount++;
    } catch (dlErr) {
      console.error("Download error:", dlErr);
      failedCount++;
    }

    updateProgress(i + 1, scannedItems.length);
    // Slight pause to avoid overloading download queue
    await new Promise(r => setTimeout(r, 350));
  }

  setStatus(`Completed! Downloaded: ${downloadedCount}, Failed: ${failedCount}. Saved in '${subjectFolder}/'`);
  btnDownload.disabled = false;
  btnScan.disabled = false;
});
