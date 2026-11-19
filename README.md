# GO Classes Notes Downloader

Python batch downloader to download course PDF notes from GO Classes (`goclasses.in`) directly into `/mnt/storage/go classes annotated notes/` arranged neatly by Subject and Module.

## Directory Structure
```text
/mnt/storage/go classes annotated notes/
└── Computer Organization and Architecture/
    ├── Module 1 - Basic Components of Computer & Main Memory/
    │   ├── Annotated Notes - Lecture 1 - Overview of COA.pdf
    │   └── Annotated Notes - Lecture 2A - Main Memory - Addressability.pdf
    ├── Module 2 - The CPU/
    └── ...
```

## Running the Code

```bash
cd /home/skc/dev/goclasses-notes-downloader && ./download_all_notes.py
```

## Update & Run

```bash
cd /home/skc/dev/goclasses-notes-downloader && git pull && ./download_all_notes.py
```
