#!/usr/bin/env python3
"""Regenerate js/evidence.js and assets/evidence/* from a Digital_Evidence folder.

Usage:  python3 tools/build_evidence.py /path/to/Digital_Evidence

Supported: .txt .jpg/.jpeg/.png .xlsx .docx. Any other file still appears in the
explorer but opens as 'no preview available'.
"""
import sys, os, re, json, shutil, zipfile, hashlib, base64
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT_JS = os.path.join(ROOT, "js", "evidence.js")
OUT_ASSETS = os.path.join(ROOT, "assets", "evidence")
UK = ZoneInfo("Europe/London")
HEX_LIMIT = 8192  # bytes embedded per file for the hex viewer
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
CP = "{http://schemas.openxmlformats.org/package/2006/metadata/core-properties}"
DC = "{http://purl.org/dc/elements/1.1/}"
DCT = "{http://purl.org/dc/terms/}"


def uk_time(iso):
    if not iso:
        return None
    dt = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(UK).strftime("%d/%m/%Y %H:%M")


def read_docx(path):
    with zipfile.ZipFile(path) as z:
        body = ET.fromstring(z.read("word/document.xml"))
        paras = []
        for p in body.iter(W + "p"):
            text = "".join(t.text or "" for t in p.iter(W + "t"))
            runs = [r for r in p.iter(W + "r")]
            bold = bool(runs) and all(
                r.find(W + "rPr") is not None and r.find(W + "rPr").find(W + "b") is not None
                for r in runs if "".join(t.text or "" for t in r.iter(W + "t")).strip()
            )
            if text.strip():
                paras.append({"text": text, "bold": bold})
        props = {}
        if "docProps/core.xml" in z.namelist():
            core = ET.fromstring(z.read("docProps/core.xml"))
            def g(tag):
                e = core.find(tag)
                return e.text if e is not None and e.text else None
            props = {
                "Title": g(DC + "title"),
                "Author": g(DC + "creator"),
                "Comments": g(DC + "description"),
                "Last modified by": g(CP + "lastModifiedBy"),
                "Revision number": g(CP + "revision"),
                "Created": uk_time(g(DCT + "created")),
                "Modified": uk_time(g(DCT + "modified")),
            }
            props = {k: v for k, v in props.items() if v}
    return {"paragraphs": paras, "properties": props}


def read_xlsx(path):
    import openpyxl
    wb = openpyxl.load_workbook(path, data_only=True)
    sheets = []
    for ws in wb.worksheets:
        rows = [["" if c is None else str(c) for c in r] for r in ws.iter_rows(values_only=True)]
        sheets.append({"name": ws.title, "rows": rows})
    return {"sheets": sheets}


def node(abs_path, rel):
    name = os.path.basename(abs_path)
    if os.path.isdir(abs_path):
        kids = [node(os.path.join(abs_path, n), rel + "/" + n)
                for n in sorted(os.listdir(abs_path), key=lambda s: (not os.path.isdir(os.path.join(abs_path, s)), s.lower()))
                if not n.startswith(".")]
        return {"name": name, "path": rel, "kind": "folder", "children": kids}
    ext = os.path.splitext(name)[1].lower()
    size = os.path.getsize(abs_path)
    n = {"name": name, "path": rel, "size": size, "ext": ext}
    with open(abs_path, "rb") as fh:
        raw = fh.read()
    n["hashes"] = {"MD5": hashlib.md5(raw).hexdigest(),
                   "SHA-1": hashlib.sha1(raw).hexdigest(),
                   "SHA-256": hashlib.sha256(raw).hexdigest()}
    n["bytes"] = base64.b64encode(raw[:HEX_LIMIT]).decode("ascii")  # for the hex viewer
    if ext == ".txt":
        n["kind"] = "text"
        with open(abs_path, encoding="utf-8") as f:
            n["content"] = f.read()
    elif ext in (".jpg", ".jpeg", ".png"):
        n["kind"] = "image"
        dest = os.path.join(OUT_ASSETS, rel.strip("/"))
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy2(abs_path, dest)
        n["src"] = "assets/evidence/" + rel.strip("/")
    elif ext == ".xlsx":
        n["kind"] = "sheet"
        n.update(read_xlsx(abs_path))
    elif ext == ".docx":
        n["kind"] = "doc"
        n.update(read_docx(abs_path))
    else:
        n["kind"] = "other"
    return n


def main():
    if len(sys.argv) != 2 or not os.path.isdir(sys.argv[1]):
        sys.exit(__doc__)
    src = os.path.abspath(sys.argv[1])
    shutil.rmtree(OUT_ASSETS, ignore_errors=True)
    os.makedirs(OUT_ASSETS)
    tree = node(src, "")
    tree["name"] = "Digital_Evidence"
    tree["path"] = "Digital_Evidence"

    def fix(n, base):
        n["path"] = base + ("/" + n["name"] if base else n["name"]) if base else n["name"]
        for c in n.get("children", []):
            fix(c, n["path"])
    fix(tree, "")
    os.makedirs(os.path.dirname(OUT_JS), exist_ok=True)
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write("// Generated by tools/build_evidence.py - do not edit by hand.\n")
        f.write("window.EVIDENCE = " + json.dumps(tree, ensure_ascii=False, indent=1) + ";\n")
    count = sum(1 for _ in re.finditer(r'"kind": "(?!folder)', open(OUT_JS, encoding="utf-8").read()))
    print(f"Wrote {OUT_JS} ({count} files)")


if __name__ == "__main__":
    main()
