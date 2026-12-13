import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TIER_COLORS } from './tokens';

function Scene({ tier }: { tier: number }) {
  const group = useRef<THREE.Group>(null);
  const knot = useRef<THREE.Mesh>(null);
  const target = useMemo(() => new THREE.Color(), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: TIER_COLORS[2], metalness: 0.9, roughness: 0.25 }), []);
  const chips = useMemo(
    () => Array.from({ length: window.matchMedia('(max-width:768px)').matches ? 12 : 24 }, () => ({
      p: [(Math.random() - 0.5) * 18, (Math.random() - 0.5) * 12, Math.random() * 6 - 5] as [number, number, number],
      s: 0.4 + Math.random(), o: Math.random() * 6,
    })), []);
  const chipRefs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(({ clock, pointer, size }) => {
    const t = clock.elapsedTime, wide = size.width > 900;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const pr = max > 0 ? window.scrollY / max : 0;
    mat.color.lerp(target.set(TIER_COLORS[tier] ?? TIER_COLORS[2]), 0.05);
    knot.current?.rotation.set(t * 0.25 - pointer.y * 0.3, t * 0.35 + pr * 8, 0);
    const g = group.current;
    if (g) {
      g.rotation.y += (pointer.x * 0.5 - g.rotation.y) * 0.05;
      g.position.set(wide ? 3.6 : 1.7, (wide ? 0 : 2.7) + Math.sin(pr * Math.PI * 3) * 1.1, 0);
      g.scale.setScalar(wide ? 1 : 0.5);
    }
    chipRefs.current.forEach((m, i) => { if (m) { m.position.y += Math.sin(t * chips[i].s + chips[i].o) * 0.003; m.rotation.x = t * chips[i].s; } });
  });

  return (
    <>
      <ambientLight intensity={0.6} />
      <pointLight position={[6, 6, 8]} intensity={80} />
      <group ref={group}>
        <mesh ref={knot} material={mat}><torusKnotGeometry args={[1.1, 0.32, 140, 18]} /></mesh>
        <mesh><icosahedronGeometry args={[1.95, 1]} /><meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.12} /></mesh>
      </group>
      {chips.map((c, i) => (
        <mesh key={i} ref={(m) => { chipRefs.current[i] = m; }} position={c.p} scale={[1, 0.7, 0.7]} material={mat}>
          <sphereGeometry args={[0.1, 10, 8]} />
        </mesh>
      ))}
    </>
  );
}

export function Hero3DScene({ tier }: { tier: number }) {
  return (
    <div id="bg" aria-hidden="true">
      <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 10], fov: 45 }} gl={{ alpha: true }} eventSource={document.body} eventPrefix="client">
        <Scene tier={tier} />
      </Canvas>
    </div>
  );
}
