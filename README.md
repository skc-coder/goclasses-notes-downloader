# GO Classes Notes Downloader (Firefox Add-on)

A Firefox extension that batch downloads course PDF notes from GO Classes (`goclasses.in`) arranged cleanly into module-wise folders with descriptive lecture titles.

## Features
- **Module-Wise Folder Organization**: Saves notes in `<Subject>/<Module Name>/<Note Title>.pdf`.
- **Proper Filenames**: Resolves and cleans titles directly from the course syllabus instead of generic random hashes/IDs.
- **Batch Download Queue**: Progressively triggers native Firefox downloads with status bar and collision handling.
- **Dark Theme UI**: Clean interface built for fast scanning.

---

## Setup & Installation in Firefox

1. Open Firefox and go to `about:debugging#/runtime/this-firefox` in your address bar.
2. Click **"Load Temporary Add-on..."**.
3. Navigate to `/home/skc/dev/goclasses-notes-downloader/` and select `manifest.json`.
4. The addon is now active in Firefox!

---

## Running & Usage

1. Open your course page on [GO Classes](https://www.goclasses.in) (e.g. `https://www.goclasses.in/s/courses/.../take`).
2. Make sure the course sidebar with modules is expanded so items are loaded.
3. Click the **GO Classes Notes Downloader** icon in your Firefox toolbar.
4. Set the **Subject / Target Folder** name (e.g., `GOClasses_COA`).
5. Click **"🔍 Scan Sidebar Notes"** to scan all module notes and preview the tree.
6. Click **"⬇️ Download All"**. Files will be downloaded directly to your Firefox `Downloads/<Subject>/<Module>/` folder!

---

## Update & Run

```bash
cd /home/skc/dev/goclasses-notes-downloader
git pull
```
Reload the addon in `about:debugging` after pulling updates.
