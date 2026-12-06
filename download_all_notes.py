#!/usr/bin/env python3
"""
GO Classes Comprehensive Multi-Subject Notes Downloader
Downloads all course notes and annotated PDFs across all subjects in the
GO Classes GATE CSE package directly into structured directories on disk.

Directory Structure:
  <target_base_dir>/<Subject Name>/<MM. Module Name>/<NN. Title>.pdf
where MM is module serial number and NN is note serial number.
"""

import os
import re
import sys
import time
import shutil
import argparse
import configparser
import urllib.request
import urllib.error
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from bs4 import BeautifulSoup

# Config and defaults
CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.ini")

DEFAULT_TARGET_BASE = "/mnt/storage/go classes annotated notes"
DEFAULT_PACKAGE_URL = "https://www.goclasses.in/courses/GATE-CSE-Complete-Course-635e946de4b08e8c9d8b1aac"
DEFAULT_WORKERS = 3

ALL_COURSES = [
    {"id": "63f9aa9be4b0a8a370cfb0ad", "title": "Discrete Mathematics"},
    {"id": "625613d10cf2ad8d82475130", "title": "Discrete Mathematics - Compact Course, GATE PYQs, Practice"},
    {"id": "60fdd8530cf2c7989e1f109d", "title": "Engineering Mathematics"},
    {"id": "621a70950cf222b2feb6033e", "title": "Algorithms"},
    {"id": "60fdd7eb0cf2c7989e1f1098", "title": "Aptitude"},
    {"id": "621a02a60cf242311be950a4", "title": "C Programming"},
    {"id": "60fdd5880cf24b442d1c8f1e", "title": "Compiler Design"},
    {"id": "62e770ae0cf29f3db8f01636", "title": "Computer Networks"},
    {"id": "6a79a31bd83ac9ba86cb29e3", "title": "Computer Networks - Compact Course, GATE PYQs, Practice"},
    {"id": "65562af7e4b0a2a329e8d5e0", "title": "Computer Organization and Architecture"},
    {"id": "62655aaa0cf21b4eea415dbb", "title": "Data Structures"},
    {"id": "60fdd8ab0cf2c7989e1f109f", "title": "Database Management Systems (DBMS)"},
    {"id": "63b1e110e4b09e5b50fc3164", "title": "Database Management System - Compact Course, GATE PYQs, Practice"},
    {"id": "62aa64860cf2d98f15f6229b", "title": "Digital Logic"},
    {"id": "62d31be80cf2a792a5f4d1a1", "title": "Digital Logic - Compact Course, GATE PYQs, Practice"},
    {"id": "65df381de4b0c74a67f3221b", "title": "General Sessions - GATE CS, DA"},
    {"id": "60fdd1ac0cf2ab85f9c65136", "title": "Operating Systems"},
    {"id": "6a1faf64e0a7e793b41dc597", "title": "Operating Systems - Compact Course"},
    {"id": "60fdd9810cf2279d7d966677", "title": "Theory of Computation (TOC)"},
    {"id": "67027196048f5936aa240e94", "title": "Theory of Computation - Compact Course, GATE PYQs, Practice"},
    {"id": "6632663551a990423c2836a6", "title": "Toppers' Hand Written Notes for GATE CSE"},
]

def load_config():
    cfg = configparser.ConfigParser()
    if os.path.exists(CONFIG_PATH):
        cfg.read(CONFIG_PATH, encoding="utf-8")
    
    target_dir = cfg.get("general", "target_base_dir", fallback=DEFAULT_TARGET_BASE)
    workers = cfg.getint("general", "download_workers", fallback=DEFAULT_WORKERS)
    delay = cfg.getfloat("general", "request_delay_seconds", fallback=0.2)
    cookies = cfg.get("auth", "cookies", fallback="")
    ua = cfg.get("auth", "user_agent", fallback="Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0")
    
    headers = {
        "User-Agent": ua,
        "Cookie": cookies,
        "Referer": "https://www.goclasses.in/"
    }
    return {
        "target_base_dir": target_dir,
        "download_workers": workers,
        "request_delay_seconds": delay,
        "headers": headers
    }

def sanitize(name):
    if not name:
        return "Untitled"
    clean = re.sub(r'[/\\?%*:|"<>]+', '-', name)
    clean = re.sub(r'\s+', ' ', clean)
    return clean.strip()

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def resolve_cdn_url(download_url, headers):
    req = urllib.request.Request(download_url, headers=headers)
    opener = urllib.request.build_opener(NoRedirect)
    try:
        resp = opener.open(req)
        return resp.geturl()
    except urllib.error.HTTPError as e:
        if e.code in (301, 302, 303, 307):
            return e.headers.get("Location")
        return None
    except Exception:
        return None

