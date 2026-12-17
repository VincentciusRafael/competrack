/** Small frame-rate independent helpers shared by the 3D systems. */
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export const smoothstep = (a: number, b: number, v: number): number => {
  if (a === b) return v < a ? 0 : 1;
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Exponential damping factor for a target reached at `lambda` speed. */
export const damp = (lambda: number, dt: number): number => 1 - Math.exp(-lambda * dt);
