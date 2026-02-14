/**
 * Generate PNG icons for Chrome extension
 * Run: node generate-icons.js
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function createIconPNG(size) {
  const width = size;
  const height = size;
  
  // Create RGBA pixel data
  const pixels = Buffer.alloc(width * height * 4);
  
  // Draw rounded rectangle background with gradient
  const radius = Math.floor(size * 0.15);
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      
      // Check if inside rounded rectangle
      const inRect = isInRoundedRect(x, y, width, height, radius);
      
      if (inRect) {
        // Gradient from #4f46e5 to #7c3aed
        const t = (x + y) / (width + height);
        pixels[idx] = Math.round(79 + (124 - 79) * t);     // R
        pixels[idx + 1] = Math.round(70 + (58 - 70) * t);  // G
        pixels[idx + 2] = Math.round(229 + (237 - 229) * t); // B
        pixels[idx + 3] = 255; // A
      }
    }
  }
  
  // Draw translation symbol (white)
  const s = size / 128;
  
  // "A" character on left
  drawThickLine(pixels, width, height, 28*s, 75*s, 48*s, 35*s, 255, 255, 255, Math.max(2, 5*s));
  drawThickLine(pixels, width, height, 48*s, 35*s, 68*s, 75*s, 255, 255, 255, Math.max(2, 5*s));
  drawThickLine(pixels, width, height, 36*s, 60*s, 60*s, 60*s, 255, 255, 255, Math.max(2, 4*s));
  
  // Text lines on right
  drawThickLine(pixels, width, height, 60*s, 45*s, 100*s, 45*s, 255, 255, 255, Math.max(2, 4*s));
  drawThickLine(pixels, width, height, 60*s, 60*s, 100*s, 60*s, 255, 255, 255, Math.max(2, 4*s));
  drawThickLine(pixels, width, height, 60*s, 75*s, 85*s, 75*s, 255, 255, 255, Math.max(2, 4*s));
  
  // Arrow at bottom
  drawThickLine(pixels, width, height, 40*s, 95*s, 88*s, 95*s, 255, 255, 255, Math.max(2, 3*s));
  drawThickLine(pixels, width, height, 76*s, 87*s, 88*s, 95*s, 255, 255, 255, Math.max(2, 3*s));
  drawThickLine(pixels, width, height, 76*s, 103*s, 88*s, 95*s, 255, 255, 255, Math.max(2, 3*s));
  
  return encodePNG(width, height, pixels);
}

function isInRoundedRect(x, y, w, h, r) {
  if (x < r && y < r) return (x-r)*(x-r) + (y-r)*(y-r) <= r*r;
  if (x >= w-r && y < r) return (x-(w-r))*(x-(w-r)) + (y-r)*(y-r) <= r*r;
  if (x < r && y >= h-r) return (x-r)*(x-r) + (y-(h-r))*(y-(h-r)) <= r*r;
  if (x >= w-r && y >= h-r) return (x-(w-r))*(x-(w-r)) + (y-(h-r))*(y-(h-r)) <= r*r;
  return x >= 0 && x < w && y >= 0 && y < h;
}

function drawThickLine(pixels, w, h, x1, y1, x2, y2, r, g, b, thickness) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.sqrt(dx*dx + dy*dy);
  const steps = Math.max(1, Math.ceil(len * 2));
  
  for (let i = 0; i <= steps; i++) {
    const cx = x1 + dx * i / steps;
    const cy = y1 + dy * i / steps;
    
    for (let py = Math.floor(cy - thickness); py <= Math.ceil(cy + thickness); py++) {
      for (let px = Math.floor(cx - thickness); px <= Math.ceil(cx + thickness); px++) {
        if (px >= 0 && px < w && py >= 0 && py < h) {
          const dist = Math.sqrt((px-cx)*(px-cx) + (py-cy)*(py-cy));
          if (dist <= thickness) {
            const idx = (py * w + px) * 4;
            if (pixels[idx + 3] > 0) {
              const alpha = Math.min(1, thickness - dist + 0.5);
              pixels[idx] = Math.round(pixels[idx] * (1-alpha) + r * alpha);
              pixels[idx+1] = Math.round(pixels[idx+1] * (1-alpha) + g * alpha);
              pixels[idx+2] = Math.round(pixels[idx+2] * (1-alpha) + b * alpha);
            }
          }
        }
      }
    }
  }
}

function encodePNG(width, height, pixels) {
  // PNG signature
  const sig = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  
  // IHDR
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const ihdrChunk = makeChunk('IHDR', ihdr);
  
  // IDAT - raw image data with filter bytes
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      const dstIdx = y * (1 + width * 4) + 1 + x * 4;
      raw[dstIdx] = pixels[srcIdx];
      raw[dstIdx+1] = pixels[srcIdx+1];
      raw[dstIdx+2] = pixels[srcIdx+2];
      raw[dstIdx+3] = pixels[srcIdx+3];
    }
  }
  const compressed = zlib.deflateSync(raw);
  const idatChunk = makeChunk('IDAT', compressed);
  
  // IEND
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));
  
  return Buffer.concat([sig, ihdrChunk, idatChunk, iendChunk]);
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeB = Buffer.from(type);
  const crc = crc32(Buffer.concat([typeB, data]));
  return Buffer.concat([len, typeB, data, crc]);
}

function crc32(buf) {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c;
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  const result = Buffer.alloc(4);
  result.writeUInt32BE((crc ^ 0xFFFFFFFF) >>> 0, 0);
  return result;
}

// Generate all sizes
const sizes = [16, 32, 48, 128];
console.log('Generating icons...');
sizes.forEach(size => {
  const png = createIconPNG(size);
  fs.writeFileSync(path.join(__dirname, `icon${size}.png`), png);
  console.log(`Created icon${size}.png`);
});
console.log('Done!');
