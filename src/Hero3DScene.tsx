import { useCallback, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { CountryPopover } from './CountryPopover';
import { buildGlobeNetwork, type CountryNode } from './lib/globeData';
import type { PublicCompetition } from './types';
import { useLowPower, usePageHidden, useReducedMotion } from './three/hooks';
import { SpaceScene } from './three/SpaceScene';

interface Props {
  /** All timeline competitions: the globe aggregates their host countries. */
  competitions: PublicCompetition[];
  /** Number of currently visible timeline cards, used by the sticker carousel. */
  count: number;
}

/**
 * One fixed, full-screen WebGL canvas behind the whole page. It renders the
 * hero country-network globe, the space sticker background and the timeline
 * sticker scrollytelling together, so there is only a single renderer/context.
 */
export function Hero3DScene({ competitions, count }: Props) {
  const reduced = useReducedMotion();
  const lowPower = useLowPower();
  const hidden = usePageHidden();
  const [selected, setSelected] = useState<CountryNode | null>(null);

  const network = useMemo(() => buildGlobeNetwork(competitions), [competitions]);
  const onSelect = useCallback((node: CountryNode) => setSelected(node), []);
  const onDismiss = useCallback(() => setSelected(null), []);

  return (
    <>
      <div id="bg" aria-hidden="true">
        <Canvas
          dpr={[1, lowPower ? 1.25 : 1.5]}
          camera={{ position: [0, 0, 10], fov: 45 }}
          gl={{ alpha: true, antialias: !lowPower, powerPreference: 'high-performance' }}
          frameloop={reduced || hidden ? 'demand' : 'always'}
          performance={{ min: 0.5 }}
        >
          <SpaceScene
            reduced={reduced}
            lowPower={lowPower}
            count={count}
            network={network}
            onSelect={onSelect}
            onDismiss={onDismiss}
          />
        </Canvas>
      </div>
      {selected && <CountryPopover node={selected} onClose={onDismiss} />}
    </>
  );
}
