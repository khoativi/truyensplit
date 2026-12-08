/* global JSZip */

/**
 * BookParsers: Client-side parsers for EPUB, MOBI/PRC/AZW, TXT, and HTML.
 * Returns: { title: string, author: string, format: string, chapters: Array<{ title: string, text: string, words: number }> }
 */
const BookParsers = (() => {
  const CHAPTER_REGEX =
    /^(?:(?:chương|hồi|quyển|phần|tập|tiết|chapter|part|book|episode|ep\.?)\s+(?:\d+|[ivxlcdm]+|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)(?:[\s:.\-–—].*)?|(?:lời mở đầu|lời tựa|mở đầu|ngoại truyện|phụ lục|vĩ thanh|kết thúc|prologue|epilogue|preface|introduction)(?:[\s:.\-–—].*)?)$/i;

  function countWords(text) {
    const trimmed = text.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }

  function cleanPlainText(text) {
    return text
      .replace(/\r\n?/g, "\n")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function htmlToPlainText(htmlString) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlString, "text/html");
    const root = doc.body || doc.documentElement;
    if (!root) return "";

    // Remove non-content elements
    root
      .querySelectorAll("script, style, svg, noscript, iframe, link, meta")
      .forEach((el) => el.remove());

    const blockTags = new Set([
      "P",
      "DIV",
      "H1",
      "H2",
      "H3",
      "H4",
      "H5",
      "H6",
      "LI",
      "BLOCKQUOTE",
      "PRE",
      "TR",
      "SECTION",
      "ARTICLE",
      "HEADER",
      "FOOTER",
      "HR",
      "DT",
      "DD",
    ]);

    const parts = [];

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.nodeValue.replace(/\s+/g, " "));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      const tag = node.tagName.toUpperCase();
      if (tag === "BR") {
        parts.push("\n");
        return;
      }
      if (tag === "HR") {
        parts.push("\n\n---\n\n");
        return;
      }

      const isBlock = blockTags.has(tag);
      if (isBlock) parts.push("\n\n");

      for (const child of node.childNodes) {
        walk(child);
      }

      if (isBlock) parts.push("\n\n");
    }

    walk(root);
    return cleanPlainText(parts.join(""));
  }

  function extractHeadingFromHtml(htmlString) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlString, "text/html");
    const heading = doc.querySelector("h1, h2, h3, .chapter-title, .title");
    if (heading && heading.textContent.trim()) {
      return heading.textContent.replace(/\s+/g, " ").trim();
    }
    const titleEl = doc.querySelector("title");
    if (titleEl && titleEl.textContent.trim()) {
      const t = titleEl.textContent.replace(/\s+/g, " ").trim();
      if (!/^(untitled|unknown|document|index)$/i.test(t)) {
        return t;
      }
    }
    return "";
  }

  function splitTextByChapterHeadings(rawText, fallbackTitle = "Toàn bộ truyện") {
    const text = cleanPlainText(rawText);
    if (!text) return [];

    const lines = text.split("\n");
    const chapters = [];
    let currentTitle = "";
    let currentLines = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.length > 0 && line.length <= 120 && CHAPTER_REGEX.test(line)) {
        const body = cleanPlainText(currentLines.join("\n"));
        if (body) {
          chapters.push({
            title: currentTitle || (chapters.length === 0 ? "Mở đầu" : `Chương ${chapters.length + 1}`),
            text: body,
            words: countWords(body),
          });
        }
        currentTitle = line;
        currentLines = [line];
      } else {
        currentLines.push(lines[i]);
      }
    }

    const lastBody = cleanPlainText(currentLines.join("\n"));
    if (lastBody) {
      chapters.push({
        title: currentTitle || fallbackTitle,
        text: lastBody,
        words: countWords(lastBody),
      });
    }

    return chapters;
  }

  function stripExtension(filename) {
    return filename.replace(/\.[^.]+$/, "").trim() || "Truyện chưa đặt tên";
  }

  function resolveRelativePath(baseDir, relPath) {
    const cleanRel = relPath.split("#")[0].split("?")[0];
    const combined = (baseDir ? baseDir + "/" : "") + cleanRel;
    const segments = combined.split("/");
    const resolved = [];
    for (const seg of segments) {
      if (!seg || seg === ".") continue;
      if (seg === "..") {
        resolved.pop();
      } else {
        resolved.push(seg);
      }
    }
    return resolved.join("/");
  }

  function getZipFileCaseInsensitive(zip, path) {
    let file = zip.file(path);
    if (file) return file;

    try {
      const decoded = decodeURIComponent(path);
      file = zip.file(decoded);
      if (file) return file;
    } catch (_) {
      // ignore malformed URI
    }

    const lower = path.toLowerCase();
    for (const name of Object.keys(zip.files)) {
      if (name.toLowerCase() === lower) {
        return zip.files[name];
      }
    }
    return null;
  }

  // ==================== EPUB PARSER ====================
  async function parseEpub(arrayBuffer, filename) {
    if (typeof JSZip === "undefined") {
      throw new Error("Không tải được thư viện JSZip. Vui lòng kiểm tra kết nối mạng.");
    }

    const zip = await JSZip.loadAsync(arrayBuffer);

    // 1. Locate OPF via META-INF/container.xml
    const containerFile = getZipFileCaseInsensitive(zip, "META-INF/container.xml");
    if (!containerFile) {
      throw new Error("File EPUB không hợp lệ (thiếu META-INF/container.xml).");
    }

    const xmlParser = new DOMParser();
    const containerXml = xmlParser.parseFromString(
      await containerFile.async("text"),
      "application/xml"
    );
    const rootfileEl = containerXml.querySelector("rootfile");
    const opfPath = rootfileEl ? rootfileEl.getAttribute("full-path") : null;
    if (!opfPath) {
      throw new Error("Không tìm thấy đường dẫn OPF trong file EPUB.");
    }

    const opfFile = getZipFileCaseInsensitive(zip, opfPath);
    if (!opfFile) {
      throw new Error(`Không tìm thấy file OPF (${opfPath}) trong EPUB.`);
    }

    const opfDir = opfPath.includes("/")
      ? opfPath.slice(0, opfPath.lastIndexOf("/"))
      : "";
    const opfDoc = xmlParser.parseFromString(
      await opfFile.async("text"),
      "application/xml"
    );

    // 2. Metadata
    const titleEl =
      opfDoc.querySelector("metadata title") ||
      opfDoc.getElementsByTagNameNS("*", "title")[0];
    const authorEl =
      opfDoc.querySelector("metadata creator") ||
      opfDoc.getElementsByTagNameNS("*", "creator")[0];

    const bookTitle =
      (titleEl && titleEl.textContent.trim()) || stripExtension(filename);
    const author = (authorEl && authorEl.textContent.trim()) || "";

    // 3. Manifest
    const manifest = new Map();
    let navPath = null;
    let ncxPath = null;

    opfDoc.querySelectorAll("manifest item").forEach((item) => {
      const id = item.getAttribute("id");
      const href = item.getAttribute("href");
      const mediaType = item.getAttribute("media-type") || "";
      const props = item.getAttribute("properties") || "";
      if (!id || !href) return;

      const fullPath = resolveRelativePath(opfDir, href);
      manifest.set(id, { id, href, fullPath, mediaType, props });

      if (props.split(/\s+/).includes("nav")) {
        navPath = fullPath;
      }
      if (mediaType === "application/x-dtbncx+xml") {
        ncxPath = fullPath;
      }
    });

    // 4. Parse TOC (EPUB 3 nav or EPUB 2 ncx) for chapter titles
    const tocTitleMap = new Map();

    if (navPath) {
      const navFile = getZipFileCaseInsensitive(zip, navPath);
      if (navFile) {
        const navDir = navPath.includes("/")
          ? navPath.slice(0, navPath.lastIndexOf("/"))
          : "";
        const navDoc = xmlParser.parseFromString(
          await navFile.async("text"),
          "text/html"
        );
        const navEl =
          navDoc.querySelector('nav[epub\\:type="toc"], nav[role="doc-toc"], nav') ||
          navDoc;
        navEl.querySelectorAll("a[href]").forEach((a) => {
          const href = a.getAttribute("href");
          const label = a.textContent.replace(/\s+/g, " ").trim();
          if (href && label) {
            const target = resolveRelativePath(navDir, href);
            if (!tocTitleMap.has(target)) {
              tocTitleMap.set(target, label);
            }
          }
        });
      }
    }

    if (tocTitleMap.size === 0 && ncxPath) {
      const ncxFile = getZipFileCaseInsensitive(zip, ncxPath);
      if (ncxFile) {
        const ncxDir = ncxPath.includes("/")
          ? ncxPath.slice(0, ncxPath.lastIndexOf("/"))
          : "";
        const ncxDoc = xmlParser.parseFromString(
          await ncxFile.async("text"),
          "application/xml"
        );
        ncxDoc.querySelectorAll("navPoint").forEach((np) => {
          const labelEl = np.querySelector("navLabel text");
          const contentEl = np.querySelector("content");
          if (labelEl && contentEl) {
            const src = contentEl.getAttribute("src");
            const label = labelEl.textContent.replace(/\s+/g, " ").trim();
            if (src && label) {
              const target = resolveRelativePath(ncxDir, src);
              if (!tocTitleMap.has(target)) {
                tocTitleMap.set(target, label);
              }
            }
          }
        });
      }
    }

    // 5. Read Spine items in order
    const spineIds = [];
    opfDoc.querySelectorAll("spine itemref").forEach((ref) => {
      const idref = ref.getAttribute("idref");
      if (idref) spineIds.push(idref);
    });

    const chapters = [];
    for (const idref of spineIds) {
      const item = manifest.get(idref);
      if (!item) continue;
      if (
        !item.mediaType.includes("html") &&
        !item.mediaType.includes("xml") &&
        !/\.(x?html?|xml)$/i.test(item.fullPath)
      ) {
        continue;
      }

      const file = getZipFileCaseInsensitive(zip, item.fullPath);
      if (!file) continue;

      const html = await file.async("text");
      const text = htmlToPlainText(html);
      if (!text) continue;

      let title =
        tocTitleMap.get(item.fullPath) ||
        extractHeadingFromHtml(html) ||
        `Chương ${chapters.length + 1}`;

      chapters.push({
        title,
        text,
        words: countWords(text),
      });
    }

    // Fallback: if EPUB packed the whole book into 1 single HTML file, split by headings
    if (chapters.length === 1 && chapters[0].words > 1500) {
      const split = splitTextByChapterHeadings(chapters[0].text, chapters[0].title);
      if (split.length > 1) {
        return { title: bookTitle, author, format: "EPUB", chapters: split };
      }
    }

    if (chapters.length === 0) {
      throw new Error("Không trích xuất được nội dung văn bản từ file EPUB này.");
    }

    return {
      title: bookTitle,
      author,
      format: "EPUB",
      chapters,
    };
  }

  // ==================== MOBI / PRC / AZW PARSER ====================
  function decompressPalmDoc(bytes) {
    const out = [];
    let i = 0;
    const len = bytes.length;

    while (i < len) {
      const c = bytes[i++];
      if (c === 0x00) {
        out.push(0x00);
      } else if (c >= 0x01 && c <= 0x08) {
        // Copy next c bytes literally
        for (let j = 0; j < c && i < len; j++) {
          out.push(bytes[i++]);
        }
      } else if (c >= 0x09 && c <= 0x7f) {
        out.push(c);
      } else if (c >= 0x80 && c <= 0xbf) {
        // Length-distance pair
        if (i >= len) break;
        const next = bytes[i++];
        const pair = ((c << 8) | next) & 0x3fff;
        const distance = pair >> 3;
        const length = (pair & 0x07) + 3;
        if (distance === 0 || distance > out.length) continue;
        for (let j = 0; j < length; j++) {
          out.push(out[out.length - distance]);
        }
      } else {
        // 0xC0 - 0xFF: space + (c ^ 0x80)
        out.push(0x20);
        out.push(c ^ 0x80);
      }
    }

    return new Uint8Array(out);
  }

  function getTrailingDataSize(recordBytes, extraDataFlags) {
    let size = 0;
    const len = recordBytes.length;

    // Bit 1..15: variable-length trailing entries
    for (let flag = extraDataFlags >> 1; flag > 0; flag >>= 1) {
      if (flag & 1) {
        // Backward-encoded variable-length integer
        let val = 0;
        let shift = 0;
        let idx = len - size - 1;
        while (idx >= 0) {
          const b = recordBytes[idx--];
          val |= (b & 0x7f) << shift;
          shift += 7;
          if (b & 0x80) break;
        }
        size += val;
      }
    }

    // Bit 0: multibyte character overlap
    if (extraDataFlags & 1) {
      const idx = len - size - 1;
      if (idx >= 0) {
        size += (recordBytes[idx] & 0x03) + 1;
      }
    }

    return Math.min(size, len);
  }

  async function parseMobi(arrayBuffer, filename) {
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);

    if (arrayBuffer.byteLength < 80) {
      throw new Error("File MOBI quá nhỏ hoặc bị hỏng.");
    }

    // PalmDB Header
    const rawDbName = new TextDecoder("latin1")
      .decode(bytes.slice(0, 32))
      .replace(/\0+$/, "")
      .trim();
    const numRecords = view.getUint16(76, false);

    if (numRecords < 2 || 78 + numRecords * 8 > arrayBuffer.byteLength) {
      throw new Error("Cấu trúc PalmDB của file MOBI không hợp lệ.");
    }

    const recordOffsets = [];
    for (let i = 0; i < numRecords; i++) {
      recordOffsets.push(view.getUint32(78 + i * 8, false));
    }

    const getRecordSlice = (idx) => {
      const start = recordOffsets[idx];
      const end =
        idx + 1 < numRecords ? recordOffsets[idx + 1] : arrayBuffer.byteLength;
      return bytes.slice(start, end);
    };

    // Record 0: PalmDOC + MOBI Header
    const rec0 = getRecordSlice(0);
    const rec0View = new DataView(rec0.buffer, rec0.byteOffset, rec0.byteLength);

    const compression = rec0View.getUint16(0, false);
    const textRecordCount = rec0View.getUint16(8, false);
    const encryptionType = rec0View.getUint16(12, false);

    if (encryptionType !== 0) {
      throw new Error(
        "File MOBI này có khóa bản quyền (DRM). Vui lòng gỡ DRM hoặc chuyển sang EPUB bằng Calibre trước."
      );
    }

    if (compression === 17480) {
      throw new Error(
        "File MOBI này dùng nén HUFF/CDIC chưa được hỗ trợ trực tiếp trên trình duyệt. Bạn có thể chuyển nhanh sang .EPUB bằng Calibre rồi tải lên lại."
      );
    }

    if (compression !== 1 && compression !== 2) {
      throw new Error(`Định dạng nén MOBI không được hỗ trợ (mã nén: ${compression}).`);
    }

    // MOBI header metadata
    let encoding = "utf-8";
    let bookTitle = rawDbName || stripExtension(filename);
    let author = "";
    let extraDataFlags = 0;

    const magic =
      rec0.length >= 20
        ? new TextDecoder("latin1").decode(rec0.slice(16, 20))
        : "";

    if (magic === "MOBI" && rec0.length >= 132) {
      const mobiHeaderLen = rec0View.getUint32(20, false);
      const textEncoding = rec0View.getUint32(28, false);
      encoding = textEncoding === 1252 ? "windows-1252" : "utf-8";

      const fullNameOffset = rec0View.getUint32(84, false);
      const fullNameLen = rec0View.getUint32(88, false);
      if (
        fullNameOffset > 0 &&
        fullNameLen > 0 &&
        fullNameOffset + fullNameLen <= rec0.length
      ) {
        const decodedTitle = new TextDecoder(encoding)
          .decode(rec0.slice(fullNameOffset, fullNameOffset + fullNameLen))
          .trim();
        if (decodedTitle) bookTitle = decodedTitle;
      }

      if (mobiHeaderLen >= 228 && rec0.length >= 244) {
        extraDataFlags = rec0View.getUint16(242, false);
      }

      // EXTH Header
      const exthFlags = rec0View.getUint32(128, false);
      if (exthFlags & 0x40) {
        const exthOffset = 16 + mobiHeaderLen;
        if (exthOffset + 12 <= rec0.length) {
          const exthMagic = new TextDecoder("latin1").decode(
            rec0.slice(exthOffset, exthOffset + 4)
          );
          if (exthMagic === "EXTH") {
            const exthCount = rec0View.getUint32(exthOffset + 8, false);
            let pos = exthOffset + 12;
            const decoder = new TextDecoder(encoding);

            for (let i = 0; i < exthCount && pos + 8 <= rec0.length; i++) {
              const rType = rec0View.getUint32(pos, false);
              const rLen = rec0View.getUint32(pos + 4, false);
              if (rLen < 8 || pos + rLen > rec0.length) break;
              const valBytes = rec0.slice(pos + 8, pos + rLen);
              if (rType === 503) {
                const t = decoder.decode(valBytes).trim();
                if (t) bookTitle = t;
              } else if (rType === 100 && !author) {
                author = decoder.decode(valBytes).trim();
              }
              pos += rLen;
            }
          }
        }
      }
    }

    // Decompress text records
    const chunks = [];
    let totalLen = 0;
    const maxRec = Math.min(textRecordCount, numRecords - 1);

    for (let i = 1; i <= maxRec; i++) {
      let rec = getRecordSlice(i);
      if (extraDataFlags) {
        const trail = getTrailingDataSize(rec, extraDataFlags);
        if (trail > 0) rec = rec.slice(0, rec.length - trail);
      }
      const decompressed =
        compression === 2 ? decompressPalmDoc(rec) : rec;
      chunks.push(decompressed);
      totalLen += decompressed.length;
    }

    const fullBytes = new Uint8Array(totalLen);
    let offset = 0;
    for (const chunk of chunks) {
      fullBytes.set(chunk, offset);
      offset += chunk.length;
    }

    const htmlContent = new TextDecoder(encoding, { fatal: false }).decode(
      fullBytes
    );

    // Split MOBI HTML into chapters
    const chapters = splitMobiHtmlIntoChapters(htmlContent, bookTitle);
    if (chapters.length === 0) {
      throw new Error("Không trích xuất được nội dung văn bản từ file MOBI này.");
    }

    return {
      title: bookTitle,
      author,
      format: "MOBI",
      chapters,
    };
  }

  function splitMobiHtmlIntoChapters(html, bookTitle) {
    // 1. Try splitting on <mbp:pagebreak .../>
    const pageBreakParts = html.split(/<mbp:pagebreak\b[^>]*\/?>/i);
    if (pageBreakParts.length >= 2) {
      const chapters = [];
      for (const part of pageBreakParts) {
        const text = htmlToPlainText(part);
        if (!text) continue;
        const firstLine = text.split("\n")[0].trim();
        const heading =
          extractHeadingFromHtml(part) ||
          (firstLine.length <= 100 ? firstLine : `Chương ${chapters.length + 1}`);
        chapters.push({
          title: heading,
          text,
          words: countWords(text),
        });
      }
      if (chapters.length >= 2) {
        return chapters;
      }
    }

    // 2. Fallback: convert to plain text & split by chapter headings
    const fullText = htmlToPlainText(html);
    return splitTextByChapterHeadings(fullText, bookTitle);
  }

  // ==================== TXT & HTML PARSERS ====================
  async function parseTxt(arrayBuffer, filename) {
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(arrayBuffer);
    } catch (_) {
      text = new TextDecoder("windows-1252").decode(arrayBuffer);
    }

    const bookTitle = stripExtension(filename);
    const chapters = splitTextByChapterHeadings(text, bookTitle);
    if (chapters.length === 0) {
      throw new Error("File TXT trống hoặc không có nội dung.");
    }

    return {
      title: bookTitle,
      author: "",
      format: "TXT",
      chapters,
    };
  }

  async function parseHtml(arrayBuffer, filename) {
    const html = new TextDecoder("utf-8").decode(arrayBuffer);
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    const docTitle = doc.querySelector("title")?.textContent?.trim();
    const bookTitle = docTitle || stripExtension(filename);
    const fullText = htmlToPlainText(html);
    const chapters = splitTextByChapterHeadings(fullText, bookTitle);

    if (chapters.length === 0) {
      throw new Error("File HTML không có nội dung văn bản.");
    }

    return {
      title: bookTitle,
      author: "",
      format: "HTML",
      chapters,
    };
  }

  // ==================== MAIN ENTRY ====================
  async function parseFile(file) {
    const ext = file.name.split(".").pop().toLowerCase();
    const arrayBuffer = await file.arrayBuffer();

    switch (ext) {
      case "epub":
        return parseEpub(arrayBuffer, file.name);
      case "mobi":
      case "prc":
      case "azw":
        return parseMobi(arrayBuffer, file.name);
      case "txt":
        return parseTxt(arrayBuffer, file.name);
      case "html":
      case "htm":
        return parseHtml(arrayBuffer, file.name);
      default:
        throw new Error(
          `Định dạng .${ext} chưa được hỗ trợ. Vui lòng chọn file .epub, .mobi, .prc, .txt hoặc .html.`
        );
    }
  }

  return { parseFile };
})();
