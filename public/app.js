// PDF Tool - all processing happens in the browser.
// All libraries are served from this site's own /lib folder, so nothing is
// ever fetched from an outside server. Your files, and your visits, stay private.
// pdf.js  -> renders page thumbnails and exports pages as images
// pdf-lib -> assembles the output PDF (loaded as a global via a <script> tag)
// JSZip   -> packages multiple exported images into one .zip

import * as pdfjsLib from "./lib/pdf.min.mjs";
import JSZip from "./lib/jszip.min.mjs";

// pdf-lib's standalone build attaches itself to window.PDFLib.
const { PDFDocument, degrees } = window.PDFLib;

// pdf.js needs a worker script to render in the background.
pdfjsLib.GlobalWorkerOptions.workerSrc = "./lib/pdf.worker.min.mjs";

// ---- State -----------------------------------------------------------------
// Each "page" item describes one page to include in the output.
// For a PDF page:  { id, kind: "pdf",   bytes, srcIndex, rotation }
// For an image:    { id, kind: "image", bytes, mime,     rotation }
let pages = [];
let nextId = 1;

// ---- Element references ----------------------------------------------------
const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("fileInput");
const pickBtn = document.getElementById("pickBtn");
const addMoreBtn = document.getElementById("addMoreBtn");
const clearBtn = document.getElementById("clearBtn");
const downloadBtn = document.getElementById("downloadBtn");
const toolbar = document.getElementById("toolbar");
const pageList = document.getElementById("pageList");
const pageCount = document.getElementById("pageCount");
const hint = document.getElementById("hint");
const statusEl = document.getElementById("status");
const intro = document.getElementById("intro");
const formatSelect = document.getElementById("formatSelect");

// ---- Small helpers ---------------------------------------------------------
function showStatus(msg) {
  statusEl.textContent = msg;
  statusEl.hidden = false;
}
function hideStatus() {
  statusEl.hidden = true;
}
function readAsArrayBuffer(file) {
  return file.arrayBuffer();
}

// ---- Loading files ---------------------------------------------------------
async function handleFiles(fileList) {
  const files = Array.from(fileList);
  if (files.length === 0) return;
  showStatus("Loading files...");

  for (const file of files) {
    try {
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        await addPdf(file);
      } else if (file.type === "image/png" || file.type === "image/jpeg") {
        await addImage(file);
      } else {
        console.warn("Skipped unsupported file:", file.name);
      }
    } catch (err) {
      console.error("Failed to load", file.name, err);
      showStatus(`Could not read "${file.name}". Is it a valid file?`);
    }
  }

  render();
  hideStatus();
}

async function addPdf(file) {
  const bytes = new Uint8Array(await readAsArrayBuffer(file));
  // Load once to learn the page count. We keep the bytes for thumbnails + output.
  const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const count = doc.numPages;
  for (let i = 0; i < count; i++) {
    pages.push({
      id: nextId++,
      kind: "pdf",
      bytes,          // shared across pages from the same file
      srcIndex: i,    // 0-based page index inside that file
      rotation: 0,
    });
  }
}

async function addImage(file) {
  const bytes = new Uint8Array(await readAsArrayBuffer(file));
  pages.push({
    id: nextId++,
    kind: "image",
    bytes,
    mime: file.type,
    rotation: 0,
  });
}

// ---- Rendering the page grid ----------------------------------------------
function render() {
  const hasPages = pages.length > 0;
  toolbar.hidden = !hasPages;
  hint.hidden = !hasPages;
  intro.hidden = hasPages; // hide the explainer once the user is working
  downloadBtn.disabled = !hasPages;
  pageCount.textContent = `${pages.length} page${pages.length === 1 ? "" : "s"}`;
  updateDownloadLabel();

  pageList.innerHTML = "";
  pages.forEach((page, index) => {
    pageList.appendChild(buildCard(page, index));
  });
}

// The main button shows exactly what the user will get, based on the format
// chosen in the dropdown and how many pages there are.
function updateDownloadLabel() {
  const format = formatSelect.value;
  const n = pages.length;
  if (format === "pdf") {
    downloadBtn.textContent = "⬇ Download PDF";
  } else {
    const ext = format.toUpperCase();
    if (n <= 1) {
      downloadBtn.textContent = `⬇ Download ${ext} image`;
    } else {
      downloadBtn.textContent = `⬇ Download ${n} ${ext} images (.zip)`;
    }
  }
}

