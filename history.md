# GO Classes Notes Downloader - Project History

## [2026-11-19 09:25:00 IST] All Subjects & Full Course Downloader Upgrade
- **GitHub Issue**: [#1](https://github.com/skc-coder/goclasses-notes-downloader/issues/1) - Support downloading notes across all package courses and subjects
- **User Request / Problem**:
  - Initial script only downloaded notes for a single hardcoded subject (`Computer Organization and Architecture`).
  - User requested downloading notes for ALL subjects and components in the GATE CSE package, including full courses, compact courses, GATE PYQ practice modules, general sessions, and toppers' handwritten notes.
- **Root Cause**:
  - The script had `SUBJECT_NAME` and `COURSE_PAGE_URL` hardcoded to the single COA course ID (`65562af7e4b0a2a329e8d5e0`).
- **Solution & AI Implementation**:
  1. Scraped and enumerated all 21 courses in the GATE CSE package.
  2. Implemented `config.ini` for authentication cookies, concurrency, base path (`/mnt/storage/go classes annotated notes`), and options.
  3. Upgraded `download_all_notes.py` to support downloading all 21 courses sequentially with progress reporting, resume capability (skipping already downloaded files), multi-worker thread pool downloaders, and clean error handling for dead links (like 404 Spayee assets).
  4. Updated documentation in `README.md` with single copy-paste execution instructions.
