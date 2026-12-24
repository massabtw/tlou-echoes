"use client";

import { useEffect, useState } from "react";

interface EntryVeilProps {
  visible: boolean;
  onEnter: () => void;
}

export function EntryVeil({ visible, onEnter }: EntryVeilProps) {
  const [mounted, setMounted] = useState(visible);
  const [fading, setFading] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setFading(false);
      return;
    }
    setFading(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
    }, 1350);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!mounted) return null;

  const handleEnter = () => {
    if (fading) return;
    onEnter();
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center px-6 text-center transition-opacity duration-[1300ms] ease-out ${
        fading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      style={{
        background:
          "radial-gradient(ellipse at 50% 48%, rgba(2, 3, 3, 0.28) 0%, rgba(2, 3, 3, 0.62) 62%, rgba(2, 3, 3, 0.88) 100%)",
      }}
      onClick={handleEnter}
      role="dialog"
      aria-label="Abertura — The Last of Us: Echoes"
    >
      <div
        className="flex flex-col items-center max-w-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {!logoFailed ? (
          <img
            src="/images/tlou-logo.svg"
            alt="The Last of Us"
            onError={() => setLogoFailed(true)}
            className="w-[260px] sm:w-[360px] md:w-[440px] max-w-[85vw] h-auto brightness-0 invert opacity-95 select-none pointer-events-none"
            style={{
              filter:
                "brightness(0) invert(0.92) drop-shadow(0 6px 28px rgba(0, 0, 0, 0.85))",
            }}
            draggable={false}
          />
        ) : (
          <h1
            className="text-4xl sm:text-6xl md:text-7xl font-bold uppercase tracking-[-0.02em] text-[#EAE6DF]/92 drop-shadow-[0_6px_28px_rgba(0,0,0,0.85)]"
            style={{
              fontFamily: "var(--font-display)",
              transform: "scaleY(1.22)",
            }}
          >
            The Last of Us
          </h1>
        )}

        <p
          className="mt-7 text-base md:text-lg italic tracking-[0.02em] text-[#EAE6DF]/70 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]"
          style={{ fontFamily: "var(--font-serif)" }}
        >
          Dentro da memória de quem não soube esquecer.
        </p>

        <button
          type="button"
          onClick={handleEnter}
          className="echo-link mt-11 text-base md:text-lg italic tracking-[0.06em] text-[#EAE6DF]/85 hover:text-[#FFFFFF] animate-subtle-pulse"
          style={{ fontFamily: "var(--font-serif)" }}
        >
          Entrar com fones
        </button>
      </div>
    </div>
  );
}