function buildCard(page, index) {
  const card = document.createElement("div");
  card.className = "page-card";
  card.draggable = true;
  card.dataset.id = String(page.id);

  const thumbWrap = document.createElement("div");
  thumbWrap.className = "thumb-wrap";
  thumbWrap.textContent = "...";
  card.appendChild(thumbWrap);

  const meta = document.createElement("div");
  meta.className = "page-meta";

  const label = document.createElement("span");
  label.textContent = `#${index + 1}`;
  meta.appendChild(label);

  const actions = document.createElement("div");
  actions.className = "page-actions";

  const rotateBtn = document.createElement("button");
  rotateBtn.className = "icon-btn";
  rotateBtn.title = "Rotate 90°";
  rotateBtn.textContent = "⟳";
  rotateBtn.addEventListener("click", () => rotatePage(page.id));
  actions.appendChild(rotateBtn);

  const deleteBtn = document.createElement("button");
  deleteBtn.className = "icon-btn danger";
  deleteBtn.title = "Delete page";
  deleteBtn.textContent = "✕";
  deleteBtn.addEventListener("click", () => deletePage(page.id));
  actions.appendChild(deleteBtn);

  meta.appendChild(actions);
  card.appendChild(meta);

  // Drag-and-drop reordering
  card.addEventListener("dragstart", (e) => {
    card.classList.add("dragging");
    e.dataTransfer.setData("text/plain", String(page.id));
    e.dataTransfer.effectAllowed = "move";
  });
  card.addEventListener("dragend", () => {
    card.classList.remove("dragging");
    document.querySelectorAll(".page-card.drop-target")
      .forEach((el) => el.classList.remove("drop-target"));
  });
  card.addEventListener("dragover", (e) => {
    e.preventDefault();
    card.classList.add("drop-target");
  });
  card.addEventListener("dragleave", () => card.classList.remove("drop-target"));
  card.addEventListener("drop", (e) => {
    e.preventDefault();
    card.classList.remove("drop-target");
    const draggedId = Number(e.dataTransfer.getData("text/plain"));
    reorder(draggedId, page.id);
  });

  // Render the thumbnail after the card is in the DOM.
  renderThumb(page, thumbWrap);
  return card;
}

async function renderThumb(page, container) {
  try {
    if (page.kind === "image") {
      const blob = new Blob([page.bytes], { type: page.mime });
      const url = URL.createObjectURL(blob);
      const img = document.createElement("img");
      img.src = url;
      img.style.transform = `rotate(${page.rotation}deg)`;
      img.onload = () => URL.revokeObjectURL(url);
      container.innerHTML = "";
      container.appendChild(img);
      return;
    }
    // PDF page thumbnail (reuse the shared renderer at a small width)
    const canvas = await renderPdfPageToCanvas(page, 150);
    container.innerHTML = "";
    container.appendChild(canvas);
  } catch (err) {
    console.error("Thumbnail failed", err);
    container.textContent = "preview unavailable";
  }
}

// ---- Page operations -------------------------------------------------------
function rotatePage(id) {
  const page = pages.find((p) => p.id === id);
  if (!page) return;
  page.rotation = (page.rotation + 90) % 360;
  render();
}

function deletePage(id) {
  pages = pages.filter((p) => p.id !== id);
  render();
}

function reorder(draggedId, targetId) {
  if (draggedId === targetId) return;
  const from = pages.findIndex((p) => p.id === draggedId);
  const to = pages.findIndex((p) => p.id === targetId);
  if (from === -1 || to === -1) return;
  const [moved] = pages.splice(from, 1);
  pages.splice(to, 0, moved);
  render();
}

