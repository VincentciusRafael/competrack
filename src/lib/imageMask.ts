/**
 * Browser-side image masking shared by the DOM and the 3D scene.
 *
 * The supplied artwork (stickers and logo) is opaque with a near-black
 * background. We flood-fill only the dark region connected to the image border
 * and clear it, so white die-cut outlines and enclosed black artwork survive.
 * No Three.js import here, so the main bundle stays light.
 */

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

export function scaledCanvas(img: HTMLImageElement, max: number): HTMLCanvasElement {
  const ratio = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round((img.naturalWidth || max) * ratio));
  canvas.height = Math.max(1, Math.round((img.naturalHeight || max) * ratio));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Clears the black background connected to the border, keeping enclosed art. */
export function removeBlackBackground(img: HTMLImageElement, max: number): HTMLCanvasElement {
  const canvas = scaledCanvas(img, max);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  const { width: w, height: h } = canvas;
  const image = ctx.getImageData(0, 0, w, h);
  const d = image.data;
  const removed = new Uint8Array(w * h);

  // A pixel counts as background when it is (nearly) black and opaque enough.
  const isBackground = (p: number): boolean => {
    const o = p * 4;
    if (d[o + 3] < 16) return true;
    return d[o] < 34 && d[o + 1] < 34 && d[o + 2] < 34;
  };

  const stack: number[] = [];
  const seed = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (removed[p] || !isBackground(p)) return;
    removed[p] = 1;
    stack.push(p);
  };

  for (let x = 0; x < w; x++) {
    seed(x, 0);
    seed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seed(0, y);
    seed(w - 1, y);
  }

  while (stack.length) {
    const p = stack.pop() as number;
    const x = p % w;
    const y = (p / w) | 0;
    d[p * 4 + 3] = 0;
    seed(x + 1, y);
    seed(x - 1, y);
    seed(x, y + 1);
    seed(x, y - 1);
  }

  // Soften the dark one-pixel fringe left by JPEG compression next to the cut.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (removed[p] || d[p * 4 + 3] === 0) continue;
      const touches =
        (x > 0 && removed[p - 1]) ||
        (x < w - 1 && removed[p + 1]) ||
        (y > 0 && removed[p - w]) ||
        (y < h - 1 && removed[p + w]);
      if (!touches) continue;
      const o = p * 4;
      const lum = 0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2];
      if (lum < 70) d[o + 3] = Math.round(d[o + 3] * (0.2 + 0.8 * (lum / 70)));
    }
  }

  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Trims fully transparent padding so the logo mark fills its frame. */
export function cropTransparent(canvas: HTMLCanvasElement, padding = 4): HTMLCanvasElement {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  const { width: w, height: h } = canvas;
  const data = ctx.getImageData(0, 0, w, h).data;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] < 8) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return canvas;
  minX = Math.max(0, minX - padding);
  minY = Math.max(0, minY - padding);
  maxX = Math.min(w - 1, maxX + padding);
  maxY = Math.min(h - 1, maxY + padding);
  const out = document.createElement('canvas');
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext('2d')?.drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}
