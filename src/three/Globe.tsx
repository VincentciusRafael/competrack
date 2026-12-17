import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLOBAL_COUNTRY, type CountryNode, type GlobeNetwork } from '../lib/globeData';
import { Earth } from './Earth';
import { damp, smoothstep } from './math';

/**
 * Hero "country network" globe:
 * - realistic Earth (see Earth.tsx) with glowing orbital rings,
 * - one pin per host country, positioned by latitude/longitude,
 * - animated flight-path arcs following the chronological country route,
 * - raycaster hover (magnify + camera zoom) and click (popover) interaction.
 *
 * The canvas itself stays pointer-events:none; pointer NDC is tracked globally
 * and clicks are handled at the window level.
 */

const NEON = ['#a855f7', '#38bdf8', '#f472b6', '#22d3ee'];

interface RingConfig {
  tilt: [number, number, number];
  scale: number;
  color: string;
  speed: number;
}

const RINGS: RingConfig[] = [
  { tilt: [1.15, 0.25, 0.35], scale: 1.26, color: NEON[0], speed: 0.22 },
  { tilt: [0.45, 1.1, -0.5], scale: 1.46, color: NEON[1], speed: -0.15 },
  { tilt: [1.65, -0.45, 0.85], scale: 1.08, color: NEON[2], speed: 0.11 },
];

const toRad = (deg: number) => (deg * Math.PI) / 180;

