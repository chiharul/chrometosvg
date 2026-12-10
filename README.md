# Area to SVG

A Chrome extension that lets you drag a box over any part of a web page and copies it as an SVG you can paste straight into an Obsidian note.

## Install

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this folder (`chrometosvg`).
4. Optional: pin the icon from the puzzle-piece menu.

After editing any file, click the reload ↻ button on the extension's card.

### SVG helper (for pasting .svg files)

Chrome can't put a *file* on the clipboard by itself, so a small Python helper does it, the same way `svg_bg.py` does. Install it once (needs Python 3 on PATH):

```powershell
powershell -ExecutionPolicy Bypass -File helper\install.ps1
```

This writes one registry key for your user (`HKCU\Software\Google\Chrome\NativeMessagingHosts\com.areatosvg.clipboard`) so Chrome can find the helper. Then **remove the extension and Load unpacked again**, so it picks up its fixed ID (`bgjmbpnknocgobcjgobfnkammfjihdgo`), which the helper only talks to. `helper\uninstall.ps1` undoes all of it.

Without the helper, captures still work, but you get a PNG instead of an SVG.

## Use

1. Click the toolbar icon, or press **Alt+Shift+S**. You can change the shortcut at `chrome://extensions/shortcuts`.
2. Drag over the area you want. **Esc** or right-click cancels.
3. The area is now on your clipboard as an **.svg file**. Press **Ctrl+V** in an Obsidian note and Obsidian saves it as an attachment (`![[Page title 2026-12-10 041613.svg]]`).

The file is saved in `captures\` first (only the newest 50 are kept, since Obsidian makes its own copy). The toast that appears also has **Copy as PNG instead**, **Download .svg** and **Copy SVG code** buttons. **Copy to clipboard as** in Options (right-click the icon, then **Options**) changes the default.

## The downloaded SVG

**Vector (default).** Rebuilds the area from the page itself:

- Text becomes real SVG `<text>`, using the page's font, size, weight, color, italics and underlines. Every word sits at its exact on-screen position.
- Backgrounds and borders become `<rect>`s, with rounded corners.
- Inline SVG icons are copied as vectors.
- Photos, canvas, video, iframes, form fields and typeset math (MathML, MathJax, KaTeX) are cropped from a screenshot and embedded, since they have no faithful vector form.

The output is small, sharp at any zoom, and the text is real text.

**Screenshot.** A pixel-perfect picture of the area wrapped in an SVG. Use it when vector mode gets a page wrong.

Hold **Shift** when you let go of the mouse to get the other kind for that one capture. Change the default in Options.

## Vector mode limits

- **Fonts aren't embedded.** The SVG names the page's fonts (e.g. `Georgia, serif`). If a site uses a web font you don't have installed, Obsidian shows the next font in the list. Positions stay right, but the lettering can look a bit different.
- **Not drawn:** shadows, gradients behind text, CSS transforms/rotation, `::before`/`::after` content (some icon fonts, custom bullets), list bullets and numbers.
- **Stacking:** fixed or sticky headers and raised layers are drawn on top. Other complex overlaps can come out in the wrong order.
- **Visible area only.** Scroll first if you need something further down.

## Other notes

- The copied PNG uses your screen's full resolution, so on a scaled display (e.g. 150%) it shows up larger in Obsidian than it was on the page. Set **Resolution** to 1× in Options for page-sized images, or resize in Obsidian with `![[image.png|400]]`.
- SVG code is written on one line, because Obsidian ends an HTML block at a blank line.
- Chrome blocks extensions on `chrome://` pages and the Chrome Web Store. The icon shows a red ✕ there.
