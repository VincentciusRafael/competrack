import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { STICKER_COUNT, stickerSrc } from '../lib/assets';
import type { CountryNode, GlobeNetwork } from '../lib/globeData';
import { Globe } from './Globe';
import { usePointer } from './hooks';
import { clamp01, damp, smoothstep } from './math';
import { createStickerMaterial, loadStickerTexture, type StickerAsset } from './textures';

interface SceneProps {
  reduced: boolean;
  lowPower: boolean;
  count: number;
  network: GlobeNetwork;
  onSelect(node: CountryNode): void;
  onDismiss(): void;
}

interface Assets {
  stickers: StickerAsset[];
}

/** Loads the 12 stickers once and disposes them on unmount. */
function useSceneAssets(lowPower: boolean): Assets | null {
  const [assets, setAssets] = useState<Assets | null>(null);

  useEffect(() => {
    let alive = true;
    let loaded: THREE.Texture[] = [];
    setAssets(null);
    const jobs = Array.from({ length: STICKER_COUNT }, (_, i) =>
      loadStickerTexture(stickerSrc(i + 1), i, lowPower),
    );

    Promise.all(jobs)
      .then((stickers) => {
        loaded = stickers.map((s) => s.texture);
        if (!alive) {
          loaded.forEach((t) => t.dispose());
          return;
        }
        setAssets({ stickers });
      })
      .catch(() => {
        // The individual loaders already fall back, so this is only a last resort.
        if (alive) setAssets(null);
      });

    return () => {
      alive = false;
      loaded.forEach((t) => t.dispose());
      loaded = [];
    };
  }, [lowPower]);

  return assets;
}

/**
 * Continuous position along the timeline, measured from the real DOM cards.
 * Returns [index at the viewport centre, 0..1 visibility of the timeline].
 */
function useTimelineProgress(count: number) {
  const progress = useRef({ value: 0, visible: 0 });

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const items = Array.from(document.querySelectorAll<HTMLElement>('#tl .item'));
      if (!items.length) {
        progress.current.value = 0;
        progress.current.visible = 0;
        return;
      }
      const vh = window.innerHeight;
      const centre = window.scrollY + vh / 2;
      const rects = items.map((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top + window.scrollY, height: r.height };
      });
      const centres = rects.map((r) => r.top + r.height / 2);

      let value = 0;
      if (centre <= centres[0]) value = 0;
      else if (centre >= centres[centres.length - 1]) value = centres.length - 1;
      else {
        for (let i = 0; i < centres.length - 1; i++) {
          if (centre <= centres[i + 1]) {
            value = i + (centre - centres[i]) / Math.max(1, centres[i + 1] - centres[i]);
            break;
          }
        }
      }

      const firstTop = rects[0].top;
      const lastBottom = rects[rects.length - 1].top + rects[rects.length - 1].height;
      const visible =
        smoothstep(firstTop - vh * 0.35, firstTop + vh * 0.2, centre) *
        (1 - smoothstep(lastBottom - vh * 0.2, lastBottom + vh * 0.35, centre));

      progress.current.value = value;
      progress.current.visible = visible;
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [count]);

  return progress;
}

const STAR_DATA = Array.from({ length: STICKER_COUNT }, (_, i) => {
  const angle = i * 2.399963; // golden angle → even distribution
  const radius = 0.35 + (i % 5) * 0.14;
  return {
    nx: Math.cos(angle) * radius,
    ny: Math.sin(angle) * radius,
    z: -2.5 - (i % 6) * 1.35,
    phase: i * 1.73,
    speed: 0.12 + (i % 4) * 0.05,
    depth: 0.35 + (i % 4) * 0.25,
  };
});

