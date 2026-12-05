import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { root } from './rust-env.mjs';

const brandDir = resolve(root, 'assets/brand');
const iconDir = resolve(root, 'apps/studio-tauri/icons');
const reportDir = resolve(root, 'reports/WP06');

await mkdir(iconDir, { recursive: true });
await mkdir(reportDir, { recursive: true });

const appIconSvg = await readFile(resolve(brandDir, 'audivren-app-icon.svg'), 'utf8');
const logoSvg = await readFile(resolve(brandDir, 'audivren-logo.svg'), 'utf8');
const logoMonoSvg = await readFile(resolve(brandDir, 'audivren-logo-mono.svg'), 'utf8');
const faviconSvg = await readFile(resolve(brandDir, 'audivren-favicon.svg'), 'utf8');

/** Packages PNG buffers into a standard multi-resolution Windows ICO binary. */
function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(entries.length, 4);

  let offset = 6 + entries.length * 16;
  const dir = Buffer.alloc(entries.length * 16);
  entries.forEach(({ size, data }, i) => {
    const pos = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, pos);
    dir.writeUInt8(size >= 256 ? 0 : size, pos + 1);
    dir.writeUInt8(0, pos + 2);
    dir.writeUInt8(0, pos + 3);
    dir.writeUInt16LE(1, pos + 4);
    dir.writeUInt16LE(32, pos + 6);
    dir.writeUInt32LE(data.length, pos + 8);
    dir.writeUInt32LE(offset, pos + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...entries.map((e) => e.data)]);
}

/** Packages PNG buffers into a standard Apple multi-resolution ICNS binary (macOS 10.7+ / Tauri 2 compatible). */
function buildIcns(entries) {
  const chunks = entries.map(({ type, data }) => {
    const header = Buffer.alloc(8);
    header.write(type, 0, 4, 'ascii');
    header.writeUInt32BE(8 + data.length, 4);
    return Buffer.concat([header, data]);
  });
  const total = 8 + chunks.reduce((sum, c) => sum + c.length, 0);
  const fileHeader = Buffer.alloc(8);
  fileHeader.write('icns', 0, 4, 'ascii');
  fileHeader.writeUInt32BE(total, 4);
  return Buffer.concat([fileHeader, ...chunks]);
}

