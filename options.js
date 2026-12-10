const DEFAULTS = { clipboard: "file", mode: "vector", format: "png", quality: 0.92, resolution: "native", autoDownload: false };
const $ = (id) => document.getElementById(id);

function showQuality() {
  $("qval").textContent = Math.round($("quality").value * 100) + "%";
}

let savedTimer;
async function save() {
  await chrome.storage.sync.set({
    clipboard: $("clipboard").value,
    mode: $("mode").value,
    format: $("format").value,
    quality: Number($("quality").value),
    resolution: $("resolution").value,
    autoDownload: $("autoDownload").checked,
  });
  $("saved").textContent = "Saved";
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => ($("saved").textContent = ""), 1200);
}

chrome.storage.sync.get(DEFAULTS).then((o) => {
  $("clipboard").value = o.clipboard;
  $("mode").value = o.mode;
  $("format").value = o.format;
  $("quality").value = o.quality;
  $("resolution").value = o.resolution;
  $("autoDownload").checked = o.autoDownload;
  showQuality();
});

for (const id of ["clipboard", "mode", "format", "resolution", "autoDownload"]) $(id).addEventListener("change", save);
$("quality").addEventListener("input", showQuality);
$("quality").addEventListener("change", save);
