"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { TUNNEL_MEMORIES } from "@/data/story";

interface MemoryTunnelProps {
  isEntered: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  onDepthChange: (z: number) => void;
  onStartExit: () => void;
  onComplete: () => void;
}

const PLANE_WIDTH = 12.2;
const PLANE_HEIGHT = 6.86;
const MIN_Z = -116;
const MAX_Z = 0;
const COMPLETE_Z = -109.5;
const MAX_ACTIVE_DISTANCE = 26;
const MAX_PLAYING_VIDEOS = 2;

// Monotonic 0..1 smoothstep as camera travels forward (decreasing z) from startZ to endZ
function depthProgress(z: number, startZ: number, endZ: number): number {
  const t = THREE.MathUtils.clamp((startZ - z) / (startZ - endZ), 0, 1);
  return t * t * (3 - 2 * t);
}

const PLANE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying float vFogDepth;

  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vFogDepth = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PLANE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uDim;
  uniform float uWarmth;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec2 vUv;
  varying float vFogDepth;

  void main() {
    vec4 tex = texture2D(uMap, vUv);

    // Feathered rectangular edge mask to melt planes organically into darkness
    float edgeX = smoothstep(0.0, 0.085, vUv.x) * smoothstep(1.0, 0.915, vUv.x);
    float edgeY = smoothstep(0.0, 0.095, vUv.y) * smoothstep(1.0, 0.905, vUv.y);
    float edgeMask = edgeX * edgeY;

    // Soft radial corner vignette
    vec2 centered = vUv * 2.0 - 1.0;
    float radial = 1.0 - smoothstep(0.88, 1.48, length(centered * vec2(0.95, 1.05)));

    // Subtle filmic warmth vs cold tint matching tunnel depth
    vec3 color = tex.rgb * uDim;
    color *= mix(vec3(0.92, 0.98, 1.03), vec3(1.04, 0.99, 0.92), uWarmth);

    // Gentle internal vignette so image center holds focus
    float innerVig = 1.0 - smoothstep(0.58, 1.28, length(centered * vec2(0.88, 0.96))) * 0.24;
    color *= innerVig;

    // Manual FogExp2 matching scene fog
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    float alpha = edgeMask * radial * uOpacity * (1.0 - clamp(fogFactor * 0.55, 0.0, 0.55));
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(color, alpha);
  }
`;

const SPORE_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vDepthZ;
  varying float vTwinkle;

  void main() {
    vec3 pos = position;
    pos.x += sin(uTime * 0.32 + aPhase) * 0.35;
    pos.y += cos(uTime * 0.26 + aPhase * 1.37) * 0.28 + sin(uTime * 0.14 + aPhase * 0.7) * 0.16;

    vDepthZ = pos.z;
    vTwinkle = 0.55 + 0.45 * sin(uTime * 1.15 + aPhase * 3.1);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(1.0, -mvPosition.z);
    gl_PointSize = clamp(aSize * uPixelRatio * (18.0 / dist), 1.0, 26.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SPORE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uWarmColor;
  uniform vec3 uColdColor;
  uniform float uGlobalAlpha;
  varying float vDepthZ;
  varying float vTwinkle;

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c);
    if (d > 0.5) discard;

    float glow = pow(1.0 - d * 2.0, 2.15);
    // Warm golden on Planes 01-04 (z >= -72), cooling to slate past -72
    float coldMix = 1.0 - smoothstep(-90.0, -72.0, vDepthZ);
    vec3 col = mix(uWarmColor, uColdColor, coldMix);
    float alpha = glow * vTwinkle * uGlobalAlpha * mix(0.68, 0.52, coldMix);
    gl_FragColor = vec4(col, alpha);
  }
`;

