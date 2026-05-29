const fileInput = document.querySelector("#fileInput");
const dropZone = document.querySelector("#dropZone");
const fileList = document.querySelector("#fileList");
const fileTemplate = document.querySelector("#fileItemTemplate");
const emptyState = document.querySelector("#emptyState");
const convertBtn = document.querySelector("#convertBtn");
const clearBtn = document.querySelector("#clearBtn");
const combineToggle = document.querySelector("#combineToggle");
const statusBar = document.querySelector("#statusBar");

const state = {
  files: [],
};

dropZone.addEventListener("click", () => fileInput.click());
dropZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener("change", () => addFiles(fileInput.files));
clearBtn.addEventListener("click", clearFiles);
convertBtn.addEventListener("click", convertFiles);

["dragenter", "dragover"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
  });
});

dropZone.addEventListener("drop", (event) => {
  addFiles(event.dataTransfer.files);
});

function addFiles(fileListLike) {
  const incoming = Array.from(fileListLike || []);
  const existingKeys = new Set(state.files.map((file) => fileKey(file)));
  const uniqueFiles = incoming.filter((file) => {
    const key = fileKey(file);
    if (existingKeys.has(key)) return false;
    existingKeys.add(key);
    return true;
  });

  state.files.push(...uniqueFiles);
  fileInput.value = "";
  renderFiles();
}

function clearFiles() {
  state.files = [];
  renderFiles();
}

function removeFile(index) {
  state.files.splice(index, 1);
  renderFiles();
}

function renderFiles() {
  fileList.textContent = "";

  state.files.forEach((file, index) => {
    const item = fileTemplate.content.firstElementChild.cloneNode(true);
    item.querySelector(".file-icon").textContent = extensionFor(file);
    item.querySelector("strong").textContent = file.name;
    item.querySelector("span").textContent = `${readableSize(file.size)} | ${file.type || "Unknown type"}`;
    item.querySelector("button").addEventListener("click", () => removeFile(index));
    fileList.append(item);
  });

  const hasFiles = state.files.length > 0;
  emptyState.hidden = hasFiles;
  convertBtn.disabled = !hasFiles;
  clearBtn.disabled = !hasFiles;
  statusBar.textContent = hasFiles
    ? `${state.files.length} file${state.files.length === 1 ? "" : "s"} ready.`
    : "No files selected.";
}

async function convertFiles() {
  convertBtn.disabled = true;
  clearBtn.disabled = true;
  statusBar.textContent = "Converting files...";

  try {
    if (combineToggle.checked) {
      const pdf = new SimplePdf();
      for (const file of state.files) {
        await addFileToPdf(pdf, file);
      }
      downloadBlob(pdf.toBlob(), "converted-files.pdf");
      statusBar.textContent = `Created merged PDF with ${state.files.length} file${state.files.length === 1 ? "" : "s"}.`;
    } else {
      for (const file of state.files) {
        const pdf = new SimplePdf();
        await addFileToPdf(pdf, file);
        downloadBlob(pdf.toBlob(), `${safeBaseName(file.name)}.pdf`);
      }
      statusBar.textContent = `Created ${state.files.length} PDF download${state.files.length === 1 ? "" : "s"}.`;
    }
  } catch (error) {
    statusBar.textContent = `Conversion failed: ${error.message}`;
  } finally {
    convertBtn.disabled = state.files.length === 0;
    clearBtn.disabled = state.files.length === 0;
  }
}

async function addFileToPdf(pdf, file) {
  if (file.type.startsWith("image/")) {
    const image = await fileToJpeg(file);
    pdf.addImagePage(image.dataUrl, image.width, image.height, file.name);
    return;
  }

  if (isReadableText(file)) {
    const text = await file.text();
    pdf.addTextDocument(file.name, text);
    return;
  }

  pdf.addSummaryPage(file, "This file type cannot be rendered directly by the browser, so the PDF records the file details for archive and handoff.");
}

function isReadableText(file) {
  const readableTypes = [
    "text/",
    "application/json",
    "application/xml",
    "application/javascript",
    "application/x-javascript",
    "image/svg+xml",
  ];

  const readableExtensions = [".csv", ".md", ".log", ".xml", ".json", ".html", ".css", ".js", ".svg"];
  const name = file.name.toLowerCase();
  return readableTypes.some((type) => file.type.startsWith(type)) || readableExtensions.some((ext) => name.endsWith(ext));
}

