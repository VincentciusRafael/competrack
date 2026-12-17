import * as THREE from 'three';
import { cropTransparent, loadImage, removeBlackBackground } from '../lib/imageMask';

/**
 * Texture pipeline for the 3D scenes. The background masking itself lives in
 * lib/imageMask.ts so the navbar can reuse it without pulling in Three.js.
 */

const MAX_STICKER = 512;
const MAX_STICKER_LOW_POWER = 256;

function toTexture(source: HTMLCanvasElement, anisotropy = 4): THREE.Texture {
  const texture = new THREE.CanvasTexture(source);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Y2K-ish generated sticker used only when the real asset file is missing. */
export function fallbackSticker(index: number): THREE.Texture {
  const size = 320;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return toTexture(canvas);

  const hue = (index * 37 + 186) % 360;
  const cx = size / 2;
  const cy = size / 2;
  const n = index + 1;

  const blob = (radius: number) => {
    g.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const r = radius + Math.sin(a * 3 + index) * 6 + Math.cos(a * 5 + index * 2) * 3;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
  };

  // White die-cut outline.
  blob(size * 0.4);
  g.fillStyle = '#ffffff';
  g.fill();

  // Iridescent body.
  blob(size * 0.345);
  const body = g.createLinearGradient(cx - 110, cy - 110, cx + 110, cy + 110);
  body.addColorStop(0, `hsl(${hue} 90% 72%)`);
  body.addColorStop(0.5, `hsl(${(hue + 40) % 360} 95% 60%)`);
  body.addColorStop(1, `hsl(${(hue + 300) % 360} 90% 55%)`);
  g.fillStyle = body;
  g.fill();

  // Chrome ring.
  g.lineWidth = 6;
  const ring = g.createLinearGradient(cx - 90, cy - 90, cx + 90, cy + 90);
  ring.addColorStop(0, '#ffffff');
  ring.addColorStop(0.45, '#c7d2fe');
  ring.addColorStop(0.55, '#818cf8');
  ring.addColorStop(1, '#ffffff');
  g.strokeStyle = ring;
  g.beginPath();
  g.arc(cx, cy, size * 0.285, 0, Math.PI * 2);
  g.stroke();

  // Star sparkle.
  const star = (x: number, y: number, r: number) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 ? r * 0.42 : r;
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fillStyle = '#ffffff';
    g.fill();
  };
  star(cx + size * 0.235, cy - size * 0.235, 22);
  star(cx - size * 0.25, cy + size * 0.18, 13);

  // Number.
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 118px "Arial Black", Arial, sans-serif';
  g.lineWidth = 10;
  g.strokeStyle = '#ffffff';
  g.strokeText(String(n), cx, cy + 4);
  const ink = g.createLinearGradient(cx - 60, cy - 60, cx + 60, cy + 60);
  ink.addColorStop(0, '#0f172a');
  ink.addColorStop(1, '#312e81');
  g.fillStyle = ink;
  g.fillText(String(n), cx, cy + 4);

  return toTexture(canvas);
}

export interface StickerAsset {
  texture: THREE.Texture;
  aspect: number;
}

export async function loadStickerTexture(src: string, index: number, lowPower: boolean): Promise<StickerAsset> {
  try {
    const img = await loadImage(src);
    const canvas = removeBlackBackground(img, lowPower ? MAX_STICKER_LOW_POWER : MAX_STICKER);
    return { texture: toTexture(canvas), aspect: canvas.width / Math.max(1, canvas.height) };
  } catch {
    return { texture: fallbackSticker(index), aspect: 1 };
  }
}

export function fallbackLogo(): { texture: THREE.Texture; aspect: number } {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (g) {
    const chrome = g.createLinearGradient(0, 0, w, h);
    chrome.addColorStop(0, '#ffffff');
    chrome.addColorStop(0.4, '#c7d2fe');
    chrome.addColorStop(0.55, '#6366f1');
    chrome.addColorStop(0.7, '#f8fafc');
    chrome.addColorStop(1, '#a5b4fc');
    g.lineWidth = 22;
    g.strokeStyle = 'rgba(255,255,255,.85)';
    g.beginPath();
    g.arc(w / 2, h / 2, 190, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 8;
    g.strokeStyle = chrome;
    g.beginPath();
    g.arc(w / 2, h / 2, 160, 0, Math.PI * 2);
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 190px "Arial Black", Arial, sans-serif';
    g.fillStyle = chrome;
    g.fillText('CT', w / 2, h / 2 + 8);
  }
  return { texture: toTexture(canvas), aspect: 1 };
}

export async function loadLogoTexture(src: string): Promise<{ texture: THREE.Texture; aspect: number }> {
  try {
    const img = await loadImage(src);
    // The supplied logo is an opaque RGB square on a near-black backdrop:
    // mask the backdrop away and crop the mark so it fills the plane.
    const canvas = cropTransparent(removeBlackBackground(img, 768));
    return { texture: toTexture(canvas), aspect: canvas.width / Math.max(1, canvas.height) };
  } catch {
    return fallbackLogo();
  }
}

/** Transparent sticker material that discards the cleared background edge. */
export function createStickerMaterial(map: THREE.Texture, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uOpacity: { value: opacity } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uMap, vUv);
        if (c.a < 0.04) discard;
        gl_FragColor = vec4(c.rgb, c.a * uOpacity);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
