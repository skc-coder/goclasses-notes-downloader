#!/usr/bin/env python3
"""
Helper script to upload downloaded GO Classes notes to Telegram
using the independent telegram-uploader script.
"""

import os
import sys
import subprocess
import configparser

CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.ini")
ENV_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
DEFAULT_UPLOADER = "/home/skc/devs/telegram-uploader/tg_uploader.py"


def load_env(path):
    if not os.path.exists(path):
        return
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def main():
    load_env(ENV_PATH)
    cfg = configparser.ConfigParser()
    if os.path.exists(CONFIG_PATH):
        cfg.read(CONFIG_PATH, encoding="utf-8")

    target_dir = cfg.get("general", "target_base_dir", fallback="/home/skc/Downloads/goclasses-notes")
    uploader_path = os.environ.get("TG_UPLOADER_PATH")
    if not uploader_path:
        candidates = [
            os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "telegram-uploader", "tg_uploader.py"),
            DEFAULT_UPLOADER,
        ]
        uploader_path = next((p for p in candidates if os.path.exists(p)), DEFAULT_UPLOADER)

    if not os.path.exists(uploader_path):
        print(f"[!] Telegram uploader not found at: {uploader_path}")
        sys.exit(1)

    extra_args = []
    if "--api-id" not in sys.argv and os.environ.get("TG_API_ID"):
        extra_args.extend(["--api-id", os.environ["TG_API_ID"]])
    if "--api-hash" not in sys.argv and os.environ.get("TG_API_HASH"):
        extra_args.extend(["--api-hash", os.environ["TG_API_HASH"]])

    venv_python = os.path.join(os.path.dirname(uploader_path), ".venv", "bin", "python")
    python_bin = venv_python if os.path.exists(venv_python) else sys.executable

    cmd = [
        python_bin,
        uploader_path,
        target_dir,
        "--group-name", "GO Classes Notes",
        "--extra-tag", "#goclasses #topper_notes",
        "--delete-after-upload",
        *extra_args,
        *sys.argv[1:]
    ]
    sys.exit(subprocess.call(cmd))


if __name__ == "__main__":
    main()
