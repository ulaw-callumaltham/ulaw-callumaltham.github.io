# Investigator Workstation (Operation: Loadout)

A static, read-only "forensic workstation" desktop in the browser. Students open the
Digital_Evidence folder, read the extractions, view the recovered Word document and the
server log spreadsheet, check file Properties, and keep case notes. No server, no
accounts, no tracking. Notes are stored in the student's own browser only.

## Run it

- **Locally:** double-click `index.html`. It works straight from the folder (no web server needed).
- **GitHub Pages:** put this whole folder in a repository, then Settings > Pages > deploy from the
  `main` branch (root). Share the resulting link with students. Any static host works the same way.

Best on a laptop or desktop screen. On a phone, windows open full screen.

## What students can do

- Browse folders; double-click a file to open it; right-click for **Open** or **Properties**.
- Text files: search within the file, select text and "Add selection to notes".
- Spreadsheet: filter rows, click rows to highlight, add highlighted rows to notes.
- Word document: read it, search it, and open **Properties > Details** for the embedded metadata
  (author, last saved by, created and saved dates).
- Images: fit or actual size.
- **Case Notes:** saved automatically in the browser; "Download notes" saves a .txt file.

## Analysis tools (desktop icons)

| Tool | What students do with it |
|---|---|
| Timeline Explorer | Every dated event from messages, calls, notes, the server log and the document metadata, merged into one timeline. Filter by source, device, day or keyword. |
| Keyword Search | Search all files at once, several keywords at a time, like a forensic suite's keyword search. |
| Log Analyser | Account summary, failed and out-of-hours logins, and an events-by-hour chart for the access log. |
| Comms Analyser | Who contacted whom: link diagram plus message, call and missed-call counts per contact. |
| Hex Viewer | Raw bytes of any file, find text or hex, and a file-signature check against the extension. |
| Hash Calculator | MD5, SHA-1 and SHA-256 of any file, and a paste-and-compare to verify integrity. |

Right-click any file in the explorer for "Open in Hex Viewer" and "Calculate hash". Every tool can send
selected rows or events to Case Notes. The tools read whatever is in `js/evidence.js`, so regenerating
the evidence updates all of them. Parsers expect the same layouts as the current files (message lines
`[dd/mm/yyyy hh:mm] Name: text`, the fixed-width call log, the sheet columns Date, Time, Account,
Action, Status, Duration).

## Changing the evidence (one command)

1. Edit or add files in your `Digital_Evidence` folder (supports .txt, .jpg/.png, .xlsx, .docx).
2. Run, from this folder:

       python3 tools/build_evidence.py /path/to/Digital_Evidence

   It needs Python 3.9+ and `openpyxl` (`pip install openpyxl`).
3. This rewrites `js/evidence.js` and `assets/evidence/`. Reload the page, or re-publish.

Word documents show their real metadata, converted to UK time. Other file types show only
type, size and location, so no clues are invented. Check the .docx Properties in Word before
you rebuild, because students will see exactly what is in the file.

## Files

    index.html          page
    css/style.css       look and feel
    js/app.js           desktop, explorer, viewers, notes
    js/tools.js         the analysis tools
    js/evidence.js      GENERATED evidence data
    assets/evidence/    GENERATED copies of the images
    tools/build_evidence.py   the generator