export function MemoryTunnel({
  isEntered,
  isMuted,
  onToggleMute,
  onDepthChange,
  onStartExit,
  onComplete,
}: MemoryTunnelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const targetZRef = useRef<number>(0);
  const currentZRef = useRef<number>(0);
  const isEnteredRef = useRef<boolean>(isEntered);
  const completingRef = useRef<boolean>(false);
  const onDepthChangeRef = useRef(onDepthChange);
  const onStartExitRef = useRef(onStartExit);
  const onCompleteRef = useRef(onComplete);
  const hasScrolledRef = useRef<boolean>(false);

  const [hasScrolled, setHasScrolled] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [nearestIndex, setNearestIndex] = useState<number>(0);
  const [fadingOut, setFadingOut] = useState(false);
  const [playingCount, setPlayingCount] = useState(0);

  useEffect(() => {
    isEnteredRef.current = isEntered;
  }, [isEntered]);

  useEffect(() => {
    onDepthChangeRef.current = onDepthChange;
    onStartExitRef.current = onStartExit;
    onCompleteRef.current = onComplete;
  }, [onDepthChange, onStartExit, onComplete]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = window.innerWidth || container.clientWidth;
    const height = window.innerHeight || container.clientHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const warmBg = new THREE.Color("#040403");
    const coldBg = new THREE.Color("#030608");
    const fogColor = new THREE.Color("#040403");
    scene.background = fogColor.clone();
    const fog = new THREE.FogExp2("#040403", 0.022);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
    camera.position.set(0, 0, 0);

    // Build 6 floating 16:9 memory planes
    const planeGeometry = new THREE.PlaneGeometry(PLANE_WIDTH, PLANE_HEIGHT);
    const videos: HTMLVideoElement[] = [];
    const textures: THREE.VideoTexture[] = [];
    const materials: THREE.ShaderMaterial[] = [];
    const meshes: THREE.Mesh[] = [];

    TUNNEL_MEMORIES.forEach((memory, idx) => {
      const video = document.createElement("video");
      video.src = memory.src;
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.loop = true;
      video.preload = "auto";
      video.crossOrigin = "anonymous";
      video.setAttribute("playsinline", "true");
      video.setAttribute("muted", "true");

      // Only warm up plane 0 immediately during entry veil
      if (idx === 0) {
        video.play().catch(() => {});
      }

      const texture = new THREE.VideoTexture(video);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;

      const material = new THREE.ShaderMaterial({
        vertexShader: PLANE_VERTEX_SHADER,
        fragmentShader: PLANE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uMap: { value: texture },
          uOpacity: { value: idx === 0 ? 0.96 : 0.94 },
          uDim: { value: 0.56 },
          uWarmth: { value: memory.mood === "warm" ? 1.0 : 0.0 },
          uFogColor: { value: fog.color },
          uFogDensity: { value: fog.density },
        },
      });

      const mesh = new THREE.Mesh(planeGeometry, material);
      mesh.position.set(memory.x, memory.y, memory.z);
      // Subtle organic tilt so the tunnel feels sculpted in memory space
      mesh.rotation.y = memory.x * -0.045;
      mesh.rotation.x = memory.y * 0.025;
      scene.add(mesh);

      videos.push(video);
      textures.push(texture);
      materials.push(material);
      meshes.push(mesh);
    });

    // ~320 3D spores / fireflies along the full tunnel (z: 2 -> -122)
    const sporeCount = 320;
    const sporePositions = new Float32Array(sporeCount * 3);
    const sporeSizes = new Float32Array(sporeCount);
    const sporePhases = new Float32Array(sporeCount);

    for (let i = 0; i < sporeCount; i++) {
      const z = 2 - Math.random() * 124;
      const spreadX = 16.5;
      const spreadY = 10.5;
      sporePositions[i * 3] = (Math.random() - 0.5) * spreadX * 2;
      sporePositions[i * 3 + 1] = (Math.random() - 0.5) * spreadY * 2;
      sporePositions[i * 3 + 2] = z;
      sporeSizes[i] = 1.6 + Math.random() * 3.8;
      sporePhases[i] = Math.random() * Math.PI * 2;
    }

    const sporeGeometry = new THREE.BufferGeometry();
    sporeGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(sporePositions, 3)
    );
    sporeGeometry.setAttribute("aSize", new THREE.BufferAttribute(sporeSizes, 1));
    sporeGeometry.setAttribute(
      "aPhase",
      new THREE.BufferAttribute(sporePhases, 1)
    );

    const sporeMaterial = new THREE.ShaderMaterial({
      vertexShader: SPORE_VERTEX_SHADER,
      fragmentShader: SPORE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uWarmColor: { value: new THREE.Color("#E5C88A") },
        uColdColor: { value: new THREE.Color("#7DA4A6") },
        uGlobalAlpha: { value: 0.72 },
      },
    });

    const spores = new THREE.Points(sporeGeometry, sporeMaterial);
    scene.add(spores);

    // Subtle vertical rain streaks starting past Plane 04 (z: -76 -> -122)
    const rainCount = 190;
    const rainPositions = new Float32Array(rainCount * 6);
    const rainSpeeds = new Float32Array(rainCount);
    const rainLengths = new Float32Array(rainCount);

    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 28;
      const ry = (Math.random() - 0.5) * 18;
      const rz = -76 - Math.random() * 46;
      const len = 0.65 + Math.random() * 0.95;
      rainLengths[i] = len;
      rainSpeeds[i] = 14 + Math.random() * 10;

      rainPositions[i * 6] = rx;
      rainPositions[i * 6 + 1] = ry;
      rainPositions[i * 6 + 2] = rz;
      rainPositions[i * 6 + 3] = rx - 0.06;
      rainPositions[i * 6 + 4] = ry - len;
      rainPositions[i * 6 + 5] = rz;
    }

    const rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(rainPositions, 3)
    );
    const rainMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color("#8EB1B4"),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const rainLines = new THREE.LineSegments(rainGeometry, rainMaterial);
    scene.add(rainLines);

    // Pointer parallax state
    let pointerX = 0;
    let pointerY = 0;
    let smoothPointerX = 0;
    let smoothPointerY = 0;
    let dimValue = isEnteredRef.current ? 1.0 : 0.56;

    const markScrolled = () => {
      if (!hasScrolledRef.current) {
        hasScrolledRef.current = true;
        setHasScrolled(true);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (!isEnteredRef.current || completingRef.current) return;
      e.preventDefault();
      markScrolled();
      const next = targetZRef.current - e.deltaY * 0.022;
      targetZRef.current = THREE.MathUtils.clamp(next, MIN_Z, MAX_Z);
    };

    let touchStartY = 0;
    const handleTouchStart = (e: TouchEvent) => {
      if (!isEnteredRef.current || completingRef.current) return;
      touchStartY = e.touches[0]?.clientY ?? 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!isEnteredRef.current || completingRef.current) return;
      const y = e.touches[0]?.clientY ?? touchStartY;
      const delta = touchStartY - y;
      touchStartY = y;
      if (Math.abs(delta) > 1) markScrolled();
      targetZRef.current = THREE.MathUtils.clamp(
        targetZRef.current - delta * 0.085,
        MIN_Z,
        MAX_Z
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isEnteredRef.current || completingRef.current) return;
      let delta = 0;
      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") {
        delta = -8.5;
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
        delta = 8.5;
      }
      if (delta !== 0) {
        e.preventDefault();
        markScrolled();
        targetZRef.current = THREE.MathUtils.clamp(
          targetZRef.current + delta,
          MIN_Z,
          MAX_Z
        );
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      pointerY = -(e.clientY / window.innerHeight) * 2 + 1;
    };

    const handleResize = () => {
      const w = window.innerWidth || container.clientWidth;
      const h = window.innerHeight || container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      const pr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(pr);
      sporeMaterial.uniforms.uPixelRatio.value = pr;
    };

    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("resize", handleResize);

    // Adaptive playback manager (max 2 playing videos)
    const updateAdaptivePlayback = (camZ: number) => {
      if (!isEnteredRef.current) {
        videos.forEach((v, idx) => {
          if (idx === 0) {
            if (v.paused) v.play().catch(() => {});
          } else if (!v.paused) {
            v.pause();
          }
        });
        return 1;
      }

      const candidates = TUNNEL_MEMORIES.map((m, idx) => ({
        idx,
        dist: Math.abs(m.z - camZ),
      }))
        .filter((c) => c.dist < MAX_ACTIVE_DISTANCE)
        .sort((a, b) => a.dist - b.dist)
        .slice(0, MAX_PLAYING_VIDEOS);

      const allowed = new Set(candidates.map((c) => c.idx));
      let activeNow = 0;

      videos.forEach((v, idx) => {
        if (allowed.has(idx)) {
          if (v.paused) {
            v.play().catch(() => {});
          }
          activeNow += 1;
        } else if (!v.paused) {
          v.pause();
        }
      });

      return activeNow;
    };

    let rafId = 0;
    let lastClock = performance.now();
    let lastPlaybackCheck = 0;
    let lastReportedActive: number | null = null;
    let lastReportedNearest = 0;
    let lastReportedPlaying = -1;
    let completeTimer: number | null = null;
    let disposed = false;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);

      const dt = Math.min((now - lastClock) / 1000, 0.05);
      lastClock = now;
      const elapsed = now * 0.001;

      // Smooth Z travel
      currentZRef.current += (targetZRef.current - currentZRef.current) * 0.065;
      const camZ = currentZRef.current;

      // Smooth pointer parallax
      smoothPointerX += (pointerX - smoothPointerX) * 0.055;
      smoothPointerY += (pointerY - smoothPointerY) * 0.055;

      // Dim ramp on entry veil dissolve
      const dimTarget = isEnteredRef.current ? 1.0 : 0.56;
      dimValue += (dimTarget - dimValue) * Math.min(1, dt * 2.4);

      // Camera subtle float + parallax
      camera.position.z = camZ;
      camera.position.x = smoothPointerX * 0.65 + Math.sin(elapsed * 0.25) * 0.08;
      camera.position.y = smoothPointerY * 0.42 + Math.cos(elapsed * 0.22) * 0.06;
      camera.rotation.y = -smoothPointerX * 0.038;
      camera.rotation.x = smoothPointerY * 0.028;

      // Atmospheric warm -> cold shift starting after Plane 04 (z = -72 .. -92)
      const coldMix = depthProgress(camZ, -72, -92);
      fog.color.copy(warmBg).lerp(coldBg, coldMix);
      scene.background = fog.color;
      fog.density = THREE.MathUtils.lerp(0.021, 0.026, coldMix);

      // Update plane uniforms (subtle fade as camera passes behind a plane)
      materials.forEach((mat, idx) => {
        const planeZ = TUNNEL_MEMORIES[idx].z;
        const aheadDist = camZ - planeZ; // positive when plane is ahead
        // Smooth exit fade as camera flies right through the plane
        const exitFade =
          aheadDist < 5.5 ? THREE.MathUtils.clamp((aheadDist - 0.8) / 4.7, 0, 1) : 1.0;
        mat.uniforms.uOpacity.value = 0.96 * exitFade;
        mat.uniforms.uDim.value = dimValue;
        mat.uniforms.uFogColor.value = fog.color;
        mat.uniforms.uFogDensity.value = fog.density;
        meshes[idx].visible = exitFade > 0.01 && aheadDist < 68;
      });

      // Update spores
      sporeMaterial.uniforms.uTime.value = elapsed;
      sporeMaterial.uniforms.uGlobalAlpha.value = isEnteredRef.current ? 0.78 : 0.62;

      // Update cold rain streaks (strictly 0.0 until camZ < -76, full past -90)
      const rainOpacity = depthProgress(camZ, -76, -90) * 0.26;
      rainMaterial.opacity = rainOpacity;
      rainLines.visible = rainOpacity > 0.005;
      if (rainLines.visible) {
        const posAttr = rainGeometry.getAttribute(
          "position"
        ) as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        for (let i = 0; i < rainCount; i++) {
          let y = arr[i * 6 + 1] - rainSpeeds[i] * dt;
          if (y < -9.5) y = 9.5 + Math.random() * 2;
          arr[i * 6 + 1] = y;
          arr[i * 6 + 4] = y - rainLengths[i];
        }
        posAttr.needsUpdate = true;
      }

      // Update adaptive video playback (~8Hz)
      if (now - lastPlaybackCheck > 120) {
        lastPlaybackCheck = now;
        const count = updateAdaptivePlayback(camZ);
        if (count !== lastReportedPlaying) {
          lastReportedPlaying = count;
          setPlayingCount(count);
        }

        // Compute active caption plane (10..24 units ahead of camera)
        let focused: number | null = null;
        let closestAheadDist = Infinity;
        let nearest = 0;
        let minAbsDist = Infinity;

        TUNNEL_MEMORIES.forEach((m, idx) => {
          const ahead = camZ - m.z;
          const absD = Math.abs(ahead - 14.5);
          if (absD < minAbsDist) {
            minAbsDist = absD;
            nearest = idx;
          }
          if (ahead >= 10 && ahead <= 24 && ahead < closestAheadDist) {
            closestAheadDist = ahead;
            focused = idx;
          }
        });

        if (focused !== lastReportedActive) {
          lastReportedActive = focused;
          setActiveIndex(focused);
        }
        if (nearest !== lastReportedNearest) {
          lastReportedNearest = nearest;
          setNearestIndex(nearest);
        }

        if (isEnteredRef.current && !completingRef.current) {
          onDepthChangeRef.current(camZ);
        }
      }

      // Trigger transition into Act II upon crossing plane 06
      if (isEnteredRef.current && !completingRef.current && camZ <= COMPLETE_Z) {
        completingRef.current = true;
        setFadingOut(true);
        onStartExitRef.current();
        completeTimer = window.setTimeout(() => {
          onCompleteRef.current();
        }, 620);
      }

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      if (completeTimer !== null) window.clearTimeout(completeTimer);

      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("resize", handleResize);

      videos.forEach((v) => {
        v.pause();
        v.removeAttribute("src");
        v.load();
      });
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
      planeGeometry.dispose();
      sporeGeometry.dispose();
      sporeMaterial.dispose();
      rainGeometry.dispose();
      rainMaterial.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const jumpToMemory = (idx: number) => {
    if (!isEntered || completingRef.current) return;
    hasScrolledRef.current = true;
    setHasScrolled(true);
    const memory = TUNNEL_MEMORIES[idx];
    if (!memory) return;
    targetZRef.current = THREE.MathUtils.clamp(memory.z + 14.5, MIN_Z, MAX_Z);
  };

  const activeMemory = activeIndex !== null ? TUNNEL_MEMORIES[activeIndex] : null;

  return (
    <div
      ref={containerRef}
      data-playing-videos={playingCount}
      className="fixed inset-0 w-screen h-screen bg-[#030404] overflow-hidden"
    >
      {isEntered && (
        <>
          {/* Left minimal vertical hairline chapter markers (clickable, zero boxes/numbers) */}
          <nav
            aria-label="Memórias"
            className={`fixed left-5 md:left-8 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-3.5 transition-opacity duration-1000 ${
              !fadingOut ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          >
            {TUNNEL_MEMORIES.map((memory, idx) => {
              const isCurrent = nearestIndex === idx;
              const isWarm = memory.mood === "warm";
              return (
                <button
                  key={memory.id}
                  type="button"
                  onClick={() => jumpToMemory(idx)}
                  title={`${memory.dateLabel} — ${memory.placeLabel}`}
                  aria-label={`Ir para ${memory.placeLabel}`}
                  className="group flex items-center py-0.5 px-2 -mx-2 cursor-pointer bg-transparent border-0 focus:outline-none"
                >
                  <span
                    className="block w-[1.5px] transition-all duration-500"
                    style={{
                      height: isCurrent ? "28px" : "14px",
                      backgroundColor: isCurrent
                        ? isWarm
                          ? "#E5C88A"
                          : "#8FB8BA"
                        : "rgba(234,230,223,0.28)",
                    }}
                  />
                </button>
              );
            })}
          </nav>

          {/* Top-right borderless sound toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? "Ativar som" : "Silenciar"}
            className={`fixed top-6 right-6 md:top-7 md:right-8 z-30 bg-transparent border-0 p-1 text-[#EAE6DF]/45 hover:text-[#EAE6DF]/90 transition-opacity duration-700 cursor-pointer focus:outline-none ${
              !fadingOut ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          >
            {isMuted ? (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>

          {/* Bottom contextual editorial caption */}
          <div
            className={`fixed inset-x-0 bottom-14 md:bottom-16 z-20 flex flex-col items-center px-6 text-center pointer-events-none transition-all duration-700 ease-out ${
              activeMemory && !fadingOut
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-2"
            }`}
          >
            {activeMemory && (
              <div className="max-w-2xl">
                <p
                  className="text-[10px] md:text-[11px] uppercase tracking-[0.26em] text-[#EAE6DF]/60 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {activeMemory.dateLabel} — {activeMemory.placeLabel}
                </p>
                <p
                  className="mt-2 text-lg md:text-2xl italic leading-relaxed text-[#F2EEE6]/92 drop-shadow-[0_2px_14px_rgba(0,0,0,0.95)]"
                  style={{ fontFamily: "var(--font-serif)" }}
                >
                  {activeMemory.quote}
                </p>
              </div>
            )}
          </div>

          {/* Subtle bottom scroll hint */}
          <p
            className={`fixed inset-x-0 bottom-5 z-20 text-center text-xs md:text-[13px] italic tracking-[0.06em] text-[#EAE6DF] pointer-events-none transition-opacity duration-1000 ${
              fadingOut
                ? "opacity-0"
                : hasScrolled
                  ? "opacity-[0.22]"
                  : "opacity-[0.55]"
            }`}
            style={{ fontFamily: "var(--font-serif)" }}
          >
            Role para atravessar as memórias
          </p>
        </>
      )}

      {/* Fade-to-black curtain when transitioning into Act II */}
      <div
        className={`fixed inset-0 z-30 bg-[#000000] pointer-events-none transition-opacity duration-[600ms] ease-in ${
          fadingOut ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}