export function SpaceScene({ reduced, lowPower, count, network, onSelect, onDismiss }: SceneProps) {
  const assets = useSceneAssets(lowPower);
  const { size, invalidate } = useThree();
  const wide = size.width > 900;
  const pointer = usePointer();
  const timeline = useTimelineProgress(count);

  const heroGroup = useRef<THREE.Group>(null);
  const starRefs = useRef<(THREE.Mesh | null)[]>([]);
  const timelineRefs = useRef<(THREE.Mesh | null)[]>([]);

  const geometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);

  const starMaterials = useMemo(
    () => (assets ? assets.stickers.map((s, i) => createStickerMaterial(s.texture, 0.32 + (i % 4) * 0.06)) : []),
    [assets],
  );
  const timelineMaterials = useMemo(
    () => (assets ? Array.from({ length: 6 }, (_, i) => createStickerMaterial(assets.stickers[i % 3].texture, 0.9)) : []),
    [assets],
  );

  useEffect(() => {
    invalidate();
  }, [assets, invalidate]);

  // In reduced-motion mode the loop is on demand; still repaint on scroll so the
  // hero globe can fade away before the timeline stickers arrive.
  useEffect(() => {
    if (!reduced) return;
    const onScroll = () => invalidate();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [reduced, invalidate]);

  useEffect(
    () => () => {
      starMaterials.forEach((m) => m.dispose());
      timelineMaterials.forEach((m) => m.dispose());
    },
    [starMaterials, timelineMaterials],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state, delta) => {
    if (!assets) return;
    const dt = Math.min(delta, 0.05);
    const t = reduced ? 0 : state.clock.elapsedTime;
    const k = damp(6, dt);
    const aspect = size.width / Math.max(1, size.height);
    const scrollY = window.scrollY;
    const vh = size.height || window.innerHeight;
    const scrollMax = Math.max(1, document.documentElement.scrollHeight - vh);
    const scrollRatio = clamp01(scrollY / scrollMax);
    const px = reduced ? 0 : pointer.current.x;
    const py = reduced ? 0 : pointer.current.y;
    // The hero globe and the timeline stickers cross-fade, never overlap.
    const heroFade = 1 - smoothstep(vh * 0.18, vh * 0.6, scrollY);

    /* ---- hero globe placement ---- */
    const hero = heroGroup.current;
    if (hero) {
      hero.visible = heroFade > 0.015;
      const halfH = Math.tan((45 * Math.PI) / 360) * 10;
      const halfW = halfH * aspect;
      const baseX = wide ? halfW * 0.42 : 0;
      const baseY = wide ? 0 : halfH * 0.46;
      if (reduced) {
        hero.position.set(baseX, baseY, 0.4);
      } else {
        hero.position.x += (baseX - hero.position.x) * k;
        hero.position.y += (baseY - hero.position.y) * k;
        hero.position.z += (0.4 - hero.position.z) * k;
      }
    }

    /* ---- background sticker star field: parallax + drift ---- */
    starRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const star = STAR_DATA[i];
      // Keep the field framed for the current aspect ratio, at each sticker's depth.
      const distance = 10 - star.z;
      const halfH = Math.tan((45 * Math.PI) / 360) * distance;
      const halfW = halfH * aspect;
      const driftX = Math.cos(t * star.speed * 0.7 + star.phase) * 0.06;
      const driftY = Math.sin(t * star.speed + star.phase) * 0.06;
      mesh.position.x = star.nx * halfW * 0.92 + driftX * halfW - px * star.depth * 0.35;
      mesh.position.y = star.ny * halfH * 0.92 + driftY * halfH - py * star.depth * 0.2 - scrollRatio * (0.4 + star.depth) * halfH * 0.25;
      mesh.position.z = star.z;
      mesh.rotation.z = Math.sin(t * 0.1 + star.phase) * 0.35 + star.phase * 0.1;
      const s = halfH * (0.09 + (i % 4) * 0.022);
      mesh.scale.set(s * assets.stickers[i].aspect, s, 1);
    });

    /* ---- timeline sticker carousel (zig-zag) ---- */
    const tp = timeline.current;
    const timelineVisible = reduced ? 0 : tp.visible;
    for (let i = 0; i < 6; i++) {
      const mesh = timelineRefs.current[i];
      if (!mesh) continue;
      const rel = ((((i - tp.value + 3) % 6) + 6) % 6) - 3;
      const distance = Math.abs(rel);
      const side = i % 2 === 0 ? -1 : 1;
      const halfH = Math.tan((45 * Math.PI) / 360) * (10 - (-1 - distance * 0.35));
      const halfW = halfH * aspect;
      mesh.position.x += (side * halfW * (wide ? 0.6 : 0.62) - mesh.position.x) * k;
      mesh.position.y = rel * halfH * 0.5;
      mesh.position.z = -1 - distance * 0.35;
      const scale = halfH * Math.max(0.14, (wide ? 0.46 : 0.3) - distance * (wide ? 0.055 : 0.03));
      mesh.scale.set(scale * assets.stickers[i % 3].aspect, scale, 1);
      mesh.rotation.z = Math.sin(t * 0.3 + i) * 0.1 + rel * 0.05;
      mesh.rotation.y = Math.sin(t * 0.25 + i * 1.3) * 0.18;
      const mat = mesh.material as THREE.ShaderMaterial;
      mat.uniforms.uOpacity.value =
        timelineVisible * (1 - heroFade) * (1 - smoothstep(1.8, 3, distance)) * (wide ? 0.9 : 0.5);
      mesh.visible = mat.uniforms.uOpacity.value > 0.01;
    }
  });

  if (!assets) return null;

  return (
    <>
      <group ref={heroGroup}>
        <Globe
          network={network}
          reduced={reduced}
          lowPower={lowPower}
          wide={wide}
          pointer={pointer}
          onSelect={onSelect}
          onDismiss={onDismiss}
        />
      </group>

      {assets.stickers.map((_, i) => (
        <mesh
          key={`star-${i}`}
          ref={(m) => {
            starRefs.current[i] = m;
          }}
          geometry={geometry}
          material={starMaterials[i]}
        />
      ))}

      {Array.from({ length: 6 }, (_, i) => (
        <mesh
          key={`tl-${i}`}
          ref={(m) => {
            timelineRefs.current[i] = m;
          }}
          geometry={geometry}
          material={timelineMaterials[i]}
        />
      ))}
    </>
  );
}
