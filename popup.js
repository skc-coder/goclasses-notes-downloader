let scannedItems = [];
let statusPollInterval = null;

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
  if (total <= 0) return;
  progressWrap.style.display = "block";
  const pct = Math.round((done / total) * 100);
  progressFill.style.width = pct + "%";
}

// Poll background script to display live status even if popup was reopened
async function checkBackgroundStatus() {
  try {
    const res = await browser.runtime.sendMessage({ action: "GET_QUEUE_STATUS" });
    if (res && res.success) {
      if (res.isDownloading) {
        btnDownload.disabled = true;
        btnScan.disabled = true;
        setStatus(res.progress.statusText);
        updateProgress(res.progress.done, res.progress.total);
      } else if (res.progress.statusText && res.progress.statusText !== "Ready") {
        setStatus(res.progress.statusText);
        if (res.progress.total > 0) {
          updateProgress(res.progress.done, res.progress.total);
        }
      }
    }
  } catch (e) {}
}

checkBackgroundStatus();
statusPollInterval = setInterval(checkBackgroundStatus, 800);

btnScan.addEventListener("click", async () => {
  setStatus("Expanding modules and scanning sidebar...");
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

    let response;
    try {
      response = await browser.tabs.sendMessage(tab.id, { action: "SCAN_NOTES" });
    } catch (e) {
      await browser.tabs.executeScript(tab.id, { file: "content.js" });
      response = await browser.tabs.sendMessage(tab.id, { action: "SCAN_NOTES" });
    }

    if (response && response.success) {
      const data = response.data;
      scannedItems = data.items || [];

      if (data.currentPageNote) {
        const exists = scannedItems.some(i => i.url === data.currentPageNote.url);
        if (!exists) {
          scannedItems.unshift(data.currentPageNote);
        }
      }

      if (scannedItems.length === 0) {
        setStatus("No notes found in sidebar.", true);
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

  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const activeTabId = tabs[0]?.id;

  const subjectFolder = (subfolderInput.value || "GOClasses_Notes")
    .replace(/[/\\?%*:|"<>]/g, "-")
    .trim();

  btnDownload.disabled = true;
  btnScan.disabled = true;
  setStatus("Download started in background! You can close this popup or click anywhere safely.");

  // Delegate entire queue execution to the persistent background script
  await browser.runtime.sendMessage({
    action: "START_DOWNLOAD_QUEUE",
    items: scannedItems,
    subjectFolder: subjectFolder,
    courseTabId: activeTabId
  });
});
