/* global JSZip, BookParsers */

(() => {
  const $ = (id) => document.getElementById(id);

  // Theme toggle
  const themeToggleBtn = $("themeToggleBtn");
  themeToggleBtn.addEventListener("click", () => {
    const isDark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("theme", isDark ? "dark" : "light");
  });

  // Elements
  const uploadSection = $("uploadSection");
  const dropzone = $("dropzone");
  const fileInput = $("fileInput");
  const loadingState = $("loadingState");
  const loadingText = $("loadingText");
  const errorBox = $("errorBox");

  const resultSection = $("resultSection");
  const bookTitleInput = $("bookTitleInput");
  const bookSubmeta = $("bookSubmeta");
  const resetBtn = $("resetBtn");

  const statChapters = $("statChapters");
  const statWords = $("statWords");
  const statFiles = $("statFiles");

  const exportModeRadios = document.querySelectorAll('input[name="exportMode"]');
  const mergeControls = $("mergeControls");
  const chaptersPerFileInput = $("chaptersPerFile");
  const autoNotebookBtn = $("autoNotebookBtn");
  const notebookHint = $("notebookHint");

  const downloadZipBtn = $("downloadZipBtn");
  const downloadZipText = $("downloadZipText");
  const saveFolderBtn = $("saveFolderBtn");
  const exportStatus = $("exportStatus");

  const selectedBadge = $("selectedBadge");
  const selectAllBtn = $("selectAllBtn");
  const deselectShortBtn = $("deselectShortBtn");
  const chapterList = $("chapterList");

  const previewModal = $("previewModal");
  const modalBackdrop = $("modalBackdrop");
  const closeModalBtn = $("closeModalBtn");
  const copyChapterBtn = $("copyChapterBtn");
  const previewModalTitle = $("previewModalTitle");
  const previewModalMeta = $("previewModalMeta");
  const previewModalText = $("previewModalText");

  // State
  let currentBook = null;
  let selectedIndices = new Set();
  let currentPreviewText = "";

  // Show direct folder save button on supported browsers (Chrome / Edge)
  if ("showDirectoryPicker" in window) {
    saveFolderBtn.classList.remove("hidden");
  }

  // ==================== HELPERS ====================
  function sanitizeFilename(name, maxLen = 80) {
    const cleaned = (name || "")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^\.+|\.+$/g, "")
      .trim();
    const truncated = cleaned.slice(0, maxLen).trim();
    return truncated || "khong-ten";
  }

  function formatNumber(n) {
    return n.toLocaleString("vi-VN");
  }

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.remove("hidden");
  }

  function hideError() {
    errorBox.classList.add("hidden");
    errorBox.textContent = "";
  }

  function showExportStatus(msg) {
    exportStatus.textContent = msg;
    exportStatus.classList.remove("hidden");
  }

  function hideExportStatus() {
    exportStatus.classList.add("hidden");
    exportStatus.textContent = "";
  }

  function getExportMode() {
    const checked = document.querySelector('input[name="exportMode"]:checked');
    return checked ? checked.value : "single";
  }

  function getSelectedChapters() {
    if (!currentBook) return [];
    return currentBook.chapters.filter((_, idx) => selectedIndices.has(idx));
  }

  function buildOutputFiles() {
    const selected = getSelectedChapters();
    if (selected.length === 0) return [];

    const mode = getExportMode();
    const bookTitle = bookTitleInput.value.trim() || currentBook.title;

    if (mode === "single") {
      const padLen = Math.max(2, String(selected.length).length);
      return selected.map((ch, i) => {
        const num = String(i + 1).padStart(padLen, "0");
        const safeTitle = sanitizeFilename(ch.title, 65);
        const filename = `${num} - ${safeTitle}.txt`;

        const startsWithTitle = ch.text
          .toLowerCase()
          .startsWith(ch.title.toLowerCase().slice(0, 20));
        const content = startsWithTitle
          ? ch.text
          : `${ch.title}\n\n${ch.text}`;

        return { filename, content };
      });
    }

    // Merge mode for NotebookLM
    const perFile = Math.max(2, parseInt(chaptersPerFileInput.value, 10) || 10);
    const totalGroups = Math.ceil(selected.length / perFile);
    const padLen = Math.max(2, String(totalGroups).length);
    const files = [];

    for (let g = 0; g < totalGroups; g++) {
      const start = g * perFile;
      const end = Math.min(start + perFile, selected.length);
      const group = selected.slice(start, end);
      const partNum = String(g + 1).padStart(padLen, "0");
      const filename =
        group.length === 1
          ? `${partNum} - ${sanitizeFilename(group[0].title, 65)}.txt`
          : `${partNum} - Phan ${g + 1} (Chuong ${start + 1}-${end}).txt`;

      const body = group
        .map((ch) => {
          const startsWithTitle = ch.text
            .toLowerCase()
            .startsWith(ch.title.toLowerCase().slice(0, 20));
          return startsWithTitle ? ch.text : `${ch.title}\n\n${ch.text}`;
        })
        .join("\n\n========================================\n\n");

      const header = `${bookTitle} — Phần ${g + 1}/${totalGroups}\n\n`;
      files.push({ filename, content: header + body });
    }

    return files;
  }

  // ==================== UI RENDERING ====================
  const HINT_BASE = "mt-3 rounded-lg border px-3 py-2 text-xs leading-relaxed";
  const HINT_WARN =
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
  const HINT_OK =
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";

  function updateStatsAndHints() {
    if (!currentBook) return;

    const selected = getSelectedChapters();
    const totalWords = selected.reduce((sum, ch) => sum + ch.words, 0);
    const outputFiles = buildOutputFiles();

    statChapters.textContent = formatNumber(selected.length);
    statWords.textContent = formatNumber(totalWords);
    statFiles.textContent = formatNumber(outputFiles.length);
    selectedBadge.textContent = `${selected.length}/${currentBook.chapters.length}`;

    const disabled = selected.length === 0;
    downloadZipBtn.disabled = disabled;
    saveFolderBtn.disabled = disabled;

    if (outputFiles.length > 50) {
      notebookHint.className = `${HINT_BASE} ${HINT_WARN}`;
      notebookHint.textContent = `Hiện có ${outputFiles.length} file. NotebookLM bản miễn phí giới hạn 50 nguồn/sổ tay — bạn nên chuyển sang "Gộp cho NotebookLM" để gộp gọn dưới 50 file.`;
    } else if (getExportMode() === "merge" && outputFiles.length > 0) {
      notebookHint.className = `${HINT_BASE} ${HINT_OK}`;
      notebookHint.textContent = `Sẵn sàng tải lên NotebookLM: ${outputFiles.length} file (tối đa 50 nguồn/sổ tay).`;
    } else {
      notebookHint.className = "hidden";
    }
  }

  function renderChapterList() {
    chapterList.innerHTML = "";
    const fragment = document.createDocumentFragment();
    const padLen = Math.max(2, String(currentBook.chapters.length).length);

    currentBook.chapters.forEach((ch, idx) => {
      const row = document.createElement("div");
      row.className =
        "flex items-center gap-3 px-3.5 py-2.5 text-sm transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/80";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = selectedIndices.has(idx);
      checkbox.className =
        "h-4 w-4 shrink-0 cursor-pointer rounded border-zinc-300 accent-indigo-600 dark:border-zinc-700";
      checkbox.setAttribute("aria-label", `Chọn ${ch.title}`);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) {
          selectedIndices.add(idx);
        } else {
          selectedIndices.delete(idx);
        }
        hideExportStatus();
        updateStatsAndHints();
      });

      const indexSpan = document.createElement("span");
      indexSpan.className =
        "min-w-[2rem] font-mono text-xs text-zinc-400 dark:text-zinc-500";
      indexSpan.textContent = String(idx + 1).padStart(padLen, "0");

      const nameSpan = document.createElement("span");
      nameSpan.className =
        "min-w-0 flex-1 truncate font-medium text-zinc-800 dark:text-zinc-200";
      nameSpan.textContent = ch.title;
      nameSpan.title = ch.title;

      const wordsSpan = document.createElement("span");
      wordsSpan.className =
        "shrink-0 whitespace-nowrap text-xs text-zinc-400 dark:text-zinc-500";
      wordsSpan.textContent = `${formatNumber(ch.words)} từ`;

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className =
        "shrink-0 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-indigo-500/50 dark:hover:text-indigo-400";
      previewBtn.textContent = "Xem";
      previewBtn.addEventListener("click", () => openPreview(ch));

      row.append(checkbox, indexSpan, nameSpan, wordsSpan, previewBtn);
      fragment.appendChild(row);
    });

    chapterList.appendChild(fragment);
  }

  function openPreview(chapter) {
    currentPreviewText = chapter.text;
    previewModalTitle.textContent = chapter.title;
    previewModalMeta.textContent = `${formatNumber(chapter.words)} từ`;
    previewModalText.textContent = chapter.text;
    copyChapterBtn.textContent = "Sao chép";
    previewModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closePreview() {
    previewModal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  // ==================== FILE HANDLING ====================
  async function handleFile(file) {
    if (!file) return;

    hideError();
    hideExportStatus();
    dropzone.classList.add("hidden");
    loadingState.classList.remove("hidden");
    loadingText.textContent = `Đang đọc "${file.name}"...`;

    try {
      const book = await BookParsers.parseFile(file);
      currentBook = book;
      selectedIndices = new Set(book.chapters.map((_, i) => i));

      bookTitleInput.value = book.title;
      const metaParts = [book.format, file.name];
      if (book.author) metaParts.splice(1, 0, book.author);
      bookSubmeta.textContent = metaParts.join(" · ");

      document.querySelector(
        'input[name="exportMode"][value="single"]'
      ).checked = true;
      mergeControls.classList.add("hidden");

      const suggestedPerFile = Math.max(2, Math.ceil(book.chapters.length / 45));
      chaptersPerFileInput.value = suggestedPerFile;

      renderChapterList();
      updateStatsAndHints();

      uploadSection.classList.add("hidden");
      resultSection.classList.remove("hidden");
    } catch (err) {
      console.error(err);
      showError(err.message || "Không thể đọc file này. Vui lòng thử file khác.");
      dropzone.classList.remove("hidden");
    } finally {
      loadingState.classList.add("hidden");
      fileInput.value = "";
    }
  }

  // ==================== EXPORT ACTIONS ====================
  async function exportAsZip() {
    const files = buildOutputFiles();
    if (files.length === 0) return;

    const folderName = sanitizeFilename(
      bookTitleInput.value.trim() || currentBook.title,
      80
    );

    downloadZipBtn.disabled = true;
    downloadZipText.textContent = "Đang nén file .ZIP...";
    hideExportStatus();

    try {
      const zip = new JSZip();
      const folder = zip.folder(folderName);

      for (const file of files) {
        folder.file(file.filename, file.content);
      }

      const blob = await zip.generateAsync({
        type: "blob",
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${folderName}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      showExportStatus(
        `Đã tải xuống "${folderName}.zip" chứa thư mục "${folderName}/" với ${files.length} file .txt.`
      );
    } catch (err) {
      console.error(err);
      showError("Có lỗi khi tạo file ZIP: " + err.message);
    } finally {
      downloadZipText.textContent = "Tải thư mục (.ZIP)";
      updateStatsAndHints();
    }
  }

  async function saveToFolder() {
    const files = buildOutputFiles();
    if (files.length === 0) return;

    const folderName = sanitizeFilename(
      bookTitleInput.value.trim() || currentBook.title,
      80
    );

    hideExportStatus();

    try {
      const parentDir = await window.showDirectoryPicker({ mode: "readwrite" });
      const bookDir = await parentDir.getDirectoryHandle(folderName, {
        create: true,
      });

      saveFolderBtn.disabled = true;
      for (const file of files) {
        const fileHandle = await bookDir.getFileHandle(file.filename, {
          create: true,
        });
        const writable = await fileHandle.createWritable();
        await writable.write(file.content);
        await writable.close();
      }

      showExportStatus(
        `Đã lưu ${files.length} file .txt trực tiếp vào thư mục "${folderName}/".`
      );
    } catch (err) {
      if (err.name !== "AbortError") {
        console.error(err);
        showExportStatus("Không thể lưu thư mục: " + err.message);
      }
    } finally {
      updateStatsAndHints();
    }
  }

  // ==================== EVENT LISTENERS ====================
  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  });

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("dropzone-active");
  });

  dropzone.addEventListener("dragleave", () => {
    dropzone.classList.remove("dropzone-active");
  });

  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dropzone-active");
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  });

  resetBtn.addEventListener("click", () => {
    currentBook = null;
    selectedIndices.clear();
    hideError();
    hideExportStatus();
    resultSection.classList.add("hidden");
    uploadSection.classList.remove("hidden");
    dropzone.classList.remove("hidden");
  });

  exportModeRadios.forEach((radio) => {
    radio.addEventListener("change", () => {
      const isMerge = getExportMode() === "merge";
      mergeControls.classList.toggle("hidden", !isMerge);
      hideExportStatus();
      updateStatsAndHints();
    });
  });

  chaptersPerFileInput.addEventListener("input", () => {
    hideExportStatus();
    updateStatsAndHints();
  });

  autoNotebookBtn.addEventListener("click", () => {
    const count = getSelectedChapters().length;
    if (count > 0) {
      chaptersPerFileInput.value = Math.max(2, Math.ceil(count / 45));
      updateStatsAndHints();
    }
  });

  selectAllBtn.addEventListener("click", () => {
    if (!currentBook) return;
    selectedIndices = new Set(currentBook.chapters.map((_, i) => i));
    renderChapterList();
    updateStatsAndHints();
  });

  deselectShortBtn.addEventListener("click", () => {
    if (!currentBook) return;
    selectedIndices = new Set();
    currentBook.chapters.forEach((ch, i) => {
      if (ch.words >= 100) selectedIndices.add(i);
    });
    renderChapterList();
    updateStatsAndHints();
  });

  downloadZipBtn.addEventListener("click", exportAsZip);
  saveFolderBtn.addEventListener("click", saveToFolder);

  copyChapterBtn.addEventListener("click", async () => {
    if (!currentPreviewText) return;
    try {
      await navigator.clipboard.writeText(currentPreviewText);
      copyChapterBtn.textContent = "Đã sao chép!";
      setTimeout(() => {
        copyChapterBtn.textContent = "Sao chép";
      }, 1800);
    } catch (_) {
      copyChapterBtn.textContent = "Lỗi sao chép";
    }
  });

  closeModalBtn.addEventListener("click", closePreview);
  modalBackdrop.addEventListener("click", closePreview);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !previewModal.classList.contains("hidden")) {
      closePreview();
    }
  });
})();