/** Finder's 16/32 px 1× slots use planar RGB with a separate alpha mask. */
function smallIcnsEntries(pixels, size, rgbType, maskType) {
  const pixelCount = size * size;
  const rgb = [];
  for (let channel = 0; channel < 3; channel++) {
    // ICNS planar RGB accepts literal packets of up to 128 samples.
    for (let start = 0; start < pixelCount; start += 128) {
      const count = Math.min(128, pixelCount - start);
      const packet = Buffer.alloc(count + 1);
      packet[0] = count - 1;
      for (let i = 0; i < count; i++) packet[i + 1] = pixels[(start + i) * 4 + channel];
      rgb.push(packet);
    }
  }
  const alpha = Buffer.alloc(pixelCount);
  for (let i = 0; i < pixelCount; i++) alpha[i] = pixels[i * 4 + 3];
  return [{ type: rgbType, data: Buffer.concat(rgb) }, { type: maskType, data: alpha }];
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });

  async function renderSvgPng(svg, size) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<!doctype html><html><body style="margin:0;padding:0;width:${size}px;height:${size}px;background:transparent;overflow:hidden;display:grid;place-items:center;">
        <div style="width:${size}px;height:${size}px;">${svg.replace(/width="\d+"/, `width="${size}"`).replace(/height="\d+"/, `height="${size}"`)}</div>
      </body></html>`,
    );
    return await page.screenshot({ omitBackground: true, type: 'png' });
  }

  const sizesNeeded = [16, 32, 48, 64, 128, 256, 512, 1024];
  const pngBySize = new Map();
  for (const s of sizesNeeded) {
    pngBySize.set(s, await renderSvgPng(appIconSvg, s));
  }

  // Write Tauri PNGs
  await writeFile(resolve(iconDir, 'icon.png'), pngBySize.get(1024));
  await writeFile(resolve(iconDir, '32x32.png'), pngBySize.get(32));
  await writeFile(resolve(iconDir, '128x128.png'), pngBySize.get(128));
  await writeFile(resolve(iconDir, '128x128@2x.png'), pngBySize.get(256));

  // Write multi-resolution Windows ICO
  const ico = buildIco(
    [16, 32, 48, 64, 128, 256].map((size) => ({ size, data: pngBySize.get(size) })),
  );
  await writeFile(resolve(iconDir, 'icon.ico'), ico);

  async function readRgba(size) {
    return page.evaluate(async ({ size, data }) => {
      const image = new globalThis.Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not decode icon pixels');
      context.drawImage(image, 0, 0);
      return Array.from(context.getImageData(0, 0, size, size).data);
    }, { size, data: pngBySize.get(size).toString('base64') });
  }

  const [pixels16, pixels32] = await Promise.all([readRgba(16), readRgba(32)]);
  await writeFile(resolve(iconDir, 'icon.icns'), buildIcns([
    ...smallIcnsEntries(pixels16, 16, 'is32', 's8mk'),
    ...smallIcnsEntries(pixels32, 32, 'il32', 'l8mk'),
    { type: 'ic07', data: pngBySize.get(128) },
    { type: 'ic08', data: pngBySize.get(256) },
    { type: 'ic09', data: pngBySize.get(512) },
    { type: 'ic10', data: pngBySize.get(1024) },
    { type: 'ic11', data: pngBySize.get(32) },
    { type: 'ic12', data: pngBySize.get(64) },
    { type: 'ic13', data: pngBySize.get(256) },
    { type: 'ic14', data: pngBySize.get(512) },
  ]));

  // Render crisp Brand & App Icon preview sheet for visual inspection
  await page.setViewportSize({ width: 1200, height: 680 });
  const appIconDataUrl = `data:image/png;base64,${pngBySize.get(512).toString('base64')}`;
  await page.setContent(`<!doctype html>
  <html><body style="margin:0;padding:36px;background:#0a0d12;color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,sans-serif;display:flex;flex-direction:column;gap:28px;">
    <div style="display:flex;align-items:baseline;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:14px;">
      <div>
        <div style="font-size:20px;font-weight:700;letter-spacing:-0.4px;">Audivren Brand Identity & App Icon Sheet</div>
        <div style="font-size:12px;color:#94a3b8;margin-top:3px;">Solid Pure-White Equilateral Triangle with Carved 9-Capsule W Inside · Vector Logo + macOS / Windows Icons</div>
      </div>
      <div style="font-size:11px;color:#e2e8f0;font-family:monospace;">1024px · ICNS · ICO · SVG</div>
    </div>
    <div style="display:grid;grid-template-columns:1.1fr 1fr 1fr;gap:20px;flex:1;">
      <div style="background:radial-gradient(circle at 50% 35%, rgba(255,255,255,0.06), #0e1016);border:1px solid rgba(255,255,255,0.1);border-radius:20px;padding:24px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;">
        <img src="${appIconDataUrl}" width="260" height="260" style="display:block;" />
        <div style="display:flex;align-items:center;gap:14px;margin-top:6px;">
          <img src="${appIconDataUrl}" width="64" height="64" />
          <img src="${appIconDataUrl}" width="40" height="40" />
          <div style="width:24px;height:24px;">${faviconSvg}</div>
        </div>
        <div style="font-size:11px;color:#94a3b8;">Desktop App Icon & Browser Favicon (260 / 64 / 40 / 24px)</div>
      </div>
      <div style="background:#f8fafc;color:#0b0d12;border-radius:20px;padding:24px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;">
        <img src="${appIconDataUrl}" width="200" height="200" style="display:block;" />
        <div style="display:flex;align-items:center;gap:20px;">
          <div style="width:76px;height:76px;color:#0b0d12;">${logoMonoSvg}</div>
          <div style="width:40px;height:40px;color:#0b0d12;">${logoMonoSvg}</div>
          <div style="width:24px;height:24px;color:#0b0d12;">${logoMonoSvg}</div>
        </div>
        <div style="font-size:11px;color:#475569;">App Icon on Light & Inverted Monochrome Vector Mark</div>
      </div>
      <div style="background:#0d0f15;border:1px solid rgba(255,255,255,0.1);border-radius:20px;padding:24px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;">
        <div style="width:154px;height:154px;">${logoSvg}</div>
        <div style="display:flex;align-items:center;gap:12px;padding:10px 16px;border-radius:12px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);">
          <div style="width:30px;height:30px;">${logoSvg}</div>
          <div>
            <div style="font-size:17px;font-weight:700;letter-spacing:-0.5px;line-height:1.1;">Audivren</div>
            <div style="font-size:8px;letter-spacing:1.2px;color:#94a3b8;font-weight:650;">AUDIO MIDDLEWARE STUDIO</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:16px;">
          <div style="width:48px;height:48px;">${logoSvg}</div>
          <div style="width:32px;height:32px;">${logoSvg}</div>
          <div style="width:20px;height:20px;">${logoSvg}</div>
        </div>
        <div style="font-size:11px;color:#94a3b8;">Studio Topbar Lockup & Standalone Pure-White Mark</div>
      </div>
    </div>
  </body></html>`);
  await page.screenshot({ path: resolve(reportDir, 'brand-logo-preview.png'), type: 'png' });
} finally {
  await browser.close();
}

console.log('Generated brand icons: icon.png, 32x32.png, 128x128.png, 128x128@2x.png, icon.ico, icon.icns, and reports/WP06/brand-logo-preview.png');
