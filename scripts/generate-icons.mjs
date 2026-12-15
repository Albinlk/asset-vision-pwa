// Generates the PWA icons in public/icons and src/app/favicon.ico from one inline SVG.
// Run: node scripts/generate-icons.mjs (uses sharp, which is installed as a dependency of next).
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const outDir = new URL("../public/icons/", import.meta.url);

// Scan frame + tag glyph on the app's #09090b background. `inset` shrinks the glyph for maskable safe zones.
const svg = (inset) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#09090b"/>
  <g transform="translate(${inset} ${inset}) scale(${(512 - 2 * inset) / 512})"
     fill="none" stroke="#fafafa" stroke-width="28" stroke-linecap="round" stroke-linejoin="round">
    <path d="M112 176v-40a24 24 0 0 1 24-24h40M336 112h40a24 24 0 0 1 24 24v40M400 336v40a24 24 0 0 1-24 24h-40M176 400h-40a24 24 0 0 1-24-24v-40"/>
    <path d="M176 256l72-72h88v88l-72 72z" fill="#22c55e" stroke="#22c55e"/>
    <circle cx="300" cy="220" r="14" fill="#09090b" stroke="none"/>
  </g>
</svg>`;

const icons = [
  { file: "icon-192.png", size: 192, inset: 0 },
  { file: "icon-512.png", size: 512, inset: 0 },
  { file: "icon-maskable-512.png", size: 512, inset: 64 },
  { file: "apple-touch-icon.png", size: 180, inset: 24 },
];

await mkdir(outDir, { recursive: true });
for (const { file, size, inset } of icons) {
  await sharp(Buffer.from(svg(inset))).resize(size, size).png().toFile(fileURLToPath(new URL(file, outDir)));
  console.log(`wrote public/icons/${file}`);
}

// src/app/favicon.ico: an ICO container holding PNG images (supported by all current browsers).
const faviconSizes = [16, 32, 48];
const pngs = await Promise.all(
  faviconSizes.map((size) => sharp(Buffer.from(svg(0))).resize(size, size).png().toBuffer()),
);
const header = Buffer.alloc(6 + 16 * pngs.length);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(pngs.length, 4);
let offset = header.length;
pngs.forEach((png, i) => {
  const entry = 6 + 16 * i;
  header.writeUInt8(faviconSizes[i], entry); // width
  header.writeUInt8(faviconSizes[i], entry + 1); // height
  header.writeUInt16LE(1, entry + 4); // colour planes
  header.writeUInt16LE(32, entry + 6); // bits per pixel
  header.writeUInt32LE(png.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += png.length;
});
await writeFile(fileURLToPath(new URL("../src/app/favicon.ico", import.meta.url)), Buffer.concat([header, ...pngs]));
console.log("wrote src/app/favicon.ico");