// ---- Rendering a PDF page to a canvas (shared by thumbnails and export) ----
// scale = the target output width in px divided by the page's natural width.
async function renderPdfPageToCanvas(page, targetWidth) {
  const doc = await pdfjsLib.getDocument({ data: page.bytes.slice() }).promise;
  const pdfPage = await doc.getPage(page.srcIndex + 1);
  const baseViewport = pdfPage.getViewport({ scale: 1 });
  const scale = targetWidth / baseViewport.width;
  const viewport = pdfPage.getViewport({ scale, rotation: page.rotation });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext("2d");
  await pdfPage.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

// Draw an uploaded image onto a canvas, applying any rotation.
async function renderImageToCanvas(page) {
  const blob = new Blob([page.bytes], { type: page.mime });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const rot = ((page.rotation % 360) + 360) % 360;
    const swap = rot === 90 || rot === 270;
    const canvas = document.createElement("canvas");
    canvas.width = swap ? img.height : img.width;
    canvas.height = swap ? img.width : img.height;
    const ctx = canvas.getContext("2d");
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas, format) {
  const mime = format === "png" ? "image/png" : "image/jpeg";
  const quality = format === "jpg" ? 0.92 : undefined;
  return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---- Entry point: decide what to build based on the chosen format ----------
async function downloadOutput() {
  if (pages.length === 0) return;
  const format = formatSelect.value;
  downloadBtn.disabled = true;
  try {
    if (format === "pdf") {
      await buildPdf();
    } else {
      await buildImages(format);
    }
  } catch (err) {
    console.error("Build failed", err);
    showStatus("Something went wrong. Please try again.");
  } finally {
    downloadBtn.disabled = pages.length === 0;
  }
}

// ---- Building one output PDF ----------------------------------------------
async function buildPdf() {
  showStatus("Building your PDF...");
  const out = await PDFDocument.create();
  const sourceCache = new Map(); // reuse a loaded source file across its pages

  for (const page of pages) {
    if (page.kind === "pdf") {
      let src = sourceCache.get(page.bytes);
      if (!src) {
        src = await PDFDocument.load(page.bytes);
        sourceCache.set(page.bytes, src);
      }
      const [copied] = await out.copyPages(src, [page.srcIndex]);
      if (page.rotation !== 0) {
        const current = copied.getRotation().angle || 0;
        copied.setRotation(degrees((current + page.rotation) % 360));
      }
      out.addPage(copied);
    } else {
      const embedded =
        page.mime === "image/png"
          ? await out.embedPng(page.bytes)
          : await out.embedJpg(page.bytes);
      const newPage = out.addPage([embedded.width, embedded.height]);
      newPage.drawImage(embedded, {
        x: 0, y: 0, width: embedded.width, height: embedded.height,
      });
      if (page.rotation !== 0) newPage.setRotation(degrees(page.rotation % 360));
    }
  }

  const outBytes = await out.save();
  triggerDownload(new Blob([outBytes], { type: "application/pdf" }), "combined.pdf");
  showStatus("Done. Check your downloads.");
  setTimeout(hideStatus, 2500);
}

// ---- Building image files (one per page) ----------------------------------
// Render each page to a canvas, then export as PNG/JPG. One image downloads
// directly; multiple images are bundled into a single .zip.
async function buildImages(format) {
  showStatus("Rendering images...");
  const EXPORT_WIDTH = 1500; // readable, reasonable file size

  const blobs = [];
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const canvas =
      page.kind === "pdf"
        ? await renderPdfPageToCanvas(page, EXPORT_WIDTH)
        : await renderImageToCanvas(page);
    const blob = await canvasToBlob(canvas, format);
    blobs.push({ blob, name: `page-${String(i + 1).padStart(3, "0")}.${format}` });
  }

  if (blobs.length === 1) {
    triggerDownload(blobs[0].blob, blobs[0].name);
  } else {
    showStatus("Packaging ZIP...");
    const zip = new JSZip();
    for (const { blob, name } of blobs) zip.file(name, blob);
    const zipBlob = await zip.generateAsync({ type: "blob" });
    triggerDownload(zipBlob, "pages.zip");
  }
  showStatus("Done. Check your downloads.");
  setTimeout(hideStatus, 2500);
}

// ---- Wiring up events -------------------------------------------------------
pickBtn.addEventListener("click", () => fileInput.click());
addMoreBtn.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", (e) => {
  handleFiles(e.target.files);
  fileInput.value = ""; // allow re-selecting the same file later
});

clearBtn.addEventListener("click", () => {
  pages = [];
  render();
});

downloadBtn.addEventListener("click", downloadOutput);
formatSelect.addEventListener("change", updateDownloadLabel);

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
});

// Let users drop files anywhere on the page too.
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

render();
