#!/usr/bin/env python3
"""
GO Classes Fast Module-Wise PDF Notes Downloader
Downloads all course notes directly into '/mnt/storage/go classes annotated notes/'
arranged neatly into module folders with descriptive filenames.
"""

import os
import re
import sys
import time
import urllib.request
import urllib.error
from bs4 import BeautifulSoup

# Target directory
TARGET_BASE_DIR = "/mnt/storage/go classes annotated notes"
SUBJECT_NAME = "Computer Organization and Architecture"
TARGET_DIR = os.path.join(TARGET_BASE_DIR, SUBJECT_NAME)
COURSE_PAGE_URL = "https://www.goclasses.in/s/courses/65562af7e4b0a2a329e8d5e0/take"

# Active session cookies provided
COOKIES = (
    "id=274215dd-2b75-4265-a4b7-95d801351360; "
    "c_ujwt=eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJwIjoiZTU5ZjJlY2NlNGZmOWM0ZjI4ODczMjM2YTllNDQyMGNSNENxTTloenRKVHMxbVBIMEREOGpYUUkvQnJ3TDZibnlZbUVYTWJXb3owPSIsImUiOiI1YTE5OThlOTFiMGJiNmUyMzI1MjdiOWRjMDNmM2NiOGRoTWJKOW9aMmFpdTRNL1B0MGhjYlRWclJLSUlTSFB3bmVDMkpUYk45L3BoOXRsWmd2SVR1dXZabFd2QmFtTFQiLCJleHAiOjE3OTc2NTAwNjh9.oAbr5lEKmRyEsG16Ldvqj18n2Tog4Buqhl3ZEgh-p74; "
    "SESSIONID=4EDB40AC670B687F533AE34FD64D40DD; "
    "org.springframework.web.servlet.i18n.CookieLocaleResolver.LOCALE=en"
)

HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0",
    "Cookie": COOKIES,
    "Referer": "https://www.goclasses.in/"
}

def sanitize(name):
    if not name:
        return "Untitled"
    clean = re.sub(r'[/\\?%*:|"<>]+', '-', name)
    clean = re.sub(r'\s+', ' ', clean)
    return clean.strip()

def get_course_items():
    print(f"[*] Fetching course syllabus from {COURSE_PAGE_URL}...")
    req = urllib.request.Request(COURSE_PAGE_URL, headers=HEADERS)
    with urllib.request.urlopen(req) as resp:
        html = resp.read().decode('utf-8', errors='ignore')

    soup = BeautifulSoup(html, "html.parser")
    items = soup.find_all(class_=lambda c: c and "courseItem" in c)
    
    course_id = "65562af7e4b0a2a329e8d5e0"
    current_module = "General"
    notes = []
    seen = set()

    for it in items:
        dtype = it.get("data-type")
        dtitle = it.get("data-title")
        did = it.get("data-id")

        if dtype == "label" and dtitle:
            current_module = sanitize(dtitle)
        elif dtype == "pdf" and did:
            if did not in seen:
                seen.add(did)
                title = sanitize(dtitle) if dtitle else f"Annotated Notes {len(notes)+1}"
                download_url = f"https://www.goclasses.in/s/courses/{course_id}/pdfs/{did}/download"
                notes.append({
                    "module": current_module,
                    "title": title,
                    "download_url": download_url,
                    "pdf_id": did
                })

    return notes

def resolve_cdn_url(download_url):
    req = urllib.request.Request(download_url, headers=HEADERS)
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None

    opener = urllib.request.build_opener(NoRedirect)
    try:
        resp = opener.open(req)
        return resp.geturl()
    except urllib.error.HTTPError as e:
        if e.code in (301, 302, 303, 307):
            return e.headers.get("Location")
        raise

def download_file(url, target_path):
    os.makedirs(os.path.dirname(target_path), exist_ok=True)
    if os.path.exists(target_path) and os.path.getsize(target_path) > 1024:
        print(f"    [SKIP] Already exists: {os.path.basename(target_path)}")
        return True

    req = urllib.request.Request(url, headers={"User-Agent": HEADERS["User-Agent"]})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp, open(target_path, 'wb') as out:
            data = resp.read()
            out.write(data)
        return True
    except Exception as e:
        print(f"    [ERROR] Download failed: {e}")
        if os.path.exists(target_path):
            os.remove(target_path)
        return False

def main():
    print(f"=== GO Classes Course Notes Downloader ===")
    print(f"Destination: {TARGET_DIR}\n")

    os.makedirs(TARGET_DIR, exist_ok=True)
    notes = get_course_items()
    print(f"[+] Found {len(notes)} notes across course modules.\n")

    success = 0
    failed = 0

    for idx, note in enumerate(notes, 1):
        mod_dir = os.path.join(TARGET_DIR, note["module"])
        file_path = os.path.join(mod_dir, f"{note['title']}.pdf")

        print(f"[{idx}/{len(notes)}] {note['module']} -> {note['title']}.pdf")
        
        try:
            cdn_url = resolve_cdn_url(note["download_url"])
            if not cdn_url:
                print("    [!] Could not resolve CDN URL")
                failed += 1
                continue

            ok = download_file(cdn_url, file_path)
            if ok:
                success += 1
            else:
                failed += 1
        except Exception as e:
            print(f"    [!] Error: {e}")
            failed += 1

        time.sleep(0.3)

    print(f"\n[+] Batch complete! Successfully saved: {success}, Failed: {failed}")
    print(f"[+] Location: {TARGET_DIR}")

if __name__ == "__main__":
    main()