def download_file(url, target_path, user_agent, headers=None):
    os.makedirs(os.path.dirname(target_path), exist_ok=True)
    if os.path.exists(target_path) and os.path.getsize(target_path) > 1024:
        return "skipped"

    req_headers = headers if headers is not None else {"User-Agent": user_agent}
    req = urllib.request.Request(url, headers=req_headers)
    try:
        with urllib.request.urlopen(req, timeout=45) as resp, open(target_path, 'wb') as out:
            data = resp.read()
            out.write(data)
        return "downloaded"
    except Exception as e:
        if os.path.exists(target_path):
            try:
                os.remove(target_path)
            except OSError:
                pass
        return f"error: {e}"

def normalize_pdf_url(href):
    """Normalize relative/unencoded PDF URLs from article HTML."""
    full = urllib.parse.urljoin("https://www.goclasses.in", href.strip())
    parsed = urllib.parse.urlsplit(full)
    encoded_path = urllib.parse.quote(parsed.path, safe="/%")
    return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, encoded_path, parsed.query, parsed.fragment))

def get_article_pdfs(course_id, article_id, current_module, headers):
    """Fetch an article item and extract any embedded direct PDF links."""
    article_url = f"https://www.goclasses.in/s/courses/{course_id}/articles/{article_id}/get"
    req = urllib.request.Request(article_url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            html = resp.read().decode('utf-8', errors='ignore')
    except Exception:
        return []

    soup = BeautifulSoup(html, "html.parser")
    results = []
    seen_urls = set()
    subheading = None
    pdf_idx = 0

    for el in soup.find_all(["h1", "h2", "h3", "h4", "a"]):
        if el.name in ("h1", "h2", "h3", "h4"):
            text = sanitize(el.get_text(" ", strip=True))
            if text:
                subheading = text
                pdf_idx = 0
            continue

        href = el.get("href", "")
        if not href:
            continue
        path_only = urllib.parse.urlsplit(href).path.lower()
        if not path_only.endswith(".pdf"):
            continue

        pdf_url = normalize_pdf_url(href)
        if pdf_url in seen_urls:
            continue
        seen_urls.add(pdf_url)

        pdf_idx += 1
        raw_text = el.get_text(" ", strip=True)
        raw_text = re.sub(r'^[^\w]+|[^\w]+$', '', raw_text)
        raw_title = sanitize(raw_text) if raw_text else f"Notes {pdf_idx}"
        numbered_title = f"{pdf_idx:02d}. {raw_title}"
        module_path = os.path.join(current_module, subheading) if subheading else current_module

        results.append({
            "course_id": course_id,
            "pdf_id": f"{article_id}_{pdf_idx}",
            "module": module_path,
            "title": numbered_title,
            "raw_title": raw_title,
            "download_url": pdf_url,
            "is_direct_pdf": True
        })

    return results

def get_course_items(course_id, headers):
    course_url = f"https://www.goclasses.in/s/courses/{course_id}/take"
    req = urllib.request.Request(course_url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            html = resp.read().decode('utf-8', errors='ignore')
    except Exception as e:
        print(f"    [!] Error opening syllabus ({course_url}): {e}")
        return []

    soup = BeautifulSoup(html, "html.parser")
    items = soup.find_all(class_=lambda c: c and "courseItem" in c)

    module_idx = 0
    current_module = "01. General"
    mod_pdf_idx = 0
    notes = []
    seen = set()

    for it in items:
        dtype = it.get("data-type")
        dtitle = it.get("data-title")
        did = it.get("data-id")

        if dtype == "label" and dtitle:
            module_idx += 1
            clean_title = sanitize(dtitle)
            current_module = f"{module_idx:02d}. {clean_title}"
            mod_pdf_idx = 0
        elif dtype == "pdf" and did:
            if did not in seen:
                seen.add(did)
                mod_pdf_idx += 1
                raw_title = sanitize(dtitle) if dtitle else f"Annotated Notes {mod_pdf_idx}"
                # Format PDF title with serial number prefix
                numbered_title = f"{mod_pdf_idx:02d}. {raw_title}"
                download_url = f"https://www.goclasses.in/s/courses/{course_id}/pdfs/{did}/download"
                notes.append({
                    "course_id": course_id,
                    "pdf_id": did,
                    "module": current_module,
                    "title": numbered_title,
                    "raw_title": raw_title,
                    "download_url": download_url,
                    "is_direct_pdf": False
                })
        elif dtype == "article" and did:
            notes.extend(get_article_pdfs(course_id, did, current_module, headers))

    return notes

def wait_for_disk_space(path, min_free_mb=500):
    """Pause downloading if free disk space drops below min_free_mb."""
    os.makedirs(path, exist_ok=True)
    min_bytes = min_free_mb * 1024 * 1024
    warned = False
    while shutil.disk_usage(path).free < min_bytes:
        if not warned:
            print(f"[!] Low disk space (<{min_free_mb} MB free). Waiting for uploader to free space...")
            warned = True
        time.sleep(5)

def process_single_note(note, subject_dir, headers):
    mod_dir = os.path.join(subject_dir, note["module"])
    file_path = os.path.join(mod_dir, f"{note['title']}.pdf")

    # Fast skip check before resolving CDN redirect
    if os.path.exists(file_path) and os.path.getsize(file_path) > 1024:
        return ("skipped", note, file_path, None)

    wait_for_disk_space(subject_dir)

    if note.get("is_direct_pdf"):
        res = download_file(note["download_url"], file_path, headers.get("User-Agent"), headers=headers)
    else:
        cdn_url = resolve_cdn_url(note["download_url"], headers)
        if not cdn_url:
            return ("failed", note, file_path, "Could not resolve CDN URL (Asset may be unavailable/404)")
        res = download_file(cdn_url, file_path, headers.get("User-Agent"))
    if res in ("downloaded", "skipped"):
        return (res, note, file_path, None)
    else:
        return ("failed", note, file_path, res)

def download_course(course, config):
    subject_title = sanitize(course["title"])
    course_id = course["id"]
    subject_dir = os.path.join(config["target_base_dir"], subject_title)
    headers = config["headers"]
    workers = config["download_workers"]

    print(f"\n========================================================")
    print(f"[*] Subject: {subject_title} (ID: {course_id})")
    print(f"[*] Folder:  {subject_dir}")
    print(f"========================================================")

    notes = get_course_items(course_id, headers)
    if not notes:
        print(f"[-] No PDF notes found for this subject.")
        return {"downloaded": 0, "skipped": 0, "failed": 0, "failed_items": []}

    print(f"[+] Found {len(notes)} PDF notes across modules. Processing with {workers} workers...\n")

    downloaded = 0
    skipped = 0
    failed = 0
    failed_items = []

    with ThreadPoolExecutor(max_workers=workers) as executor:
        future_map = {
            executor.submit(process_single_note, note, subject_dir, headers): note
            for note in notes
        }
        for idx, fut in enumerate(as_completed(future_map), 1):
            status, note, fpath, err = fut.result()
            base_name = os.path.basename(fpath)
            prefix = f"[{idx}/{len(notes)}]"

            if status == "downloaded":
                downloaded += 1
                print(f"{prefix} [DOWNLOADED] {note['module']} -> {base_name}")
            elif status == "skipped":
                skipped += 1
                print(f"{prefix} [SKIP-EXISTS] {note['module']} -> {base_name}")
            else:
                failed += 1
                failed_items.append((note, err))
                print(f"{prefix} [FAILED] {note['module']} -> {base_name} ({err})")

            time.sleep(config["request_delay_seconds"])

    print(f"\n[+] Finished Subject: {subject_title}")
    print(f"    Downloaded: {downloaded} | Skipped: {skipped} | Failed: {failed}")
    return {
        "downloaded": downloaded,
        "skipped": skipped,
        "failed": failed,
        "failed_items": failed_items
    }

def main():
    parser = argparse.ArgumentParser(description="Download all GO Classes course notes across subjects.")
    parser.add_argument("--subject", type=str, default=None, help="Filter to download a specific subject by name or course ID")
    parser.add_argument("--list", action="store_true", help="List all available courses and exit")
    args = parser.parse_args()

    config = load_config()

    if args.list:
        print("Available Courses in GATE CSE Package:")
        for idx, c in enumerate(ALL_COURSES, 1):
            print(f"  {idx:2d}. [{c['id']}] {c['title']}")
        sys.exit(0)

    selected_courses = ALL_COURSES
    if args.subject:
        query = args.subject.lower()
        selected_courses = [
            c for c in ALL_COURSES
            if query in c["title"].lower() or query == c["id"]
        ]
        if not selected_courses:
            print(f"[!] No course matched query '{args.subject}'. Use --list to view all available courses.")
            sys.exit(1)

    print("=================================================================")
    print("      GO Classes Comprehensive Multi-Subject Notes Downloader     ")
    print(f"      Total Courses Selected: {len(selected_courses)}")
    print(f"      Target Directory:       {config['target_base_dir']}")
    print(f"      Concurrent Workers:     {config['download_workers']}")
    print("=================================================================\n")

    os.makedirs(config["target_base_dir"], exist_ok=True)

    total_downloaded = 0
    total_skipped = 0
    total_failed = 0
    overall_failures = []

    for course_idx, course in enumerate(selected_courses, 1):
        print(f"\n>>> Progress: Course {course_idx} of {len(selected_courses)}")
        res = download_course(course, config)
        total_downloaded += res["downloaded"]
        total_skipped += res["skipped"]
        total_failed += res["failed"]
        if res["failed_items"]:
            overall_failures.extend(res["failed_items"])

    print("\n=================================================================")
    print("                         BATCH COMPLETE                          ")
    print(f"  Successfully Downloaded: {total_downloaded}")
    print(f"  Skipped (Already Exist): {total_skipped}")
    print(f"  Failed / Unavailable:    {total_failed}")
    print(f"  Saved Location:          {config['target_base_dir']}")
    print("=================================================================")

    if overall_failures:
        print("\nNote: The following items could not be downloaded (e.g. removed/dead links on server):")
        for item, reason in overall_failures[:15]:
            print(f"  - {item['title']} (ID: {item['pdf_id']}) -> {reason}")
        if len(overall_failures) > 15:
            print(f"  ... and {len(overall_failures) - 15} more.")

if __name__ == "__main__":
    main()
