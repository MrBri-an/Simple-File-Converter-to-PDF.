# PDF Forge

A dependency-free browser app for converting uploaded files into PDFs.

## Use

Open `index.html` in a browser, then drag files onto the upload area or use the file picker.

## What Converts Directly

- Images are rendered into PDF pages.
- Text-like files such as `.txt`, `.md`, `.csv`, `.json`, `.html`, `.css`, `.js`, `.xml`, and `.svg` are rendered as readable PDF text.
- Other file types are accepted and converted into archive-style PDF pages with file details. Full native rendering for formats such as DOCX, XLSX, or PPTX requires a server-side conversion engine such as LibreOffice.

## Features

- Multiple file uploads
- Drag and drop
- Batch merge into one PDF
- Optional one-PDF-per-file downloads
- No remote upload; conversion happens in the browser
