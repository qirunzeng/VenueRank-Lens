// Run with Node.js and sharp 0.35.6. The master SVG is the only image input.
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const svg = fs.readFileSync(path.join(__dirname, "icon.svg"));
const browser = path.resolve(__dirname, "../WebExtension/icons");
const mac = path.resolve(__dirname, "../Safari/App/Assets.xcassets/AppIcon.appiconset");

async function render(directory, size) {
  // Preserve the optical margin of traditional macOS .appiconset icons.
  const inset = directory === mac ? Math.round(size * 0.09) : 0;
  await sharp(svg, { density: 288 })
    .resize(size - inset * 2)
    .extend({ top: inset, left: inset, right: inset, bottom: inset, background: "#00000000" })
    .png({ compressionLevel: 9 })
    .toFile(path.join(directory, `icon-${size}.png`));
}

async function main() {
  for (const directory of [browser, mac]) {
    fs.mkdirSync(directory, { recursive: true });
    for (const size of [16, 32, 48, 64, 128, 256, 512, 1024]) await render(directory, size);
  }
  // The userscript and extension share a closed shadow root. Embed the book
  // there so a host page never has to request an extension file or a web URL.
  const file = path.resolve(__dirname, "../WebExtension/ui.js");
  const source = fs.readFileSync(file, "utf8");
  const rule = /--book-icon:url\("[^"]*"\)/;
  if (!rule.test(source)) throw new Error("Missing --book-icon in ui.js");
  const data = svg.toString("utf8").trim().replace(/>\s+</g, "><");
  fs.writeFileSync(file, source.replace(rule, `--book-icon:url("data:image/svg+xml,${encodeURIComponent(data)}")`));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
