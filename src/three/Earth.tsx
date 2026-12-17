import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Realistic Earth for the hero globe (NASA Blue Marble imagery).
 *
 * One draw call for the surface (day, night lights, ocean glint and clouds are
 * blended in the shader) plus one for the atmosphere. The sun is fixed in world
 * space, so the planet rotates underneath it.
 */

const BASE = `${import.meta.env.BASE_URL}assets/earth/`;
const SUN = new THREE.Vector3(-0.42, 0.38, 0.82).normalize();

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPosW = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const surfaceShader = /* glsl */ `
  uniform sampler2D uDay;
  uniform sampler2D uNight;
  uniform sampler2D uWater;
  uniform sampler2D uClouds;
  uniform vec3 uSun;
  uniform float uDrift;
  uniform float uReady;
  uniform float uDim;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vPosW);
    float sun = dot(n, uSun);
    float day = smoothstep(-0.18, 0.42, sun);
    float water = texture2D(uWater, vUv).r;
    float cloud = texture2D(uClouds, vec2(vUv.x + uDrift, vUv.y)).r;

    vec3 surface = texture2D(uDay, vUv).rgb;
    // Lift the very dark Blue Marble oceans so they read against the purple page.
    surface = mix(surface, surface * 1.25 + vec3(0.004, 0.022, 0.065), water);
    surface = mix(surface, vec3(0.82, 0.86, 0.92), cloud * 0.55);

    vec3 lit = surface * (0.34 + 1.05 * max(sun, 0.0));
    vec3 night = surface * vec3(0.10, 0.09, 0.22)
               + texture2D(uNight, vUv).rgb * vec3(1.25, 0.95, 0.65) * (1.0 - cloud * 0.6);
    vec3 color = mix(night, lit, day);

    float glint = pow(max(dot(reflect(-uSun, n), v), 0.0), 38.0);
    color += vec3(0.55, 0.68, 0.85) * glint * water * (1.0 - cloud) * 0.45;

    float rim = pow(1.0 - max(dot(n, v), 0.0), 2.6);
    color += mix(vec3(0.22, 0.08, 0.55), vec3(0.16, 0.45, 1.0), day) * rim * 0.6;

    color = mix(vec3(0.012, 0.014, 0.05), color, uReady) * uDim;
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const atmosphereShader = /* glsl */ `
  uniform float uDim;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 v = normalize(cameraPosition - vPosW);
    float d = clamp(-dot(normalize(vNormalW), v) / 0.42, 0.0, 1.0);
    vec3 color = mix(vec3(0.45, 0.16, 0.95), vec3(0.25, 0.65, 1.0), d);
    gl_FragColor = vec4(color, pow(d, 3.2) * 0.42 * uDim);
    #include <colorspace_fragment>
  }
`;

interface Props {
  radius: number;
  reduced: boolean;
  lowPower: boolean;
  wide: boolean;
}

export function Earth({ radius, reduced, lowPower, wide }: Props) {
  const { gl, invalidate } = useThree();
  const segments = lowPower ? 48 : 72;
  const small = lowPower || !wide || gl.capabilities.maxTextureSize < 4096;

  const surface = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: surfaceShader,
        uniforms: {
          uDay: { value: null },
          uNight: { value: null },
          uWater: { value: null },
          uClouds: { value: null },
          uSun: { value: SUN },
          uDrift: { value: 0 },
          uReady: { value: 0 },
          uDim: { value: 1 },
        },
      }),
    [],
  );

  const atmosphere = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: atmosphereShader,
        uniforms: { uDim: { value: 1 } },
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );

  useEffect(
    () => () => {
      surface.dispose();
      atmosphere.dispose();
    },
    [surface, atmosphere],
  );

  // On narrow screens the globe sits behind the headline, so keep it subdued.
  useEffect(() => {
    const dim = wide ? 1 : 0.55;
    surface.uniforms.uDim.value = dim;
    atmosphere.uniforms.uDim.value = dim;
    invalidate();
  }, [wide, surface, atmosphere, invalidate]);

  useEffect(() => {
    let alive = true;
    const loader = new THREE.TextureLoader();
    const anisotropy = Math.min(lowPower ? 2 : 8, gl.capabilities.getMaxAnisotropy());
    const load = async (file: string, color: boolean) => {
      const texture = await loader.loadAsync(BASE + file);
      if (color) texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = anisotropy;
      texture.wrapS = THREE.RepeatWrapping;
      return texture;
    };
    const jobs = [
      load(small ? 'day-2k.jpg' : 'day-4k.jpg', true),
      load('night.jpg', true),
      load('water.jpg', false),
      load('clouds.jpg', false),
    ];

    Promise.all(jobs)
      .then(([day, night, water, clouds]) => {
        if (!alive) return;
        surface.uniforms.uDay.value = day;
        surface.uniforms.uNight.value = night;
        surface.uniforms.uWater.value = water;
        surface.uniforms.uClouds.value = clouds;
        invalidate();
      })
      .catch((error) => console.warn('Earth textures failed to load', error));

    return () => {
      alive = false;
      surface.uniforms.uReady.value = 0;
      jobs.forEach((job) => job.then((t) => t.dispose()).catch(() => {}));
    };
  }, [small, lowPower, gl, surface, invalidate]);

  useFrame((_, delta) => {
    const u = surface.uniforms;
    if (u.uDay.value && u.uReady.value < 1) {
      u.uReady.value = reduced ? 1 : Math.min(1, u.uReady.value + delta * 1.6);
      if (reduced) invalidate();
    }
    if (!reduced) u.uDrift.value = (u.uDrift.value + Math.min(delta, 0.05) * 0.0017) % 1;
  });

  return (
    <>
      {/* Turned so longitude 0° faces +z, matching latLonToVector in Globe. */}
      <mesh rotation-y={-Math.PI / 2} material={surface}>
        <sphereGeometry args={[radius * 0.996, segments, segments / 2]} />
      </mesh>
      <mesh material={atmosphere}>
        <sphereGeometry args={[radius * 1.11, segments, segments / 2]} />
      </mesh>
    </>
  );
}
