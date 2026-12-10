// Vector mode: rebuilds the selected area from the live page as native SVG —
// text becomes <text>/<tspan>, backgrounds and borders become <rect>, inline
// SVG icons are copied as-is. Only replaced content that has no vector form
// (photos, canvas, video, iframes, form fields) is cropped from the screenshot.
//
// Uses only plain SVG elements (no <foreignObject>), so Obsidian keeps it when
// the markup is pasted straight into a note.
(() => {
  const RASTER_TAGS = new Set(["IMG", "CANVAS", "VIDEO", "IFRAME", "EMBED", "OBJECT", "INPUT", "TEXTAREA", "SELECT"]);
  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "AREA-TO-SVG", "LINK", "META"]);

  const esc = (s) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const n = (v) => Math.round(v * 100) / 100; // keep the markup short

  function isTransparent(c) {
    if (!c || c === "transparent") return true;
    return /,\s*0(\.0+)?\s*\)$/.test(c) || /\/\s*0(\.0+)?\s*\)$/.test(c);
  }

  // Composed "contains" that walks out of shadow roots.
  function containsComposed(a, b) {
    for (let x = b; x; x = x.parentNode || x.host) if (x === a) return true;
    return false;
  }

  // Font ascent/descent, so we can put the baseline where the browser does.
  const metricsCache = new Map();
  const mctx = document.createElement("canvas").getContext("2d");
  function fontMetrics(cs) {
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    let m = metricsCache.get(font);
    if (!m) {
      mctx.font = font;
      const t = mctx.measureText("Hg");
      const size = parseFloat(cs.fontSize) || 16;
      m = {
        asc: t.fontBoundingBoxAscent ?? size * 0.8,
        desc: t.fontBoundingBoxDescent ?? size * 0.2,
      };
      metricsCache.set(font, m);
    }
    return m;
  }

  function applyTransform(text, tt) {
    if (tt === "uppercase") return text.toUpperCase();
    if (tt === "lowercase") return text.toLowerCase();
    if (tt === "capitalize") return text.replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase());
    return text;
  }

  function buildVectorSvg(sel, img, scale) {
    const L = sel.x, T = sel.y, R = sel.x + sel.w, B = sel.y + sel.h;
    const hits = (r) => r.width > 0 && r.height > 0 && r.right > L && r.left < R && r.bottom > T && r.top < B;

    const base = []; // normal flow
    const top = []; // fixed / sticky / z-indexed layers, painted last
    const range = document.createRange();

    // Is the point covered by something opaque that isn't `el` or its ancestors?
    function visibleAt(x, y, el) {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return true;
      for (const e of document.elementsFromPoint(x, y)) {
        if (e === el || containsComposed(e, el)) return true;
        if (containsComposed(el, e)) continue; // a child of ours (e.g. inline span)
        if (RASTER_TAGS.has(e.tagName)) return false;
        if (!isTransparent(getComputedStyle(e).backgroundColor)) return false;
      }
      return true;
    }

    function cropImage(r, out) {
      const x1 = Math.max(r.left, L), y1 = Math.max(r.top, T);
      const x2 = Math.min(r.right, R), y2 = Math.min(r.bottom, B);
      if (x2 - x1 < 1 || y2 - y1 < 1) return;
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round((x2 - x1) * scale));
      c.height = Math.max(1, Math.round((y2 - y1) * scale));
      c.getContext("2d").drawImage(
        img, Math.round(x1 * scale), Math.round(y1 * scale), c.width, c.height, 0, 0, c.width, c.height
      );
      out.push(
        `<image x="${n(x1)}" y="${n(y1)}" width="${n(x2 - x1)}" height="${n(y2 - y1)}" ` +
          `preserveAspectRatio="none" href="${c.toDataURL("image/png")}"/>`
      );
    }

    function radius(cs, r) {
      const v = cs.borderTopLeftRadius;
      let px = parseFloat(v) || 0;
      if (v.endsWith("%")) px = (px / 100) * r.width;
      return Math.min(px, r.width / 2, r.height / 2);
    }

    function dash(style, w) {
      if (style === "dashed") return ` stroke-dasharray="${n(w * 3)} ${n(w * 2)}"`;
      if (style === "dotted") return ` stroke-dasharray="${n(w)} ${n(w)}"`;
      return "";
    }

    function emitBox(cs, r, out) {
      const rx = radius(cs, r);
      const rxAttr = rx > 0 ? ` rx="${n(rx)}"` : "";
      if (!isTransparent(cs.backgroundColor)) {
        out.push(
          `<rect x="${n(r.left)}" y="${n(r.top)}" width="${n(r.width)}" height="${n(r.height)}"${rxAttr} fill="${cs.backgroundColor}"/>`
        );
      }
      const sides = ["Top", "Right", "Bottom", "Left"].map((s) => ({
        w: parseFloat(cs[`border${s}Width`]) || 0,
        c: cs[`border${s}Color`],
        st: cs[`border${s}Style`],
      }));
      const shown = (s) => s.w > 0 && s.st !== "none" && s.st !== "hidden" && !isTransparent(s.c);
      if (!sides.some(shown)) return;
      const same = sides.every((s) => s.w === sides[0].w && s.c === sides[0].c && s.st === sides[0].st);
      if (same) {
        const { w, c, st } = sides[0];
        out.push(
          `<rect x="${n(r.left + w / 2)}" y="${n(r.top + w / 2)}" width="${n(r.width - w)}" height="${n(r.height - w)}"` +
            `${rx > 0 ? ` rx="${n(Math.max(0, rx - w / 2))}"` : ""} fill="none" stroke="${c}" stroke-width="${n(w)}"${dash(st, w)}/>`
        );
        return;
      }
      const [t, rt, b, l] = sides;
      const line = (s, x, y, w, h) => shown(s) && out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${s.c}"/>`);
      line(t, r.left, r.top, r.width, t.w);
      line(b, r.left, r.bottom - b.w, r.width, b.w);
      line(l, r.left, r.top, l.w, r.height);
      line(rt, r.right - rt.w, r.top, rt.w, r.height);
    }

    // Copy an inline <svg> icon, baking in the styles that came from page CSS.
    function emitInlineSvg(el, cs, r, out) {
      const clone = el.cloneNode(true);
      const src = [el, ...el.querySelectorAll("*")];
      const dst = [clone, ...clone.querySelectorAll("*")];
      src.forEach((s, i) => {
        const c = getComputedStyle(s);
        const d = dst[i];
        const st = [`fill:${c.fill}`, `stroke:${c.stroke}`, `color:${c.color}`];
        if (c.strokeWidth) st.push(`stroke-width:${c.strokeWidth}`);
        if (c.opacity !== "1") st.push(`opacity:${c.opacity}`);
        if (c.display === "none") st.push("display:none");
        d.setAttribute("style", st.join(";"));
        d.removeAttribute("class");
      });
      clone.setAttribute("x", n(r.left));
      clone.setAttribute("y", n(r.top));
      clone.setAttribute("width", n(r.width));
      clone.setAttribute("height", n(r.height));
      clone.removeAttribute("id");
      out.push(new XMLSerializer().serializeToString(clone).replace(/\s*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, ""));
    }

    function emitText(node, out) {
      const parent = node.parentElement;
      if (!parent || !node.data.trim()) return;
      const cs = getComputedStyle(parent);
      if (cs.visibility !== "visible") return;
      range.selectNodeContents(node);
      if (!hits(range.getBoundingClientRect())) return;

      let fill = cs.webkitTextFillColor || cs.color;
      if (isTransparent(fill)) fill = cs.color;
      if (isTransparent(fill)) return; // e.g. gradient-clipped text: no vector equivalent

      // Split into words; each gets its exact on-screen x, so justification,
      // pre-formatted spacing and line wrapping all come out right.
      const pieces = [];
      const data = node.data;
      const re = /\S+/g;
      let m;
      while ((m = re.exec(data))) {
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        const rects = range.getClientRects();
        if (rects.length === 1) {
          const r = rects[0];
          pieces.push({ x: r.left, top: r.top, h: r.height, right: r.right, bottom: r.bottom, text: m[0] });
        } else if (rects.length > 1) {
          // Word broken across lines (or CJK text with no spaces): go per character.
          let off = m.index;
          for (const ch of m[0]) {
            range.setStart(node, off);
            range.setEnd(node, off + ch.length);
            off += ch.length;
            const r = range.getClientRects()[0];
            if (!r || !r.width) continue;
            const p = pieces[pieces.length - 1];
            if (p && Math.abs(p.top - r.top) < 1 && Math.abs(p.right - r.left) < 1.5 && p.idx === m.index) {
              p.text += ch;
              p.right = r.right;
            } else {
              pieces.push({ x: r.left, top: r.top, h: r.height, right: r.right, bottom: r.bottom, text: ch, idx: m.index });
            }
          }
        }
      }

      const visible = pieces.filter(
        (p) => hits({ left: p.x, top: p.top, right: p.right, bottom: p.bottom, width: p.right - p.x, height: p.h }) &&
          visibleAt((p.x + p.right) / 2, p.top + p.h / 2, parent)
      );
      if (!visible.length) return;

      const { asc, desc } = fontMetrics(cs);
      const size = parseFloat(cs.fontSize) || 16;
      const family = cs.fontFamily.replace(/"/g, "'");
      const ls = cs.letterSpacing !== "normal" && parseFloat(cs.letterSpacing) ? ` letter-spacing="${cs.letterSpacing}"` : "";
      const weight = cs.fontWeight !== "400" ? ` font-weight="${cs.fontWeight}"` : "";
      const italic = cs.fontStyle !== "normal" ? ` font-style="${cs.fontStyle}"` : "";
      const op = parseFloat(cs.opacity) < 1 ? ` opacity="${cs.opacity}"` : "";
      const deco = cs.textDecorationLine || "";
      const decoColor = isTransparent(cs.textDecorationColor) ? fill : cs.textDecorationColor;
      const thick = Math.max(1, size / 14);

      let spans = "";
      let lines = "";
      visible.forEach((p, i) => {
        const baseline = p.top + (p.h - (asc + desc)) / 2 + asc;
        spans += `<tspan x="${n(p.x)}" y="${n(baseline)}">${esc(applyTransform(p.text, cs.textTransform))} </tspan>`;
        // Decorations run on through the space to the next word on the same line.
        const next = visible[i + 1];
        const w = (next && Math.abs(next.top - p.top) < 1 && next.x > p.x ? next.x : p.right) - p.x;
        if (deco.includes("underline"))
          lines += `<rect x="${n(p.x)}" y="${n(baseline + size * 0.12)}" width="${n(w)}" height="${n(thick)}" fill="${decoColor}"/>`;
        if (deco.includes("line-through"))
          lines += `<rect x="${n(p.x)}" y="${n(baseline - size * 0.3)}" width="${n(w)}" height="${n(thick)}" fill="${decoColor}"/>`;
      });
      out.push(
        `<text font-family="${esc(family)}" font-size="${n(size)}"${weight}${italic}${ls}${op} fill="${fill}">${spans}</text>` + lines
      );
    }

    function walk(parent, out) {
      const kids = parent.shadowRoot ? [...parent.shadowRoot.childNodes, ...parent.childNodes] : parent.childNodes;
      for (const node of kids) {
        if (node.nodeType === Node.TEXT_NODE) {
          emitText(node, out);
          continue;
        }
        if (node.nodeType !== Node.ELEMENT_NODE || SKIP_TAGS.has(node.tagName)) continue;
        const cs = getComputedStyle(node);
        if (cs.display === "none" || parseFloat(cs.opacity) === 0) continue;

        // Elements that sit above normal flow go to the top layer.
        const pos = cs.position;
        const layered = pos === "fixed" || pos === "sticky" || (pos !== "static" && parseInt(cs.zIndex) > 0);
        const target = layered ? top : out;

        const r = node.getBoundingClientRect();
        const clips = cs.overflow !== "visible" && cs.overflow !== "";
        if (clips && !hits(r)) continue;

        if (node.tagName.toLowerCase() === "svg") {
          if (hits(r) && cs.visibility === "visible") emitInlineSvg(node, cs, r, target);
          continue;
        }
        // Typeset math (MathML, MathJax, KaTeX) relies on special fonts and
        // stacked layout that per-word text can't reproduce: keep it as a picture.
        const isMath =
          node.localName === "math" ||
          node.localName === "mjx-container" ||
          node.classList.contains("katex") ||
          node.classList.contains("MathJax");
        if (RASTER_TAGS.has(node.tagName) || isMath) {
          if (hits(r) && cs.visibility === "visible") cropImage(r, target);
          continue;
        }
        if (hits(r) && cs.visibility === "visible") {
          // Background images/gradients have no simple vector form: crop them
          // only when the element has no text of its own over them.
          if (cs.backgroundImage !== "none" && !node.textContent.trim()) cropImage(r, target);
          else emitBox(cs, r, target);
        }
        walk(node, target);
      }
    }

    // Page background first, so the SVG isn't see-through in dark themes.
    let pageBg = getComputedStyle(document.body).backgroundColor;
    if (isTransparent(pageBg)) pageBg = getComputedStyle(document.documentElement).backgroundColor;
    if (isTransparent(pageBg)) pageBg = "#ffffff";
    base.push(`<rect x="${n(L)}" y="${n(T)}" width="${n(sel.w)}" height="${n(sel.h)}" fill="${pageBg}"/>`);

    walk(document.body, base);

    const W = Math.max(1, Math.round(sel.w));
    const H = Math.max(1, Math.round(sel.h));
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${n(L)} ${n(T)} ${n(sel.w)} ${n(sel.h)}" ` +
      `style="max-width:100%;height:auto">${base.join("")}${top.join("")}</svg>`;
    return { svg, W, H };
  }

  window.__areaToSvgVector = buildVectorSvg;
})();
