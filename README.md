# GO Classes Course Notes Downloader

Fast, multi-threaded notes and PDF downloader for the GO Classes GATE CSE package. Downloads all annotated lecture notes across all 21 courses/subjects directly into `/mnt/storage/go classes annotated notes/`, organizing them into neat Subject and Module folders.

## Features

- **All 21 Subjects Supported**: Full core courses, compact courses, GATE PYQ practice modules, and toppers' handwritten notes.
- **Concurrent Threading**: Multi-worker concurrent downloads (configurable in `config.ini`).
- **Resumable & Fast Skipping**: Automatically skips existing notes without re-fetching CDN redirects.
- **Clean Structure**: Preserves exact course taxonomy: `<Subject>/<Module>/<Title>.pdf`.
- **Fault-Tolerant**: Safely logs missing or removed server assets (404s) without interrupting batch progress.

---

## Setup & Installation

```bash
git clone https://github.com/skc-coder/goclasses-notes-downloader.git
cd goclasses-notes-downloader
pip install beautifulsoup4
```

---

## Running the Code

### 1. Download Notes Across ALL 21 Subjects

```bash
cd /home/skc/dev/goclasses-notes-downloader && python3 download_all_notes.py
```

### 2. Download Notes for a Specific Subject

```bash
cd /home/skc/dev/goclasses-notes-downloader && python3 download_all_notes.py --subject "Algorithms"
```

### 3. List All Available Subjects

```bash
cd /home/skc/dev/goclasses-notes-downloader && python3 download_all_notes.py --list
```

---

## Update & Run

```bash
cd /home/skc/dev/goclasses-notes-downloader && git pull && python3 download_all_notes.py
```
