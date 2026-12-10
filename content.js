// Injected on demand by background.js. Draws a selection overlay, then turns
// the selected area into an SVG and copies its markup to the clipboard.
(() => {
  // Re-injection (clicking the icon again) just starts a new selection.
  if (window.__areaToSvg) {
    window.__areaToSvg.start();
    return;
  }

  const DEFAULTS = {
    clipboard: "file", // file (.svg file via helper) | image (PNG) | svg (SVG markup as text)
    mode: "vector", // SVG kind: vector (real SVG text & shapes) | image (screenshot inside an SVG)
    format: "png", // png | webp | jpeg
    quality: 0.92, // for webp / jpeg
    resolution: "native", // native (device pixels, sharp on HiDPI) | 1x (CSS pixels, smaller)
    autoDownload: false, // also save a .svg file every time
  };

  const MIME = { png: "image/png", webp: "image/webp", jpeg: "image/jpeg" };

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .overlay {
      position: fixed; inset: 0; cursor: crosshair; pointer-events: auto;
      background: rgba(0, 0, 0, 0.28);
    }
    .overlay.dragging { background: transparent; }
    .box {
      position: fixed; display: none; pointer-events: none;
      border: 1px solid #fff; outline: 1px dashed #7c3aed; outline-offset: -1px;
      box-shadow: 0 0 0 100vmax rgba(0, 0, 0, 0.28);
    }
    .size {
      position: absolute; left: -1px; bottom: calc(100% + 4px); white-space: nowrap;
      font: 11px/1.4 system-ui, sans-serif; color: #fff;
      background: rgba(20, 20, 20, 0.85); padding: 2px 6px; border-radius: 4px;
    }
    .box.flip .size { bottom: auto; top: 4px; left: 4px; }
    .hint {
      position: fixed; top: 14px; left: 50%; transform: translateX(-50%);
      font: 13px/1.4 system-ui, sans-serif; color: #fff; pointer-events: none;
      background: rgba(20, 20, 20, 0.9); padding: 6px 12px; border-radius: 6px;
    }
    .toast {
      position: fixed; right: 16px; bottom: 16px; width: 340px; max-width: calc(100vw - 32px);
      display: flex; flex-direction: column; gap: 10px; pointer-events: auto;
      font: 13px/1.45 system-ui, sans-serif; color: #eee;
      background: #1f1f23; padding: 12px 14px; border-radius: 8px;
      border-left: 3px solid #7c3aed; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
    }
    .toast.error { border-left-color: #ef4444; }
    .toast b { color: #fff; font-weight: 600; }
    .toast .muted { color: #a1a1aa; font-size: 12px; }
    .row { display: flex; gap: 8px; justify-content: flex-end; }
    button {
      font: 12px/1 system-ui, sans-serif; color: #fff; cursor: pointer;
      background: #7c3aed; border: 0; border-radius: 5px; padding: 7px 10px;
    }
    button:hover { filter: brightness(1.12); }
    button.secondary { background: #3f3f46; }
  `;

  let host = null;
  let root = null;
  let selecting = false;
  let toastTimer = null;

  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement("area-to-svg");
    host.style.cssText =
      "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;";
    root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = CSS;
    root.appendChild(style);
    document.documentElement.appendChild(host);
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------------------------------------------------------------- selection

  function start() {
    if (selecting) return;
    selecting = true;
    ensureHost();
    hideToast();

    const overlay = el("div", "overlay");
    const box = el("div", "box");
    const size = el("div", "size");
    const hint = el("div", "hint", "Drag to select an area  ·  Esc to cancel");
    box.appendChild(size);
    root.append(overlay, box, hint);

    let sx = 0, sy = 0, rect = null, dragging = false;

    const onDown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      sx = e.clientX;
      sy = e.clientY;
      overlay.classList.add("dragging");
      hint.style.display = "none";
      update(e);
    };

    const update = (e) => {
      const x = Math.max(0, Math.min(sx, e.clientX));
      const y = Math.max(0, Math.min(sy, e.clientY));
      const x2 = Math.min(window.innerWidth, Math.max(sx, e.clientX));
      const y2 = Math.min(window.innerHeight, Math.max(sy, e.clientY));
      rect = { x, y, w: x2 - x, h: y2 - y };
      Object.assign(box.style, {
        display: "block",
        left: x + "px",
        top: y + "px",
        width: rect.w + "px",
        height: rect.h + "px",
      });
      box.classList.toggle("flip", y < 24);
      size.textContent = `${Math.round(rect.w)} × ${Math.round(rect.h)}`;
    };

    const onMove = (e) => {
      if (!dragging) return;
      e.preventDefault();
      update(e);
    };

    const onUp = (e) => {
      if (!dragging || e.button !== 0) return;
      e.preventDefault();
      finish(rect, e.shiftKey);
    };

    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finish(null);
      }
    };

    const onWheel = (e) => e.preventDefault(); // keep the page still while selecting
    const onContext = (e) => {
      e.preventDefault();
      finish(null);
    };

    overlay.addEventListener("mousedown", onDown);
    overlay.addEventListener("contextmenu", onContext);
    window.addEventListener("mousemove", onMove, true);
    window.addEventListener("mouseup", onUp, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("wheel", onWheel, { capture: true, passive: false });

    function finish(r, flipMode = false) {
      overlay.removeEventListener("mousedown", onDown);
      overlay.removeEventListener("contextmenu", onContext);
      window.removeEventListener("mousemove", onMove, true);
      window.removeEventListener("mouseup", onUp, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("wheel", onWheel, { capture: true });
      overlay.remove();
      box.remove();
      hint.remove();
      selecting = false;
      if (r && r.w >= 3 && r.h >= 3) run(r, flipMode);
    }
  }

  // ------------------------------------------------------------------ capture

  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Couldn't read the screenshot"));
      img.src = src;
    });
  }

  async function getOptions() {
    try {
      return { ...DEFAULTS, ...(await chrome.storage.sync.get(DEFAULTS)) };
    } catch {
      return { ...DEFAULTS };
    }
  }

  // Crop the full-viewport screenshot to `rect` (CSS px).
  function cropCanvas(img, rect, resolution) {
    // Screenshot pixels per CSS pixel (devicePixelRatio × page zoom).
    const s = img.naturalWidth / window.innerWidth;

    const sx = Math.max(0, Math.round(rect.x * s));
    const sy = Math.max(0, Math.round(rect.y * s));
    const sw = Math.min(img.naturalWidth - sx, Math.round(rect.w * s));
    const sh = Math.min(img.naturalHeight - sy, Math.round(rect.h * s));

    const out = resolution === "1x" ? 1 / s : 1;
    const cw = Math.max(1, Math.round(sw * out));
    const ch = Math.max(1, Math.round(sh * out));

    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);

    // Display size in CSS pixels, so it looks the same size as on the page.
    const W = Math.max(1, Math.round(sw / s));
    const H = Math.max(1, Math.round(sh / s));
    return { canvas, W, H };
  }

  // Screenshot-mode SVG: the cropped picture wrapped in an <svg>.
  function buildSvg(img, rect, opts) {
    const { canvas, W, H } = cropCanvas(img, rect, opts.resolution);
    const mime = MIME[opts.format] || MIME.png;
    const dataUrl = canvas.toDataURL(mime, Number(opts.quality) || DEFAULTS.quality);

    // Kept on a single line: Obsidian treats a blank line as the end of an
    // HTML block, and one line pastes cleanly into a note.
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" ` +
      `viewBox="0 0 ${W} ${H}" style="max-width:100%;height:auto">` +
      `<image width="${W}" height="${H}" href="${dataUrl}"/></svg>`;

    return { svg, W, H };
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through: page not focused, or clipboard API blocked */
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
      document.documentElement.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  // A real image on the clipboard: Obsidian (and most apps) paste it as a
  // picture, and Obsidian saves it as an attachment in the vault.
  async function copyImage(pngBlob) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
      return true;
    } catch (err) {
      console.warn("Area to SVG: couldn't copy image", err);
      return false;
    }
  }

  function download(svg) {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    const name =
      `area-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-` +
      `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.svg`;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.style.display = "none";
    document.documentElement.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function run(rect, flipMode) {
    try {
      // Let the overlay disappear from the screen before the screenshot.
      await nextFrame();
      await nextFrame();
      await new Promise((r) => setTimeout(r, 30));

      const [opts, resp] = await Promise.all([
        getOptions(),
        chrome.runtime.sendMessage({ type: "capture" }),
      ]);
      if (!resp || resp.error) throw new Error(resp?.error || "Screenshot failed");

      const img = await loadImage(resp.dataUrl);

      // The PNG that goes on the clipboard.
      const crop = cropCanvas(img, rect, opts.resolution);
      const png = await new Promise((r) => crop.canvas.toBlob(r, "image/png"));

      // The SVG, for "Download .svg" / "Copy SVG code".
      let mode = opts.mode === "image" ? "image" : "vector";
      if (flipMode) mode = mode === "vector" ? "image" : "vector";
      let result = null;
      if (mode === "vector") {
        try {
          result = window.__areaToSvgVector(rect, img, img.naturalWidth / window.innerWidth);
        } catch (err) {
          console.warn("Area to SVG: vector mode failed, using screenshot", err);
        }
      }
      result ||= buildSvg(img, rect, opts);

      const cap = { svg: result.svg, png, W: crop.W, H: crop.H, pw: crop.canvas.width, ph: crop.canvas.height };
      if (opts.clipboard === "file") {
        const r = await chrome.runtime.sendMessage({ type: "copySvgFile", svg: cap.svg, name: document.title });
        if (r?.ok) {
          cap.copied = true;
          cap.what = "file";
          cap.file = r.file;
        } else {
          // Helper missing or failed: a PNG still pastes as a picture.
          cap.helperError = r?.missing ? "missing" : r?.error || "unknown error";
          cap.copied = await copyImage(png);
          cap.what = "image";
        }
      } else {
        cap.copied = opts.clipboard === "svg" ? await copyText(cap.svg) : await copyImage(png);
        cap.what = opts.clipboard === "svg" ? "svg" : "image";
      }
      if (opts.autoDownload) download(cap.svg);
      showResult(cap);
    } catch (err) {
      showToast({ error: true, title: "Couldn't capture that area", detail: String(err?.message || err) });
    }
  }

  // -------------------------------------------------------------------- toast

  function hideToast() {
    clearTimeout(toastTimer);
    root?.querySelectorAll(".toast").forEach((t) => t.remove());
  }

  function showToast({ error = false, title, detail, buttons = [], sticky = false }) {
    ensureHost();
    hideToast();
    const t = el("div", "toast" + (error ? " error" : ""));
    const msg = el("div");
    msg.appendChild(el("b", null, title));
    if (detail) {
      msg.appendChild(document.createElement("br"));
      msg.appendChild(el("span", "muted", detail));
    }
    t.appendChild(msg);

    const row = el("div", "row");
    for (const b of buttons) {
      const btn = el("button", b.secondary ? "secondary" : "", b.label);
      btn.addEventListener("click", b.onClick);
      row.appendChild(btn);
    }
    const close = el("button", "secondary", "Close");
    close.addEventListener("click", hideToast);
    row.appendChild(close);
    t.appendChild(row);
    root.appendChild(t);

    if (!sticky) {
      const arm = () => (toastTimer = setTimeout(hideToast, 6000));
      t.addEventListener("mouseenter", () => clearTimeout(toastTimer));
      t.addEventListener("mouseleave", arm);
      arm();
    }
  }

  function showResult(cap) {
    const { svg, png, pw, ph, copied, what } = cap;
    const dl = { label: "Download .svg", secondary: true, onClick: () => download(svg) };
    // Button clicks are fresh user gestures, so copying works from them even
    // if the automatic copy was blocked.
    const copyImg = {
      label: "Copy image",
      secondary: what === "image" && copied,
      onClick: async () => {
        if (await copyImage(png)) showResult({ ...cap, copied: true, what: "image" });
      },
    };
    const copySvg = {
      label: "Copy SVG code",
      secondary: true,
      onClick: async () => {
        if (await copyText(svg)) showResult({ ...cap, copied: true, what: "svg" });
      },
    };

    if (!copied) {
      showToast({
        error: true,
        title: "Ready, but the clipboard was blocked",
        detail: "Click Copy image, then paste into Obsidian.",
        buttons: [{ ...copyImg, secondary: false }, dl],
        sticky: true,
      });
      return;
    }
    if (what === "file") {
      showToast({
        title: "SVG copied — paste it into Obsidian",
        detail: cap.file,
        buttons: [{ ...copyImg, label: "Copy as PNG instead", secondary: true }, dl],
      });
    } else if (what === "image") {
      const why =
        cap.helperError === "missing"
          ? "SVG helper isn't installed (see README), so this is a PNG."
          : cap.helperError
            ? `SVG helper failed (${cap.helperError}), so this is a PNG.`
            : `${pw} × ${ph} px PNG. Need vector? Download the .svg.`;
      showToast({
        title: "Image copied — paste it into Obsidian",
        detail: why,
        buttons: [copySvg, dl],
        sticky: !!cap.helperError,
      });
    } else {
      showToast({
        title: "SVG code copied",
        detail: "Pastes into a note as inline SVG markup.",
        buttons: [copyImg, dl],
      });
    }
  }

  window.__areaToSvg = { start, buildSvg };
  start();
})();
