/* global JSZip, BookParsers */

(() => {
  const byId = (id) => document.getElementById(id);

  // Dark / Light mode toggle
  byId("themeToggleBtn").addEventListener("click", () => {
    const isDark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("theme", isDark ? "dark" : "light");
  });

  // Core DOM refs
  const uploadSection = byId("uploadSection");
  const dropzone = byId("dropzone");
  const fileInput = byId("fileInput");
  const loadingState = byId("loadingState");
  const loadingText = byId("loadingText");
  const errorBox = byId("errorBox");

  const resultSection = byId("resultSection");
  const addMoreInput = byId("addMoreInput");
  const addMoreBtn = byId("addMoreBtn");
  const applyAllAutoBtn = byId("applyAllAutoBtn");
  const resetBtn = byId("resetBtn");
  const resetBtnText = byId("resetBtnText");

  const batchSummaryTitle = byId("batchSummaryTitle");
  const batchSummarySub = byId("batchSummarySub");
  const batchActionsBar = byId("batchActionsBar");
  const saveAllFoldersBtn = byId("saveAllFoldersBtn");
  const saveAllFoldersText = byId("saveAllFoldersText");
  const batchWarningBox = byId("batchWarningBox");
  const exportStatus = byId("exportStatus");
  const bookCardsContainer = byId("bookCardsContainer");

  const previewModal = byId("previewModal");
  const modalBackdrop = byId("modalBackdrop");
  const closeModalBtn = byId("closeModalBtn");
  const copyChapterBtn = byId("copyChapterBtn");
  const previewModalTitle = byId("previewModalTitle");
  const previewModalMeta = byId("previewModalMeta");
  const previewModalText = byId("previewModalText");

  // Application state
  let books = [];
  let seq = 1;
  let activePreviewText = "";

  const canPickDirectory = "showDirectoryPicker" in window;

  // ==================== UTILITIES ====================
  function cleanName(raw, maxLen = 80) {
    const s = (raw || "")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^\.+|\.+$/g, "")
      .trim()
      .slice(0, maxLen)
      .trim();
    return s || "khong-ten";
  }

  function uniqueFolder(name, used) {
    const base = cleanName(name, 80);
    if (!used.has(base.toLowerCase())) {
      used.add(base.toLowerCase());
      return base;
    }
    let idx = 2;
    while (used.has(`${base} (${idx})`.toLowerCase())) idx++;
    const finalName = `${base} (${idx})`;
    used.add(finalName.toLowerCase());
    return finalName;
  }

  function fmt(n) {
    return n.toLocaleString("vi-VN");
  }

  function setBanner(el, msg) {
    if (!msg) {
      el.classList.add("hidden");
      el.textContent = "";
    } else {
      el.textContent = msg;
      el.classList.remove("hidden");
    }
  }

  function selectedChapters(book) {
    return book.chapters.filter((_, i) => book.selectedIndices.has(i));
  }

  function generateTextFiles(book) {
    const picked = selectedChapters(book);
    if (picked.length === 0) return [];
    const title = book.title.trim() || book.originalTitle;

    if (book.exportMode === "single") {
      const pad = Math.max(2, String(picked.length).length);
      return picked.map((ch, i) => {
        const prefix = String(i + 1).padStart(pad, "0");
        const filename = `${prefix} - ${cleanName(ch.title, 65)}.txt`;
        const hasTitle = ch.text
          .toLowerCase()
          .startsWith(ch.title.toLowerCase().slice(0, 20));
        return {
          filename,
          content: hasTitle ? ch.text : `${ch.title}\n\n${ch.text}`,
        };
      });
    }

    const step = Math.max(2, parseInt(book.chaptersPerFile, 10) || 10);
    const groups = Math.ceil(picked.length / step);
    const pad = Math.max(2, String(groups).length);
    const result = [];

    for (let g = 0; g < groups; g++) {
      const slice = picked.slice(g * step, (g + 1) * step);
      const startNum = g * step + 1;
      const endNum = g * step + slice.length;
      const pfx = String(g + 1).padStart(pad, "0");
      const filename =
        slice.length === 1
          ? `${pfx} - ${cleanName(slice[0].title, 65)}.txt`
          : `${pfx} - Phan ${g + 1} (Chuong ${startNum}-${endNum}).txt`;

      const merged = slice
        .map((ch) => {
          const hasTitle = ch.text
            .toLowerCase()
            .startsWith(ch.title.toLowerCase().slice(0, 20));
          return hasTitle ? ch.text : `${ch.title}\n\n${ch.text}`;
        })
        .join("\n\n========================================\n\n");

      result.push({
        filename,
        content: `${title} — Phần ${g + 1}/${groups}\n\n${merged}`,
      });
    }
    return result;
  }

  // ==================== EXPORT FUNCTIONS ====================
  async function downloadSingleBookZip(book, forcedFolderName) {
    const files = generateTextFiles(book);
    if (files.length === 0) return null;

    const folderName =
      forcedFolderName || cleanName(book.title.trim() || book.originalTitle, 80);
    const zip = new JSZip();
    const dir = zip.folder(folderName);
    for (const f of files) {
      dir.file(f.filename, f.content);
    }

    const blob = await zip.generateAsync({
      type: "blob",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${folderName}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);

    return { folderName, count: files.length };
  }

  async function saveBooksToSeparateFolders(targetBooks) {
    const ready = targetBooks.filter((b) => selectedChapters(b).length > 0);
    if (ready.length === 0) return;

    setBanner(exportStatus, "");
    try {
      const parent = await window.showDirectoryPicker({ mode: "readwrite" });
      const used = new Set();
      let totalFiles = 0;
      const created = [];

      for (const book of ready) {
        const files = generateTextFiles(book);
        const folderName = uniqueFolder(
          book.title.trim() || book.originalTitle,
          used
        );
        const subDir = await parent.getDirectoryHandle(folderName, {
          create: true,
        });
        for (const f of files) {
          const fh = await subDir.getFileHandle(f.filename, { create: true });
          const stream = await fh.createWritable();
          await stream.write(f.content);
          await stream.close();
        }
        created.push(folderName);
        totalFiles += files.length;
      }

      setBanner(
        exportStatus,
        ready.length > 1
          ? `Đã tạo ${ready.length} thư mục riêng (${created.join(", ")}) với tổng ${fmt(totalFiles)} file .txt.`
          : `Đã lưu ${fmt(totalFiles)} file .txt vào thư mục "${created[0]}/".`
      );
    } catch (err) {
      if (err.name !== "AbortError") {
        setBanner(batchWarningBox, `Không thể lưu thư mục: ${err.message}`);
      }
    }
  }

  // ==================== RENDERING ====================
  function updateToolbar() {
    const count = books.length;
    const isMulti = count >= 2;
    const totalChapters = books.reduce(
      (sum, b) => sum + selectedChapters(b).length,
      0
    );
    const totalFiles = books.reduce(
      (sum, b) => sum + generateTextFiles(b).length,
      0
    );
    const readyCount = books.filter((b) => selectedChapters(b).length > 0).length;

    batchSummaryTitle.textContent = isMulti
      ? `Đã nhập ${count} truyện riêng biệt`
      : `Đã nhập 1 truyện`;
    batchSummarySub.textContent = `Tổng ${fmt(totalChapters)} chương đã chọn · ${fmt(totalFiles)} file .txt đầu ra`;

    applyAllAutoBtn.classList.toggle("hidden", !isMulti);
    batchActionsBar.classList.toggle("hidden", !(isMulti && canPickDirectory));
    resetBtnText.textContent = isMulti ? "Xóa tất cả" : "Đổi file khác";

    saveAllFoldersText.textContent = `Lưu thành ${count} thư mục riêng`;
    saveAllFoldersBtn.disabled = readyCount === 0;
  }

  function buildBookCard(book, index) {
    const card = document.createElement("article");
    card.className =
      "rounded-2xl border border-zinc-200/80 bg-white/95 p-5 shadow-sm shadow-zinc-900/[0.03] backdrop-blur-xl sm:p-6 dark:border-zinc-800/80 dark:bg-zinc-900/75 dark:shadow-none";

    // Header: Book title (auto from filename) + remove button
    const headerWrap = document.createElement("div");
    headerWrap.className = "mb-4 flex items-start justify-between gap-3";

    const titleBlock = document.createElement("div");
    titleBlock.className = "min-w-0 flex-1";

    const badgeLine = document.createElement("div");
    badgeLine.className = "mb-1 flex items-center gap-2";

    const formatPill = document.createElement("span");
    formatPill.className =
      "rounded-md border border-indigo-200/80 bg-indigo-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300";
    formatPill.textContent = book.format;

    const folderTag = document.createElement("span");
    folderTag.className = "truncate font-mono text-xs text-zinc-500 dark:text-zinc-400";
    folderTag.textContent = `Thư mục: ${cleanName(book.title, 80)}/`;

    badgeLine.append(formatPill, folderTag);

    const heading = document.createElement("h3");
    heading.className =
      "truncate text-lg font-semibold text-zinc-900 dark:text-zinc-100";
    heading.textContent = book.title;
    heading.title = book.title;

    const subMeta = document.createElement("p");
    subMeta.className = "mt-0.5 truncate text-sm text-zinc-500 dark:text-zinc-400";
    const metaParts = [book.fileName];
    if (book.author) metaParts.unshift(book.author);
    subMeta.textContent = metaParts.join(" · ");

    titleBlock.append(badgeLine, heading, subMeta);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.title = "Xóa truyện này";
    removeBtn.className =
      "shrink-0 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-sm font-medium text-zinc-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:text-zinc-400 dark:hover:border-red-500/30 dark:hover:bg-red-500/10 dark:hover:text-red-400";
    removeBtn.textContent = "Xóa";
    removeBtn.addEventListener("click", () => {
      books = books.filter((b) => b.id !== book.id);
      setBanner(exportStatus, "");
      renderAll();
    });

    headerWrap.append(titleBlock, removeBtn);

    // Stats Grid
    const statsGrid = document.createElement("div");
    statsGrid.className = "mb-4 grid grid-cols-3 gap-2.5";

    const makeStat = (lbl, accent = false) => {
      const box = document.createElement("div");
      box.className =
        "rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 dark:border-zinc-800/80 dark:bg-zinc-950/60";
      const val = document.createElement("div");
      val.className = accent
        ? "text-xl font-bold tracking-tight text-indigo-600 dark:text-indigo-400"
        : "text-xl font-bold tracking-tight text-zinc-900 dark:text-white";
      const sub = document.createElement("div");
      sub.className = "text-xs text-zinc-500 dark:text-zinc-400";
      sub.textContent = lbl;
      box.append(val, sub);
      return { box, val };
    };

    const stChapters = makeStat("Chương chọn");
    const stWords = makeStat("Tổng số từ");
    const stFiles = makeStat("File .txt", true);
    statsGrid.append(stChapters.box, stWords.box, stFiles.box);

    // Export mode box
    const optBox = document.createElement("div");
    optBox.className =
      "mb-4 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 dark:border-zinc-800/80 dark:bg-zinc-950/60";

    const optRow = document.createElement("div");
    optRow.className = "flex flex-wrap items-center justify-between gap-2.5";

    const optLabel = document.createElement("span");
    optLabel.className =
      "text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400";
    optLabel.textContent = "Chế độ xuất";

    const seg = document.createElement("div");
    seg.className =
      "inline-flex rounded-lg border border-zinc-200 bg-zinc-100/90 p-1 dark:border-zinc-800 dark:bg-zinc-900";

    const radioName = `mode-${book.id}`;
    const makeRadio = (val, text) => {
      const lbl = document.createElement("label");
      lbl.className = "cursor-pointer";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = radioName;
      inp.value = val;
      inp.checked = book.exportMode === val;
      inp.className = "peer sr-only";
      inp.addEventListener("change", () => {
        book.exportMode = val;
        mergeRow.classList.toggle("hidden", val !== "merge");
        refreshCardMetrics();
      });
      const sp = document.createElement("span");
      sp.className =
        "block rounded-md px-2.5 py-1 text-sm font-medium text-zinc-600 transition peer-checked:bg-white peer-checked:text-zinc-900 peer-checked:shadow-xs dark:text-zinc-400 dark:peer-checked:bg-zinc-800 dark:peer-checked:text-white";
      sp.textContent = text;
      lbl.append(inp, sp);
      return lbl;
    };

    seg.append(
      makeRadio("single", "Mỗi chương 1 file"),
      makeRadio("merge", "Gộp NotebookLM")
    );
    optRow.append(optLabel, seg);

    const mergeRow = document.createElement("div");
    mergeRow.className =
      "mt-3 space-y-2.5 border-t border-zinc-200/80 pt-3 text-sm text-zinc-700 dark:border-zinc-800/80 dark:text-zinc-300" +
      (book.exportMode === "merge" ? "" : " hidden");

    const mergeControlsLine = document.createElement("div");
    mergeControlsLine.className = "flex flex-wrap items-center gap-2.5";

    const perLbl = document.createElement("span");
    perLbl.className = "font-medium text-zinc-600 dark:text-zinc-400";
    perLbl.textContent = "Số chương/file:";

    // Custom stepper control (- [number] +)
    const stepper = document.createElement("div");
    stepper.className =
      "inline-flex items-center overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xs dark:border-zinc-700/90 dark:bg-zinc-900";

    const decBtn = document.createElement("button");
    decBtn.type = "button";
    decBtn.ariaLabel = "Giảm số chương mỗi file";
    decBtn.className =
      "flex h-8 w-8 items-center justify-center text-base font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 active:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white";
    decBtn.textContent = "−";

    const perInput = document.createElement("input");
    perInput.type = "number";
    perInput.min = "2";
    perInput.max = "500";
    perInput.value = book.chaptersPerFile;
    perInput.className =
      "no-spinner h-8 w-14 border-x border-zinc-200 bg-transparent text-center font-mono text-sm font-semibold text-zinc-900 focus:bg-indigo-50/40 focus:outline-none dark:border-zinc-700/90 dark:text-zinc-100 dark:focus:bg-indigo-500/10";

    const incBtn = document.createElement("button");
    incBtn.type = "button";
    incBtn.ariaLabel = "Tăng số chương mỗi file";
    incBtn.className =
      "flex h-8 w-8 items-center justify-center text-base font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 active:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white";
    incBtn.textContent = "+";

    const applyPerValue = (val) => {
      const clamped = Math.min(500, Math.max(2, val));
      book.chaptersPerFile = clamped;
      perInput.value = clamped;
      refreshCardMetrics();
    };

    decBtn.addEventListener("click", () =>
      applyPerValue(book.chaptersPerFile - 1)
    );
    incBtn.addEventListener("click", () =>
      applyPerValue(book.chaptersPerFile + 1)
    );
    perInput.addEventListener("input", () => {
      const parsed = parseInt(perInput.value, 10);
      if (!Number.isNaN(parsed) && parsed >= 2) {
        book.chaptersPerFile = Math.min(500, parsed);
        refreshCardMetrics();
      }
    });
    perInput.addEventListener("change", () => {
      const parsed = parseInt(perInput.value, 10);
      applyPerValue(Number.isNaN(parsed) ? 2 : parsed);
    });

    stepper.append(decBtn, perInput, incBtn);

    const autoBtn = document.createElement("button");
    autoBtn.type = "button";
    autoBtn.className =
      "rounded-lg border border-indigo-200/80 bg-indigo-50/70 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100/80 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20";
    autoBtn.textContent = "Tự động ≤ 45 file";
    autoBtn.addEventListener("click", () => {
      const c = selectedChapters(book).length;
      if (c > 0) {
        applyPerValue(Math.ceil(c / 45));
      }
    });

    mergeControlsLine.append(perLbl, stepper, autoBtn);

    const mergeExplain = document.createElement("p");
    mergeExplain.className = "text-xs text-zinc-500 dark:text-zinc-400";
    mergeExplain.textContent =
      "Gộp nhiều chương liên tiếp vào chung 1 file .txt để nằm gọn trong giới hạn 50 nguồn của NotebookLM.";

    const mergePreviewList = document.createElement("div");
    mergePreviewList.className = "flex flex-wrap gap-1.5";

    mergeRow.append(mergeControlsLine, mergeExplain, mergePreviewList);

    const hintEl = document.createElement("p");
    hintEl.className = "hidden";

    optBox.append(optRow, mergeRow, hintEl);

    // Collapsible chapter list
    const chSection = document.createElement("div");
    const chHeader = document.createElement("div");
    chHeader.className = "flex flex-col gap-2";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className =
      "group flex w-full items-center justify-between gap-2 rounded-xl border border-zinc-200/90 bg-zinc-50/80 px-3.5 py-2.5 text-left text-sm transition hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-zinc-800 dark:bg-zinc-950/60 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/10";

    const toggleLeft = document.createElement("span");
    toggleLeft.className =
      "inline-flex items-center gap-2 font-semibold text-zinc-800 group-hover:text-indigo-700 dark:text-zinc-200 dark:group-hover:text-indigo-300";

    const chevronSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chevronSvg.setAttribute("viewBox", "0 0 24 24");
    chevronSvg.setAttribute("fill", "none");
    chevronSvg.setAttribute("stroke", "currentColor");
    chevronSvg.setAttribute("stroke-width", "2.2");
    chevronSvg.setAttribute("stroke-linecap", "round");
    chevronSvg.setAttribute("stroke-linejoin", "round");
    chevronSvg.setAttribute(
      "class",
      "h-4 w-4 text-zinc-400 transition-transform duration-200 group-hover:text-indigo-500"
    );
    const chevronPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    chevronPath.setAttribute("d", "m9 18 6-6-6-6");
    chevronSvg.appendChild(chevronPath);

    const toggleTitle = document.createElement("span");
    toggleLeft.append(chevronSvg, toggleTitle);

    const toggleHint = document.createElement("span");
    toggleHint.className =
      "rounded-md bg-white px-2 py-0.5 text-xs font-medium text-indigo-600 ring-1 ring-inset ring-zinc-200/90 group-hover:ring-indigo-300 dark:bg-zinc-900 dark:text-indigo-400 dark:ring-zinc-800 dark:group-hover:ring-indigo-500/40";

    toggleBtn.append(toggleLeft, toggleHint);

    const chActions = document.createElement("div");
    chActions.className = "flex items-center justify-end gap-2 text-sm px-1";

    const selAll = document.createElement("button");
    selAll.type = "button";
    selAll.className =
      "font-medium text-indigo-600 hover:underline dark:text-indigo-400";
    selAll.textContent = "Chọn hết";
    selAll.addEventListener("click", () => {
      book.selectedIndices = new Set(book.chapters.map((_, i) => i));
      renderChapters();
      refreshCardMetrics();
    });

    const sepDot = document.createElement("span");
    sepDot.className = "text-zinc-300 dark:text-zinc-700";
    sepDot.textContent = "·";

    const skipShort = document.createElement("button");
    skipShort.type = "button";
    skipShort.className =
      "font-medium text-indigo-600 hover:underline dark:text-indigo-400";
    skipShort.textContent = "Bỏ trang ngắn (<100 từ)";
    skipShort.addEventListener("click", () => {
      book.selectedIndices = new Set();
      book.chapters.forEach((ch, i) => {
        if (ch.words >= 100) book.selectedIndices.add(i);
      });
      renderChapters();
      refreshCardMetrics();
    });

    chActions.append(selAll, sepDot, skipShort);
    chHeader.append(toggleBtn, chActions);

    const listEl = document.createElement("div");
    listEl.className =
      "custom-scrollbar mt-2 max-h-[300px] divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200/80 bg-white dark:divide-zinc-800/80 dark:border-zinc-800/80 dark:bg-zinc-950/50";

    function syncExpanded() {
      listEl.classList.toggle("hidden", !book.expanded);
      chActions.classList.toggle("hidden", !book.expanded);
      chevronSvg.style.transform = book.expanded ? "rotate(90deg)" : "rotate(0deg)";
      const picked = selectedChapters(book).length;
      toggleTitle.textContent = `Danh sách chương (${picked}/${book.chapters.length})`;
      toggleHint.textContent = book.expanded ? "Thu gọn" : "Bấm để xem";
    }

    toggleBtn.addEventListener("click", () => {
      book.expanded = !book.expanded;
      if (book.expanded && listEl.childElementCount === 0) {
        renderChapters();
      }
      syncExpanded();
    });

    function renderChapters() {
      listEl.innerHTML = "";
      const frag = document.createDocumentFragment();
      const pad = Math.max(2, String(book.chapters.length).length);

      book.chapters.forEach((ch, idx) => {
        const row = document.createElement("div");
        row.className =
          "flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/80";

        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = book.selectedIndices.has(idx);
        cb.className =
          "h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-indigo-600";
        cb.addEventListener("change", () => {
          if (cb.checked) book.selectedIndices.add(idx);
          else book.selectedIndices.delete(idx);
          refreshCardMetrics();
        });

        const num = document.createElement("span");
        num.className = "min-w-[1.8rem] font-mono text-zinc-400 dark:text-zinc-500";
        num.textContent = String(idx + 1).padStart(pad, "0");

        const nm = document.createElement("span");
        nm.className =
          "min-w-0 flex-1 truncate font-medium text-zinc-800 dark:text-zinc-200";
        nm.textContent = ch.title;
        nm.title = ch.title;

        const wd = document.createElement("span");
        wd.className = "shrink-0 text-zinc-400 dark:text-zinc-500";
        wd.textContent = `${fmt(ch.words)} từ`;

        const viewBtn = document.createElement("button");
        viewBtn.type = "button";
        viewBtn.className =
          "shrink-0 rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-xs font-medium text-zinc-600 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-indigo-500/50 dark:hover:text-indigo-400";
        viewBtn.textContent = "Xem";
        viewBtn.addEventListener("click", () => openModal(ch));

        row.append(cb, num, nm, wd, viewBtn);
        frag.appendChild(row);
      });
      listEl.appendChild(frag);
    }

    // Bottom download actions bar (after reviewing options & chapters)
    const footerActions = document.createElement("div");
    footerActions.className =
      "mt-4 flex flex-col gap-2 border-t border-zinc-200/80 pt-4 sm:flex-row dark:border-zinc-800/80";

    const cardZipBtn = document.createElement("button");
    cardZipBtn.type = "button";
    cardZipBtn.className =
      "inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-indigo-600 to-indigo-700 px-4 py-2.5 text-base font-semibold text-white shadow-sm shadow-indigo-500/20 ring-1 ring-inset ring-white/15 transition hover:from-indigo-500 hover:to-indigo-600 disabled:cursor-not-allowed disabled:opacity-50";
    cardZipBtn.textContent = "Tải thư mục (.ZIP)";
    cardZipBtn.addEventListener("click", async () => {
      cardZipBtn.disabled = true;
      cardZipBtn.textContent = "Đang nén...";
      try {
        const res = await downloadSingleBookZip(book);
        if (res) {
          setBanner(
            exportStatus,
            `Đã tải "${res.folderName}.zip" chứa thư mục "${res.folderName}/" (${fmt(res.count)} file .txt).`
          );
        }
      } finally {
        cardZipBtn.textContent = "Tải thư mục (.ZIP)";
        refreshCardMetrics();
      }
    });

    footerActions.appendChild(cardZipBtn);

    let cardFolderBtn = null;
    if (canPickDirectory) {
      cardFolderBtn = document.createElement("button");
      cardFolderBtn.type = "button";
      cardFolderBtn.title = "Lưu trực tiếp thành thư mục trên máy";
      cardFolderBtn.className =
        "inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-base font-semibold text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800";
      cardFolderBtn.textContent = "Lưu vào thư mục";
      cardFolderBtn.addEventListener("click", () =>
        saveBooksToSeparateFolders([book])
      );
      footerActions.appendChild(cardFolderBtn);
    }

    function refreshCardMetrics() {
      const picked = selectedChapters(book);
      const words = picked.reduce((s, c) => s + c.words, 0);
      const outFiles = generateTextFiles(book);

      stChapters.val.textContent = fmt(picked.length);
      stWords.val.textContent = fmt(words);
      stFiles.val.textContent = fmt(outFiles.length);
      cardZipBtn.disabled = picked.length === 0;
      if (cardFolderBtn) cardFolderBtn.disabled = picked.length === 0;

      if (book.exportMode === "merge") {
        mergePreviewList.innerHTML = "";
        const maxPreview = 6;
        outFiles.slice(0, maxPreview).forEach((f) => {
          const pill = document.createElement("span");
          pill.className =
            "max-w-[220px] truncate rounded-md border border-indigo-200/80 bg-white px-2 py-0.5 font-mono text-xs text-zinc-700 dark:border-indigo-500/30 dark:bg-zinc-900 dark:text-zinc-300";
          pill.textContent = f.filename;
          pill.title = f.filename;
          mergePreviewList.appendChild(pill);
        });
        if (outFiles.length > maxPreview) {
          const more = document.createElement("span");
          more.className =
            "rounded-md bg-zinc-200/70 px-2 py-0.5 font-mono text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400";
          more.textContent = `+${outFiles.length - maxPreview} file khác`;
          mergePreviewList.appendChild(more);
        }
      }

      if (outFiles.length > 50) {
        hintEl.className =
          "mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
        hintEl.textContent = `Hiện có ${outFiles.length} file (> 50 nguồn NotebookLM). Hãy tăng số chương/file hoặc bấm "Tự động ≤ 45 file".`;
      } else if (book.exportMode === "merge" && outFiles.length > 0) {
        hintEl.className =
          "mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
        hintEl.textContent = `Sẵn sàng cho NotebookLM: gộp ${fmt(picked.length)} chương thành ${outFiles.length} file .txt (${book.chaptersPerFile} chương/file).`;
      } else {
        hintEl.className = "hidden";
      }

      syncExpanded();
      updateToolbar();
    }

    chSection.append(chHeader, listEl);
    card.append(headerWrap, statsGrid, optBox, chSection, footerActions);

    if (book.expanded) renderChapters();
    refreshCardMetrics();

    return card;
  }

  function renderAll() {
    if (books.length === 0) {
      resultSection.classList.add("hidden");
      uploadSection.classList.remove("hidden");
      dropzone.classList.remove("hidden");
      bookCardsContainer.innerHTML = "";
      return;
    }

    uploadSection.classList.add("hidden");
    resultSection.classList.remove("hidden");
    bookCardsContainer.innerHTML = "";

    const frag = document.createDocumentFragment();
    books.forEach((book, idx) => {
      frag.appendChild(buildBookCard(book, idx));
    });
    bookCardsContainer.appendChild(frag);
    updateToolbar();
  }

  // ==================== MODAL ====================
  function openModal(chapter) {
    activePreviewText = chapter.text;
    previewModalTitle.textContent = chapter.title;
    previewModalMeta.textContent = `${fmt(chapter.words)} từ`;
    previewModalText.textContent = chapter.text;
    copyChapterBtn.textContent = "Sao chép";
    previewModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    previewModal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  // ==================== IMPORT PIPELINE ====================
  async function importFiles(fileList, append = false) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setBanner(errorBox, "");
    setBanner(exportStatus, "");
    setBanner(batchWarningBox, "");

    if (!append) {
      books = [];
      dropzone.classList.add("hidden");
      loadingState.classList.remove("hidden");
    } else {
      addMoreBtn.disabled = true;
    }

    const errors = [];
    const totalIncoming = append ? books.length + files.length : files.length;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!append) {
        loadingText.textContent =
          files.length > 1
            ? `Đang đọc (${i + 1}/${files.length}): "${file.name}"...`
            : `Đang đọc "${file.name}"...`;
      } else {
        setBanner(
          exportStatus,
          `Đang thêm (${i + 1}/${files.length}): "${file.name}"...`
        );
      }

      try {
        const parsed = await BookParsers.parseFile(file);
        const fileBaseName = file.name.replace(/\.[^.]+$/, "").trim() || parsed.title;
        books.push({
          id: `b${seq++}`,
          fileName: file.name,
          originalTitle: fileBaseName,
          title: fileBaseName,
          author: parsed.author,
          format: parsed.format,
          chapters: parsed.chapters,
          selectedIndices: new Set(parsed.chapters.map((_, idx) => idx)),
          exportMode: "single",
          chaptersPerFile: Math.max(2, Math.ceil(parsed.chapters.length / 45)),
          expanded: totalIncoming === 1,
        });
      } catch (err) {
        errors.push(`${file.name} (${err.message || "không đọc được"})`);
      }
    }

    loadingState.classList.add("hidden");
    addMoreBtn.disabled = false;
    fileInput.value = "";
    addMoreInput.value = "";
    setBanner(exportStatus, "");

    if (books.length === 0) {
      setBanner(
        errorBox,
        errors.length === 1
          ? errors[0]
          : `Không thể đọc các file đã chọn: ${errors.join(" · ")}`
      );
      dropzone.classList.remove("hidden");
      return;
    }

    if (books.length > 1) {
      books.forEach((b) => {
        if (b.expanded && !append) b.expanded = false;
      });
    }

    if (errors.length > 0) {
      setBanner(
        batchWarningBox,
        `Không đọc được ${errors.length} file: ${errors.join(" · ")}`
      );
    }

    renderAll();
  }

  // ==================== EVENTS ====================
  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener("change", (e) => {
    if (e.target.files?.length) importFiles(e.target.files, false);
  });

  addMoreBtn.addEventListener("click", () => addMoreInput.click());
  addMoreInput.addEventListener("change", (e) => {
    if (e.target.files?.length) importFiles(e.target.files, true);
  });

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("dropzone-active");
  });
  dropzone.addEventListener("dragleave", () =>
    dropzone.classList.remove("dropzone-active")
  );
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dropzone-active");
    if (e.dataTransfer?.files?.length) importFiles(e.dataTransfer.files, false);
  });

  resultSection.addEventListener("dragover", (e) => e.preventDefault());
  resultSection.addEventListener("drop", (e) => {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) importFiles(e.dataTransfer.files, true);
  });

  resetBtn.addEventListener("click", () => {
    books = [];
    setBanner(errorBox, "");
    setBanner(batchWarningBox, "");
    setBanner(exportStatus, "");
    renderAll();
  });

  applyAllAutoBtn.addEventListener("click", () => {
    books.forEach((b) => {
      const c = selectedChapters(b).length;
      if (c > 50) {
        b.exportMode = "merge";
        b.chaptersPerFile = Math.max(2, Math.ceil(c / 45));
      } else {
        b.exportMode = "single";
      }
    });
    renderAll();
    setBanner(
      exportStatus,
      "Đã tự động tối ưu chế độ gộp ≤ 45 file cho mọi truyện có trên 50 chương."
    );
  });

  saveAllFoldersBtn.addEventListener("click", () =>
    saveBooksToSeparateFolders(books)
  );

  copyChapterBtn.addEventListener("click", async () => {
    if (!activePreviewText) return;
    try {
      await navigator.clipboard.writeText(activePreviewText);
      copyChapterBtn.textContent = "Đã sao chép!";
      setTimeout(() => {
        copyChapterBtn.textContent = "Sao chép";
      }, 1800);
    } catch (_) {
      copyChapterBtn.textContent = "Lỗi sao chép";
    }
  });

  closeModalBtn.addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !previewModal.classList.contains("hidden")) {
      closeModal();
    }
  });
})();