function latLonToVector(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = toRad(lat);
  const theta = toRad(lon);
  return new THREE.Vector3(
    radius * Math.cos(phi) * Math.sin(theta),
    radius * Math.sin(phi),
    radius * Math.cos(phi) * Math.cos(theta),
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function makeGlowTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLabelTexture(node: CountryNode, color: string): THREE.Texture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    roundRect(ctx, 12, 26, w - 24, 76, 38);
    ctx.fillStyle = 'rgba(8,4,22,.78)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.shadowBlur = 0;

    const code = node.code === GLOBAL_COUNTRY ? 'WEB' : node.code;
    const text = `${code} · ${node.name}`;
    let size = 42;
    ctx.font = `800 ${size}px Montserrat, Arial, sans-serif`;
    while (ctx.measureText(text).width > w - 150 && size > 20) {
      size -= 2;
      ctx.font = `800 ${size}px Montserrat, Arial, sans-serif`;
    }
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, 38, h / 2 + 2);

    ctx.beginPath();
    ctx.arc(w - 64, h / 2, 24, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = '#0b0618';
    ctx.font = '900 26px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(node.count), w - 64, h / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

interface Arc {
  curve: THREE.QuadraticBezierCurve3;
  line: THREE.Line;
  phase: number;
}

interface Props {
  network: GlobeNetwork;
  reduced: boolean;
  lowPower: boolean;
  wide: boolean;
  pointer: MutableRefObject<{ x: number; y: number }>;
  onSelect(node: CountryNode): void;
  onDismiss(): void;
}

export function Globe({ network, reduced, lowPower, wide, pointer, onSelect, onDismiss }: Props) {
  const { camera, size, invalidate } = useThree();
  const radius = wide ? 1.85 : 1.05;
  const globeRef = useRef<THREE.Group>(null);
  const pinRefs = useRef<(THREE.Group | null)[]>([]);
  const hitRefs = useRef<(THREE.Mesh | null)[]>([]);
  const ringRefs = useRef<(THREE.Group | null)[]>([]);
  const pulseRefs = useRef<(THREE.Sprite | null)[]>([]);
  const hoveredRef = useRef(-1);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const canHover = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches,
    [],
  );

  const glowTexture = useMemo(makeGlowTexture, []);
  const labelTextures = useMemo(
    () => network.nodes.map((node, i) => makeLabelTexture(node, NEON[i % NEON.length])),
    [network.nodes],
  );

  useEffect(
    () => () => {
      glowTexture.dispose();
      labelTextures.forEach((t) => t.dispose());
    },
    [glowTexture, labelTextures],
  );

  const nodePositions = useMemo(
    () => network.nodes.map((n) => latLonToVector(n.lat, n.lon, radius)),
    [network.nodes, radius],
  );
  const labelPositions = useMemo(
    () => nodePositions.map((p) => p.clone().normalize().multiplyScalar(0.32).add(new THREE.Vector3(0, 0.08, 0))),
    [nodePositions],
  );

  const arcs = useMemo<Arc[]>(() => {
    const byCode = new Map(network.nodes.map((n) => [n.code, n]));
    const out: Arc[] = [];
    for (let i = 0; i < network.route.length - 1; i++) {
      const a = byCode.get(network.route[i]);
      const b = byCode.get(network.route[i + 1]);
      if (!a || !b || a.code === b.code) continue;
      const va = latLonToVector(a.lat, a.lon, radius * 1.005);
      const vb = latLonToVector(b.lat, b.lon, radius * 1.005);
      const mid = va.clone().add(vb).multiplyScalar(0.5);
      if (mid.lengthSq() < 1e-4) mid.set(0, 1, 0);
      // Long hops need a higher control point, or the middle of the arc dips inside the Earth.
      const clearance = 2 * radius * 1.06 - va.clone().add(vb).length() * 0.5;
      mid.normalize().multiplyScalar(Math.max(radius + 0.45 + va.distanceTo(vb) * 0.2, clearance));
      const curve = new THREE.QuadraticBezierCurve3(va, mid, vb);
      const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(72));
      const material = new THREE.LineBasicMaterial({
        color: NEON[i % NEON.length],
        transparent: true,
        opacity: wide ? 0.55 : 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      out.push({ curve, line: new THREE.Line(geometry, material), phase: i * 0.33 });
    }
    return out;
  }, [network.route, network.nodes, radius]);

  useEffect(
    () => () => {
      arcs.forEach((arc) => {
        arc.line.geometry.dispose();
        (arc.line.material as THREE.Material).dispose();
      });
    },
    [arcs],
  );

  // 1 when a pin is on the camera side of the Earth, 0 once it passes the horizon.
  const facing = useMemo(() => {
    const centre = new THREE.Vector3();
    const point = new THREE.Vector3();
    const toCamera = new THREE.Vector3();
    return (pin: THREE.Object3D): number => {
      globeRef.current?.getWorldPosition(centre);
      pin.getWorldPosition(point);
      toCamera.copy(camera.position).sub(point).normalize();
      return smoothstep(0, 0.18, point.sub(centre).normalize().dot(toCamera));
    };
  }, [camera]);

  // Once the competitions arrive, start with their countries facing the viewer.
  const oriented = useRef(false);
  useLayoutEffect(() => {
    const globe = globeRef.current;
    if (!globe || oriented.current || !network.nodes.length) return;
    let x = 0;
    let z = 0;
    for (const n of network.nodes) {
      x += Math.sin(toRad(n.lon)) * n.count;
      z += Math.cos(toRad(n.lon)) * n.count;
    }
    // The globe sits right of the camera on wide screens, so aim slightly left.
    const halfW = Math.tan(toRad(22.5)) * 10 * (size.width / Math.max(1, size.height));
    const cameraAngle = wide ? Math.atan2(-halfW * 0.42, 9.6) : 0;
    globe.rotation.y = cameraAngle - Math.atan2(x, z);
    oriented.current = true;
    invalidate();
  }, [network.nodes, size, wide, invalidate]);

  const pick = (): number => {
    const globe = globeRef.current;
    if (!globe) return -1;
    globe.updateMatrixWorld();
    ndc.set(pointer.current.x, pointer.current.y);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(
      // Pins hidden behind the Earth cannot be hovered or clicked.
      hitRefs.current.filter((m): m is THREE.Mesh => m !== null && facing(m) > 0.5),
      false,
    );
    return hits.length ? (hits[0].object.userData.nodeIndex as number) : -1;
  };

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.('a, button, input, select, textarea, label, [role="button"]')) return;
      if (window.scrollY > window.innerHeight * 0.6) return;
      const index = pick();
      if (index >= 0 && network.nodes[index]) onSelect(network.nodes[index]);
      else onDismiss();
    };
    window.addEventListener('click', onClick);
    return () => window.removeEventListener('click', onClick);
    // pick only reads stable refs plus these values.
  }, [network, onSelect, onDismiss, pointer, raycaster, ndc, camera]);

  useEffect(() => () => document.body.classList.remove('pin-hover'), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = reduced ? 0 : state.clock.elapsedTime;
    const k = damp(7, dt);
    const heroActive = window.scrollY < window.innerHeight * 0.6;

    if (globeRef.current && !reduced) {
      // Nearly stop spinning while a node is hovered so the pin stays under the cursor.
      globeRef.current.rotation.y += dt * (hoveredRef.current >= 0 ? 0.008 : 0.082);
    }

    ringRefs.current.forEach((ring, i) => {
      if (!ring) return;
      const cfg = RINGS[i];
      ring.rotation.x = cfg.tilt[0] + Math.sin(t * cfg.speed) * 0.12;
      ring.rotation.y = cfg.tilt[1] + Math.cos(t * cfg.speed * 0.8) * 0.12;
      ring.rotation.z = cfg.tilt[2] + t * cfg.speed * 0.35;
    });

    const hovered = !reduced && heroActive && canHover ? pick() : -1;
    hoveredRef.current = hovered;

    pinRefs.current.forEach((pin, i) => {
      if (!pin) return;
      const target = i === hovered ? 1.75 : 1;
      const scale = pin.scale.x + (target - pin.scale.x) * k;
      pin.scale.setScalar(scale);

      const visibility = facing(pin);
      pin.visible = visibility > 0.01;
      pin.children.forEach((child) => {
        const material = (child as THREE.Mesh).material as THREE.Material;
        const base = material.userData.opacity as number | undefined;
        if (base !== undefined) material.opacity = base * visibility;
      });
    });

    const targetZ = !reduced && hovered >= 0 ? 9.15 : 10;
    camera.position.z += (targetZ - camera.position.z) * damp(4.5, dt);

    arcs.forEach((arc, i) => {
      const pulse = pulseRefs.current[i];
      if (!pulse) return;
      const u = (((t * 0.15 + arc.phase) % 1) + 1) % 1;
      pulse.position.copy(arc.curve.getPointAt(u));
      const s = wide ? 0.09 : 0.12;
      pulse.scale.set(s, s, 1);
    });

    if (!reduced && heroActive && hovered >= 0) document.body.classList.add('pin-hover');
    else document.body.classList.remove('pin-hover');
  });

  return (
    <group ref={globeRef}>
      <Earth radius={radius} reduced={reduced} lowPower={lowPower} wide={wide} />

      {RINGS.map((ring, i) => (
        <group
          key={`ring-${i}`}
          ref={(g) => {
            ringRefs.current[i] = g;
          }}
        >
          <mesh>
            <torusGeometry args={[radius * ring.scale, 0.007, 6, 160]} />
            <meshBasicMaterial
              color={ring.color}
              transparent
              opacity={wide ? 0.6 : 0.36}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </group>
      ))}

      {arcs.map((arc, i) => (
        <primitive key={`arc-${i}`} object={arc.line} />
      ))}
      {arcs.map((arc, i) => (
        <sprite
          key={`pulse-${i}`}
          ref={(s) => {
            pulseRefs.current[i] = s;
          }}
        >
          <spriteMaterial
            map={glowTexture}
            color={NEON[i % NEON.length]}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>
      ))}

      {network.nodes.map((node, i) => (
        <group
          key={node.code}
          ref={(g) => {
            pinRefs.current[i] = g;
          }}
          position={nodePositions[i]}
        >
          <sprite scale={[wide ? 0.5 : 0.42, wide ? 0.5 : 0.42, 1]}>
            <spriteMaterial
              map={glowTexture}
              color={NEON[i % NEON.length]}
              transparent
              userData={{ opacity: wide ? 0.75 : 0.5 }}
              depthTest={false}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </sprite>
          <mesh>
            <sphereGeometry args={[0.045, 12, 10]} />
            <meshBasicMaterial color={NEON[i % NEON.length]} transparent userData={{ opacity: 1 }} />
          </mesh>
          <sprite renderOrder={2} position={labelPositions[i]} scale={[wide ? 1.05 : 0.9, wide ? 0.2625 : 0.225, 1]}>
            <spriteMaterial
              map={labelTextures[i]}
              transparent
              userData={{ opacity: wide ? 0.95 : 0.72 }}
              depthTest={false}
              depthWrite={false}
            />
          </sprite>
          <mesh
            ref={(m) => {
              hitRefs.current[i] = m;
            }}
            userData={{ nodeIndex: i }}
          >
            <sphereGeometry args={[wide ? 0.24 : 0.22, 8, 6]} />
            <meshBasicMaterial colorWrite={false} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
