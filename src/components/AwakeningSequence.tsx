"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AWAKENING_SUBTITLES, TimedSubtitle } from "@/data/story";
import { audioEngine } from "@/lib/AudioEngine";

interface AwakeningSequenceProps {
  isMuted: boolean;
  onToggleMute: () => void;
  onReturnToTunnel: () => void;
  onComplete: () => void;
}

type Stage = "07" | "RUPTURE" | "08a" | "08b" | "09";

function findActiveSubtitle(cues: TimedSubtitle[], t: number): string | null {
  const hit = cues.find((c) => t >= c.start && t <= c.end);
  return hit ? hit.text : null;
}

export function AwakeningSequence({
  isMuted,
  onToggleMute,
  onReturnToTunnel,
  onComplete,
}: AwakeningSequenceProps) {
  const [stage, setStage] = useState<Stage>("07");
  const [isPaused, setIsPaused] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);

  // Opacity states for smooth crossfades & black dissolves
  const [op07, setOp07] = useState(0);
  const [op08a, setOp08a] = useState(0);
  const [op08b, setOp08b] = useState(0);
  const [op09, setOp09] = useState(0);

  // Rupture intertitle beats
  const [rupLine1, setRupLine1] = useState(false);
  const [rupLine2, setRupLine2] = useState(false);
  const [rupFadeOut, setRupFadeOut] = useState(false);

  // Active subtitles
  const [sub07, setSub07] = useState(false);
  const [sub08a, setSub08a] = useState<string | null>(null);
  const [sub08b, setSub08b] = useState<string | null>(null);
  const [renderedPorchSub, setRenderedPorchSub] = useState<string | null>(null);
  const porchFadeTimerRef = useRef<number | null>(null);

  const activePorchSub = stage === "08a" ? sub08a : stage === "08b" ? sub08b : null;

  const setPorchCaption = useCallback((next: string | null) => {
    if (porchFadeTimerRef.current !== null) {
      window.clearTimeout(porchFadeTimerRef.current);
      porchFadeTimerRef.current = null;
    }
    if (next) {
      setRenderedPorchSub(next);
    } else {
      porchFadeTimerRef.current = window.setTimeout(() => {
        setRenderedPorchSub(null);
      }, 260);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (porchFadeTimerRef.current !== null) {
        window.clearTimeout(porchFadeTimerRef.current);
      }
    };
  }, []);

  const v07Ref = useRef<HTMLVideoElement | null>(null);
  const v08aRef = useRef<HTMLVideoElement | null>(null);
  const v08bRef = useRef<HTMLVideoElement | null>(null);
  const v09Ref = useRef<HTMLVideoElement | null>(null);

  const stageRef = useRef<Stage>(stage);
  const pausedRef = useRef<boolean>(isPaused);
  const mutedRef = useRef<boolean>(isMuted);
  const transitionedRef = useRef<Record<string, boolean>>({});
  const hideTimerRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    mutedRef.current = isMuted;
    if (v07Ref.current) v07Ref.current.volume = isMuted ? 0 : 1.0;
    if (v08aRef.current) v08aRef.current.volume = isMuted ? 0 : 1.0;
    if (v08bRef.current) v08bRef.current.volume = isMuted ? 0 : 1.0;
    if (v09Ref.current) {
      const v = v09Ref.current;
      const base = isMuted ? 0 : 0.25;
      if (v.duration && v.duration - v.currentTime <= 4.0) {
        const k = Math.max(0, (v.duration - v.currentTime) / 4.0);
        v.volume = base * k;
      } else {
        v.volume = base;
      }
    }
  }, [isMuted]);

  const finishSequence = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    [v07Ref, v08aRef, v08bRef, v09Ref].forEach((r) => {
      if (r.current) r.current.pause();
    });
    // Ensure Beyond Desolation is running smoothly even if user skipped straight here
    audioEngine.startBeyondDesolation(2.8);
    onComplete();
  }, [onComplete]);

  // Pure cinema mode: hidden at start, auto-hides controls & cursor after 2.0s idle.
  // Never triggered by clip/stage transitions.
  useEffect(() => {
    const show = () => {
      setControlsVisible(true);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2000);
    };
    window.addEventListener("mousemove", show, { passive: true });
    window.addEventListener("touchstart", show, { passive: true });
    window.addEventListener("keydown", show);
    return () => {
      window.removeEventListener("mousemove", show);
      window.removeEventListener("touchstart", show);
      window.removeEventListener("keydown", show);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  // Helper to safely start a video clip
  const playClip = useCallback((el: HTMLVideoElement | null, vol: number) => {
    if (!el) return;
    el.muted = false;
    el.volume = mutedRef.current ? 0 : vol;
    if (!pausedRef.current) {
      el.play().catch(() => {
        // Fallback if browser blocks unmuted autoplay unexpectedly
        el.muted = true;
        el.play().catch(() => {});
      });
    }
  }, []);

  // Scene 07 boot
  useEffect(() => {
    if (stage !== "07") return;
    transitionedRef.current["07"] = false;
    const v = v07Ref.current;
    if (v) {
      v.currentTime = 0;
      playClip(v, 1.0);
    }
    const fadeIn = window.requestAnimationFrame(() => {
      setSub07(false);
      window.requestAnimationFrame(() => setOp07(1));
    });
    return () => window.cancelAnimationFrame(fadeIn);
  }, [stage, playClip]);

  // Rupture intertitle timeline (pause-aware, 4.8s total)
  useEffect(() => {
    if (stage !== "RUPTURE") return;

    let elapsed = 0;
    let last = performance.now();
    let initialized = false;
    let raf = 0;

    const tick = (now: number) => {
      if (!initialized) {
        initialized = true;
        setRupLine1(false);
        setRupLine2(false);
        setRupFadeOut(false);
      }
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (!pausedRef.current) {
        elapsed += dt;
        if (elapsed >= 0.3) setRupLine1(true);
        if (elapsed >= 1.9) setRupLine2(true);
        if (elapsed >= 4.3) setRupFadeOut(true);
        if (elapsed >= 4.8) {
          setStage("08a");
          return;
        }
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [stage]);

  // Scene 08a boot (preload 08b)
  useEffect(() => {
    if (stage !== "08a") return;
    transitionedRef.current["08a"] = false;
    const v = v08aRef.current;
    if (v) {
      v.currentTime = 0;
      playClip(v, 1.0);
    }
    if (v08bRef.current) {
      v08bRef.current.load();
    }
    const fadeIn = window.requestAnimationFrame(() => {
      setSub08a(null);
      window.requestAnimationFrame(() => setOp08a(1));
    });
    return () => window.cancelAnimationFrame(fadeIn);
  }, [stage, playClip]);

  // Scene 08b boot (preload 09)
  useEffect(() => {
    if (stage !== "08b") return;
    transitionedRef.current["08b"] = false;
    const v = v08bRef.current;
    if (v) {
      if (v.currentTime > 0.4) v.currentTime = 0;
      playClip(v, 1.0);
    }
    if (v09Ref.current) {
      v09Ref.current.load();
    }
    const fadeIn = window.requestAnimationFrame(() => {
      setSub08b(null);
      window.requestAnimationFrame(() => setOp08b(1));
    });
    return () => window.cancelAnimationFrame(fadeIn);
  }, [stage, playClip]);

  // Scene 09 boot + start Beyond Desolation
  useEffect(() => {
    if (stage !== "09") return;
    transitionedRef.current["09"] = false;
    const v = v09Ref.current;
    if (v) {
      if (v.currentTime > 0.4) v.currentTime = 0;
      playClip(v, 0.25);
    }
    audioEngine.startBeyondDesolation(3.5);
    const fadeIn = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setOp09(1));
    });
    return () => window.cancelAnimationFrame(fadeIn);
  }, [stage, playClip]);

  // Toggle play/pause on the active video
  const handleTogglePause = () => {
    const next = !isPaused;
    setIsPaused(next);
    const map: Record<Stage, HTMLVideoElement | null> = {
      "07": v07Ref.current,
      RUPTURE: null,
      "08a": v08aRef.current,
      "08b": v08bRef.current,
      "09": v09Ref.current,
    };
    const active = map[stageRef.current];
    if (active) {
      if (next) active.pause();
      else active.play().catch(() => {});
    }
  };

  // Skip to next stage cleanly
  const handleSkip = () => {
    setIsPaused(false);
    if (stage === "07") {
      v07Ref.current?.pause();
      setOp07(0);
      setSub07(false);
      setStage("RUPTURE");
    } else if (stage === "RUPTURE") {
      setStage("08a");
    } else if (stage === "08a") {
      v08aRef.current?.pause();
      setOp08a(0);
      setSub08a(null);
      setPorchCaption(null);
      setStage("08b");
    } else if (stage === "08b") {
      v08bRef.current?.pause();
      setOp08b(0);
      setSub08b(null);
      setPorchCaption(null);
      setStage("09");
    } else if (stage === "09") {
      finishSequence();
    }
  };

  const handleReturn = () => {
    [v07Ref, v08aRef, v08bRef, v09Ref].forEach((r) => r.current?.pause());
    onReturnToTunnel();
  };

  // Space bar pauses/resumes current video
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " ") {
        e.preventDefault();
        handleTogglePause();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Event handlers per video
  const handle07Time = () => {
    const v = v07Ref.current;
    if (!v || stageRef.current !== "07") return;
    const t = v.currentTime;
    const cue = AWAKENING_SUBTITLES.scene07;
    setSub07(t >= cue.start && t <= cue.end);
    if (v.duration && v.duration - t <= 0.85 && !transitionedRef.current["07"]) {
      transitionedRef.current["07"] = true;
      setOp07(0);
      setSub07(false);
      window.setTimeout(() => {
        if (stageRef.current === "07") {
          v.pause();
          setStage("RUPTURE");
        }
      }, 780);
    }
  };

  const handle07Ended = () => {
    if (stageRef.current !== "07") return;
    setOp07(0);
    setSub07(false);
    setStage("RUPTURE");
  };

  const handle08aTime = () => {
    const v = v08aRef.current;
    if (!v || stageRef.current !== "08a") return;
    const next = findActiveSubtitle(AWAKENING_SUBTITLES.scene08a, v.currentTime);
    setSub08a(next);
    setPorchCaption(next);

    if (
      v.duration &&
      v.duration - v.currentTime <= 0.55 &&
      !transitionedRef.current["08a"]
    ) {
      transitionedRef.current["08a"] = true;
      setSub08a(null);
      setPorchCaption(null);
      setOp08a(0);
      // Crossfade straight into 08b without black gap
      setStage("08b");
      window.setTimeout(() => v.pause(), 600);
    }
  };

  const handle08aEnded = () => {
    if (stageRef.current === "08a" && !transitionedRef.current["08a"]) {
      transitionedRef.current["08a"] = true;
      setSub08a(null);
      setPorchCaption(null);
      setOp08a(0);
      setStage("08b");
    }
  };

  const handle08bTime = () => {
    const v = v08bRef.current;
    if (!v || stageRef.current !== "08b") return;
    const next = findActiveSubtitle(AWAKENING_SUBTITLES.scene08b, v.currentTime);
    setSub08b(next);
    setPorchCaption(next);

    if (
      v.duration &&
      v.duration - v.currentTime <= 0.65 &&
      !transitionedRef.current["08b"]
    ) {
      transitionedRef.current["08b"] = true;
      setSub08b(null);
      setPorchCaption(null);
      setOp08b(0);
      setStage("09");
      window.setTimeout(() => v.pause(), 680);
    }
  };

  const handle08bEnded = () => {
    if (stageRef.current === "08b" && !transitionedRef.current["08b"]) {
      transitionedRef.current["08b"] = true;
      setSub08b(null);
      setPorchCaption(null);
      setOp08b(0);
      setStage("09");
    }
  };

  const handle09Time = () => {
    const v = v09Ref.current;
    if (!v || stageRef.current !== "09") return;
    if (v.duration && v.duration - v.currentTime <= 4.0) {
      const k = Math.max(0, (v.duration - v.currentTime) / 4.0);
      setOp09(k);
      v.volume = mutedRef.current ? 0 : 0.25 * k;
    }
  };

  const handle09Ended = () => {
    if (stageRef.current === "09") {
      finishSequence();
    }
  };

  return (
    <div
      className={`fixed inset-0 z-20 bg-[#000000] overflow-hidden ${
        controlsVisible ? "cursor-default" : "cursor-none"
      }`}
    >
      {/* Scene 07 — Broken Guitar (real dead-string audio, zero music) */}
      <video
        ref={v07Ref}
        src="/media/07-broken-guitar.mp4"
        playsInline
        preload="auto"
        onTimeUpdate={handle07Time}
        onEnded={handle07Ended}
        className={`fixed inset-0 w-full h-full object-cover transition-opacity duration-[800ms] ease-out ${
          stage === "07" ? "pointer-events-auto" : "pointer-events-none"
        }`}
        style={{ opacity: stage === "07" ? op07 : 0 }}
      />

      {/* Scene 08a — Porch ("I would do it all over again") */}
      <video
        ref={v08aRef}
        src="/media/08a-porch-again.mp4"
        playsInline
        preload="auto"
        onTimeUpdate={handle08aTime}
        onEnded={handle08aEnded}
        className="fixed inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-[550ms] ease-out"
        style={{ opacity: op08a }}
      />

      {/* Scene 08b — Porch ("I would like to try" / "I'd like that") */}
      <video
        ref={v08bRef}
        src="/media/08b-porch-forgive.mp4"
        playsInline
        preload="auto"
        onTimeUpdate={handle08bTime}
        onEnded={handle08bEnded}
        className="fixed inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-[600ms] ease-out"
        style={{ opacity: op08b }}
      />

      {/* Scene 09 — Guitar left by the window + Beyond Desolation */}
      <video
        ref={v09Ref}
        src="/media/09-guitar-window.mp4"
        playsInline
        preload="auto"
        onTimeUpdate={handle09Time}
        onEnded={handle09Ended}
        className="fixed inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-200 ease-linear"
        style={{ opacity: op09 }}
      />

      {/* Soft cinematic bottom gradient covering burned-in English subtitles on 08a & 08b */}
      <div
        className={`fixed inset-x-0 bottom-0 h-[24vh] z-[25] pointer-events-none transition-opacity duration-500 ${
          stage === "08a" || stage === "08b" ? "opacity-100" : "opacity-0"
        }`}
        style={{
          background:
            "linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.96) 26%, rgba(0,0,0,0.52) 60%, rgba(0,0,0,0) 100%)",
        }}
      />

      {/* Subtle bottom gradient for Scene 07 legibility */}
      <div
        className={`fixed inset-x-0 bottom-0 h-[22vh] z-[25] pointer-events-none transition-opacity duration-[250ms] ${
          stage === "07" && sub07 ? "opacity-100" : "opacity-0"
        }`}
        style={{
          background:
            "linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.35) 55%, rgba(0,0,0,0) 100%)",
        }}
      />

      {/* Scene 07 caption */}
      <div
        className={`fixed inset-x-0 bottom-10 md:bottom-12 z-30 flex justify-center px-6 text-center pointer-events-none transition-all duration-[250ms] ease-out ${
          stage === "07" && sub07
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-1.5"
        }`}
      >
        <p
          className="max-w-2xl text-lg md:text-2xl italic text-[#F2EEE6]/92 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]"
          style={{ fontFamily: "var(--font-serif)" }}
        >
          {AWAKENING_SUBTITLES.scene07.text}
        </p>
      </div>

      {/* Rupture Intertitle on pure #000000 */}
      {stage === "RUPTURE" && (
        <div
          className={`fixed inset-0 z-30 flex flex-col items-center justify-center px-6 text-center bg-[#000000] transition-opacity duration-500 ${
            rupFadeOut ? "opacity-0" : "opacity-100"
          }`}
        >
          <p
            className={`max-w-2xl text-xl md:text-3xl italic leading-relaxed text-[#EAE6DF]/90 transition-all duration-[900ms] ease-out ${
              rupLine1
                ? "opacity-100 blur-0 translate-y-0"
                : "opacity-0 blur-[6px] translate-y-2"
            }`}
            style={{ fontFamily: "var(--font-serif)" }}
          >
            {AWAKENING_SUBTITLES.rupture.line1}
          </p>
          <p
            className={`mt-4 max-w-2xl text-xl md:text-3xl italic leading-relaxed text-[#EAE6DF]/78 transition-all duration-[900ms] ease-out ${
              rupLine2
                ? "opacity-100 blur-0 translate-y-0"
                : "opacity-0 blur-[6px] translate-y-2"
            }`}
            style={{ fontFamily: "var(--font-serif)" }}
          >
            {AWAKENING_SUBTITLES.rupture.line2}
          </p>
        </div>
      )}

      {/* Porch PT-BR timed subtitles (08a & 08b) with smooth 250ms fade */}
      <div
        className={`fixed inset-x-0 bottom-8 md:bottom-10 z-30 flex justify-center px-6 text-center pointer-events-none transition-opacity duration-[250ms] ease-out ${
          activePorchSub ? "opacity-100" : "opacity-0"
        }`}
      >
        {renderedPorchSub && (
          <p
            className="max-w-3xl text-lg md:text-2xl italic leading-snug text-[#F2EEE6] drop-shadow-[0_2px_14px_rgba(0,0,0,0.98)]"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            {renderedPorchSub}
          </p>
        )}
      </div>

      {/* Hover-only minimal cinema controls */}
      <div
        className={`fixed inset-x-0 top-0 z-40 flex items-center justify-between px-6 md:px-8 pt-6 transition-opacity duration-500 ${
          controlsVisible
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
        style={{
          background:
            "linear-gradient(to bottom, rgba(0,0,0,0.58) 0%, rgba(0,0,0,0) 100%)",
        }}
      >
        <button
          type="button"
          onClick={handleReturn}
          className="echo-link text-xs md:text-sm italic tracking-[0.04em] text-[#EAE6DF]/65 hover:text-[#EAE6DF]"
          style={{ fontFamily: "var(--font-serif)" }}
        >
          Voltar às memórias
        </button>

        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={handleTogglePause}
            aria-label={isPaused ? "Continuar" : "Pausar"}
            className="bg-transparent border-0 p-1 text-[#EAE6DF]/65 hover:text-[#EAE6DF] transition-colors cursor-pointer focus:outline-none"
          >
            {isPaused ? (
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="6 4 20 12 6 20 6 4" />
              </svg>
            ) : (
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="8" y1="5" x2="8" y2="19" />
                <line x1="16" y1="5" x2="16" y2="19" />
              </svg>
            )}
          </button>

          <button
            type="button"
            onClick={handleSkip}
            className="echo-link text-xs md:text-sm italic tracking-[0.04em] text-[#EAE6DF]/65 hover:text-[#EAE6DF]"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            Pular cena
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? "Ativar som" : "Silenciar"}
            className="bg-transparent border-0 p-1 text-[#EAE6DF]/65 hover:text-[#EAE6DF] transition-colors cursor-pointer focus:outline-none"
          >
            {isMuted ? (
              <svg
                width="17"
                height="17"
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
                width="17"
                height="17"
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
        </div>
      </div>
    </div>
  );
}
