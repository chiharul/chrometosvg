"""Native messaging helper for the Area to SVG extension.

Chrome starts this script and sends it one message: {"svg": "...", "name": "..."}.
It saves the SVG to ../captures and puts that *file* on the Windows clipboard
(CF_HDROP), the same way svg_bg.py does, so Ctrl+V in Obsidian pastes it as
an .svg attachment.
"""
import ctypes
import json
import re
import struct
import sys
import time
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "captures"
KEEP = 50  # Obsidian copies pasted files into the vault, so old ones can go.


def read_message():
    raw = sys.stdin.buffer.read(4)
    if len(raw) < 4:
        return None
    (n,) = struct.unpack("<I", raw)
    return json.loads(sys.stdin.buffer.read(n).decode("utf-8"))


def send_message(obj):
    data = json.dumps(obj).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("<I", len(data)) + data)
    sys.stdout.buffer.flush()


def copy_file_to_clipboard(path):
    k = ctypes.windll.kernel32
    u = ctypes.windll.user32
    k.GlobalAlloc.restype = ctypes.c_void_p
    k.GlobalAlloc.argtypes = [ctypes.c_uint, ctypes.c_size_t]
    k.GlobalLock.restype = ctypes.c_void_p
    k.GlobalLock.argtypes = [ctypes.c_void_p]
    k.GlobalUnlock.argtypes = [ctypes.c_void_p]
    u.OpenClipboard.argtypes = [ctypes.c_void_p]
    u.SetClipboardData.restype = ctypes.c_void_p
    u.SetClipboardData.argtypes = [ctypes.c_uint, ctypes.c_void_p]
    u.RegisterClipboardFormatW.argtypes = [ctypes.c_wchar_p]

    def mem(data):
        h = k.GlobalAlloc(2, len(data))  # GMEM_MOVEABLE
        ctypes.memmove(k.GlobalLock(h), data, len(data))
        k.GlobalUnlock(h)
        return h

    # DROPFILES header (pFiles=20, fWide=1) followed by a double-NUL-terminated path list.
    drop = struct.pack("<IiiII", 20, 0, 0, 0, 1) + (str(path) + "\0\0").encode("utf-16-le")
    effect = struct.pack("<I", 1)  # DROPEFFECT_COPY

    for _ in range(20):  # another app may be holding the clipboard for a moment
        if u.OpenClipboard(None):
            break
        time.sleep(0.05)
    else:
        raise RuntimeError("Could not open the clipboard")
    try:
        u.EmptyClipboard()
        if not u.SetClipboardData(15, mem(drop)):  # CF_HDROP
            raise RuntimeError("Could not put the file on the clipboard")
        u.SetClipboardData(u.RegisterClipboardFormatW("Preferred DropEffect"), mem(effect))
    finally:
        u.CloseClipboard()


def safe_name(name):
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', " ", name or "").strip(" .")
    name = re.sub(r"\s+", " ", name)[:60].strip(" .")
    return name or "capture"


def prune():
    files = sorted(OUT.glob("*.svg"), key=lambda p: p.stat().st_mtime, reverse=True)
    for old in files[KEEP:]:
        try:
            old.unlink()
        except OSError:
            pass


def main():
    msg = read_message()
    if msg is None:
        return
    try:
        if msg.get("type") == "ping":
            send_message({"ok": True})
            return
        svg = msg["svg"]
        OUT.mkdir(exist_ok=True)
        stamp = time.strftime("%Y-%m-%d %H%M%S")
        path = OUT / f"{safe_name(msg.get('name'))} {stamp}.svg"
        path.write_text(svg, encoding="utf-8")
        copy_file_to_clipboard(path.resolve())
        prune()
        send_message({"ok": True, "path": str(path), "file": path.name})
    except Exception as err:  # report back to the extension instead of dying silently
        send_message({"ok": False, "error": str(err)})


if __name__ == "__main__":
    main()
