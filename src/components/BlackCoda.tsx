"use client";

import { useEffect, useState } from "react";
import { CODA_BEATS } from "@/data/story";

interface BlackCodaProps {
  isMuted: boolean;
  onToggleMute: () => void;
  onRestart: () => void;
  onReplayAwakening: () => void;
}

type CodaStage = "beat1" | "gap1" | "beat2" | "gap2" | "beat3";

export function BlackCoda({
  isMuted,
  onToggleMute,
  onRestart,
  onReplayAwakening,
}: BlackCodaProps) {
  const [stage, setStage] = useState<CodaStage>("beat1");
  const [showActions, setShowActions] = useState(false);
  const [emblemFailed, setEmblemFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [cursorActive, setCursorActive] = useState(false);

  useEffect(() => {
    const timers: number[] = [];
    // Beat 1 visible ~4.5s
    timers.push(window.setTimeout(() => setStage("gap1"), 4800));
    // Beat 2 visible ~4.5s
    timers.push(window.setTimeout(() => setStage("beat2"), 5600));
    timers.push(window.setTimeout(() => setStage("gap2"), 10200));
    // Beat 3 stays fixed
    timers.push(window.setTimeout(() => setStage("beat3"), 11100));
    timers.push(window.setTimeout(() => setShowActions(true), 12300));
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // Pure cinema mode: auto-hide controls & cursor after 2s idle during Beats 1 & 2.
  // Once Beat 3 actions appear, keep the cursor normal on pointer movement for frictionless clicking.
  useEffect(() => {
    let hideTimer: number | null = null;
    const isFinalInteractive = stage === "beat3" && showActions;

    const handleActivity = () => {
      setControlsVisible(true);
      setCursorActive(true);
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
      if (!isFinalInteractive) {
        hideTimer = window.setTimeout(() => {
          setControlsVisible(false);
          setCursorActive(false);
        }, 2000);
      }
    };

    window.addEventListener("mousemove", handleActivity, { passive: true });
    window.addEventListener("touchstart", handleActivity, { passive: true });
    window.addEventListener("keydown", handleActivity);
    return () => {
      window.removeEventListener("mousemove", handleActivity);
      window.removeEventListener("touchstart", handleActivity);
      window.removeEventListener("keydown", handleActivity);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
    };
  }, [stage, showActions]);

  const showCursor = cursorActive || (stage === "beat3" && showActions && controlsVisible);

  return (
    <div
      className={`fixed inset-0 z-30 flex items-center justify-center bg-[#000000] px-6 text-center overflow-hidden ${
        showCursor ? "cursor-default" : "cursor-none"
      }`}
    >
      {/* Top-right borderless sound toggle */}
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={isMuted ? "Ativar som" : "Silenciar"}
        className={`fixed top-6 right-6 md:top-7 md:right-8 z-40 bg-transparent border-0 p-1 text-[#EAE6DF]/45 hover:text-[#EAE6DF]/90 transition-opacity duration-500 cursor-pointer focus:outline-none ${
          controlsVisible
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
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

      {/* Beat 1 */}
      <div
        className={`absolute inset-x-0 px-6 flex justify-center transition-all duration-[950ms] ease-out ${
          stage === "beat1"
            ? "opacity-100 blur-0 translate-y-0"
            : "opacity-0 blur-[6px] translate-y-2 pointer-events-none"
        }`}
      >
        <p
          className="max-w-2xl text-xl md:text-3xl italic leading-relaxed text-[#EAE6DF]/90"
          style={{ fontFamily: "var(--font-serif)" }}
        >
          {CODA_BEATS.beat1}
        </p>
      </div>

      {/* Beat 2 */}
      <div
        className={`absolute inset-x-0 px-6 flex justify-center transition-all duration-[950ms] ease-out ${
          stage === "beat2"
            ? "opacity-100 blur-0 translate-y-0"
            : "opacity-0 blur-[6px] translate-y-2 pointer-events-none"
        }`}
      >
        <p
          className="max-w-2xl text-xl md:text-3xl italic leading-relaxed text-[#EAE6DF]/90"
          style={{ fontFamily: "var(--font-serif)" }}
        >
          {CODA_BEATS.beat2}
        </p>
      </div>

      {/* Beat 3 — Permanent ending */}
      <div
        className={`flex flex-col items-center max-w-3xl transition-all duration-[1200ms] ease-out ${
          stage === "beat3"
            ? "opacity-100 blur-0 translate-y-0"
            : "opacity-0 blur-[6px] translate-y-3 pointer-events-none"
        }`}
      >
        {!emblemFailed && (
          <img
            src="/images/fireflies-logo.svg"
            alt="Vagalumes"
            onError={() => setEmblemFailed(true)}
            className="w-14 md:w-16 h-auto brightness-0 invert opacity-75 mb-8 select-none pointer-events-none"
            style={{ filter: "brightness(0) invert(0.9)" }}
            draggable={false}
          />
        )}

        <p
          className="text-lg md:text-2xl italic tracking-[0.02em] text-[#EAE6DF]/65"
          style={{ fontFamily: "var(--font-serif)" }}
        >
          {CODA_BEATS.beat3Top}
        </p>

        <h2
          className="mt-4 text-2xl md:text-5xl font-light uppercase tracking-[0.26em] text-[#EAE6DF]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {CODA_BEATS.beat3Main}
        </h2>

        <div
          className={`mt-14 flex items-center justify-center gap-10 transition-opacity duration-[1100ms] ease-out ${
            showActions ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        >
          <button
            type="button"
            onClick={onRestart}
            className="echo-link text-sm md:text-base italic tracking-[0.06em] text-[#EAE6DF]/55 hover:text-[#EAE6DF]"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            Recomeçar
          </button>
          <button
            type="button"
            onClick={onReplayAwakening}
            className="echo-link text-sm md:text-base italic tracking-[0.06em] text-[#EAE6DF]/38 hover:text-[#EAE6DF]/85"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            Rever despertar
          </button>
        </div>
      </div>
    </div>
  );
}