function fileToJpeg(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);

    image.onload = () => {
      const canvas = document.createElement("canvas");
      const maxSide = 1800;
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve({
        dataUrl: canvas.toDataURL("image/jpeg", 0.88),
        width: canvas.width,
        height: canvas.height,
      });
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not read image ${file.name}`));
    };

    image.src = url;
  });
}

class SimplePdf {
  constructor() {
    this.pages = [];
    this.images = [];
  }

  addTextDocument(title, text) {
    const cleanText = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lines = [];
    cleanText.split("\n").forEach((line) => {
      const wrapped = wrapText(line || " ", 88);
      lines.push(...wrapped);
    });

    const chunks = chunk(lines, 38);
    if (chunks.length === 0) chunks.push(["No readable text was found in this file."]);

    chunks.forEach((pageLines, index) => {
      this.pages.push({
        type: "text",
        title: index === 0 ? title : `${title} (continued)`,
        lines: pageLines,
      });
    });
  }

  addSummaryPage(file, note) {
    this.pages.push({
      type: "text",
      title: file.name,
      lines: [
        note,
        "",
        `Name: ${file.name}`,
        `Type: ${file.type || "Unknown"}`,
        `Size: ${readableSize(file.size)}`,
        `Last modified: ${file.lastModified ? new Date(file.lastModified).toLocaleString() : "Unknown"}`,
      ],
    });
  }

  addImagePage(dataUrl, width, height, title) {
    const imageIndex = this.images.push({
      bytes: dataUrlToJpegBytes(dataUrl),
      width,
      height,
    }) - 1;
    this.pages.push({
      type: "image",
      title,
      imageIndex,
      imageWidth: width,
      imageHeight: height,
    });
  }

  toBlob() {
    const width = 612;
    const height = 792;
    const objects = [];
    const catalogId = addObject(objects, "");
    const pagesId = addObject(objects, "");
    const fontId = addObject(objects, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    const imageIds = this.images.map((image) =>
      addObject(objects, {
        binary: image.bytes,
        header: `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>`,
      }),
    );
    const pageIds = [];

    this.pages.forEach((page) => {
      const content = page.type === "image"
        ? imageContent(page, width, height)
        : textContent(page, width, height);
      const contentBytes = utf8Bytes(content);
      const contentId = addObject(objects, {
        binary: contentBytes,
        header: `<< /Length ${contentBytes.length} >>`,
      });
      const resources = page.type === "image"
        ? `<< /Font << /F1 ${fontId} 0 R >> /XObject << /Im${page.imageIndex} ${imageIds[page.imageIndex]} 0 R >> >>`
        : `<< /Font << /F1 ${fontId} 0 R >> >>`;
      const pageId = addObject(
        objects,
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${width} ${height}] /Resources ${resources} /Contents ${contentId} 0 R >>`,
      );
      pageIds.push(pageId);
    });

    if (pageIds.length === 0) {
      this.addTextDocument("Empty conversion", "No files were selected.");
      return this.toBlob();
    }

    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

    const bytes = buildPdf(objects);
    return new Blob([bytes], { type: "application/pdf" });
  }
}

function textContent(page, width, height) {
  const commands = [
    "BT",
    "/F1 18 Tf",
    "52 736 Td",
    `(${pdfEscape(page.title)}) Tj`,
    "/F1 10 Tf",
    "0 -30 Td",
  ];

  page.lines.forEach((line) => {
    commands.push(`(${pdfEscape(line)}) Tj`);
    commands.push("0 -16 Td");
  });

  commands.push("ET");
  commands.push("0.10 0.42 0.36 RG");
  commands.push(`36 36 ${width - 72} ${height - 72} re S`);
  return commands.join("\n");
}

function imageContent(page, width, height) {
  const maxWidth = width - 96;
  const maxHeight = height - 150;
  const scale = Math.min(maxWidth / page.imageWidth, maxHeight / page.imageHeight);
  const drawWidth = page.imageWidth * scale;
  const drawHeight = page.imageHeight * scale;
  const x = (width - drawWidth) / 2;
  const y = 86 + (maxHeight - drawHeight) / 2;

  return [
    "BT",
    "/F1 18 Tf",
    "52 736 Td",
    `(${pdfEscape(page.title)}) Tj`,
    "ET",
    "q",
    `${drawWidth.toFixed(2)} 0 0 ${drawHeight.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm`,
    `/Im${page.imageIndex} Do`,
    "Q",
    "0.10 0.42 0.36 RG",
    `36 36 ${width - 72} ${height - 72} re S`,
  ].join("\n");
}

function addObject(objects, value) {
  objects.push(value);
  return objects.length;
}

function buildPdf(objects) {
  const chunks = [utf8Bytes("%PDF-1.4\n")];
  const offsets = [0];
  let length = chunks[0].length;

  objects.forEach((object, index) => {
    offsets.push(length);
    const prefix = utf8Bytes(`${index + 1} 0 obj\n`);
    const suffix = utf8Bytes("\nendobj\n");
    chunks.push(prefix);
    length += prefix.length;

    if (typeof object === "string") {
      const bytes = utf8Bytes(object);
      chunks.push(bytes);
      length += bytes.length;
    } else {
      const header = utf8Bytes(`${object.header}\nstream\n`);
      const footer = utf8Bytes("\nendstream");
      chunks.push(header, object.binary, footer);
      length += header.length + object.binary.length + footer.length;
    }

    chunks.push(suffix);
    length += suffix.length;
  });

  const xrefOffset = length;
  const xrefLines = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(xrefOffset),
    "%%EOF",
  ];
  chunks.push(utf8Bytes(xrefLines.join("\n")));

  return new Blob(chunks, { type: "application/pdf" });
}

function utf8Bytes(text) {
  return new TextEncoder().encode(text);
}

function dataUrlToJpegBytes(dataUrl) {
  const base64 = dataUrl.split(",")[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function pdfEscape(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").slice(0, 180);
}

function wrapText(text, maxLength) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";

  words.forEach((word) => {
    if (!word) return;
    if ((line + " " + word).trim().length > maxLength) {
      if (line) lines.push(line);
      line = word;
    } else {
      line = `${line} ${word}`.trim();
    }
  });

  if (line) lines.push(line);
  return lines.length ? lines : [" "];
}

function chunk(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function downloadBlob(blob, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function readableSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 ? 1 : 2)} ${units[unitIndex]}`;
}

function extensionFor(file) {
  const extension = file.name.includes(".") ? file.name.split(".").pop() : "file";
  return extension.slice(0, 4).toUpperCase();
}

function safeBaseName(name) {
  return name.replace(/\.[^/.]+$/, "").replace(/[<>:"/\\|?*]+/g, "-") || "converted-file";
}

function fileKey(file) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

renderFiles();
