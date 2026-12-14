// Genera los íconos PNG de la PWA y del APK a partir de un SVG (pnpm iconos)
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const svg = (relleno = 0) =>
  Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${relleno ? 0 : 112}" fill="#4f46e5"/>
  <g transform="translate(256 256) scale(${relleno ? 0.62 : 0.8}) translate(-256 -256)">
    <rect x="116" y="116" width="280" height="280" rx="64" fill="none" stroke="#fff" stroke-width="36"/>
    <path d="M178 262 l56 56 l104 -120" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="388" cy="124" r="34" fill="#fbbf24"/>
  </g>
</svg>`);

const badge = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72">
  <path d="M18 37 l12 12 l24 -27" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`);

mkdirSync("public", { recursive: true });
await sharp(svg()).resize(192).png().toFile("public/icono-192.png");
await sharp(svg()).resize(512).png().toFile("public/icono-512.png");
await sharp(svg(1)).resize(512).png().toFile("public/icono-maskable-512.png");
await sharp(svg()).resize(180).png().toFile("public/apple-touch-icon.png");
await sharp(badge).resize(72).png().toFile("public/badge-72.png");
await sharp(svg(1))
  .resize(1024)
  .png()
  .toFile("recursos/icono.png")
  .catch(async () => {
    mkdirSync("recursos", { recursive: true });
    await sharp(svg(1)).resize(1024).png().toFile("recursos/icono.png");
  });
console.log("Íconos generados");
