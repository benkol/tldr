// Renders scripts/logo.svg into the extension icons and website favicons.
import { mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const svg = path.join(root, 'scripts', 'logo.svg');
const extIcons = path.join(root, 'extension', 'public', 'icons');
const webPublic = path.join(root, 'web', 'public');

await mkdir(extIcons, { recursive: true });
await mkdir(webPublic, { recursive: true });

for (const size of [16, 32, 48, 128]) {
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(path.join(extIcons, `${size}.png`));
}
await sharp(svg, { density: 384 }).resize(180, 180).png().toFile(path.join(webPublic, 'apple-touch-icon.png'));
await sharp(svg, { density: 384 }).resize(512, 512).png().toFile(path.join(webPublic, 'logo-512.png'));
await copyFile(svg, path.join(webPublic, 'favicon.svg'));
console.log('icons written');
