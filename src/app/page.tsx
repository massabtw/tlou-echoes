"use client";

import { useCallback, useEffect, useState } from "react";
import { AwakeningSequence } from "@/components/AwakeningSequence";
import { BlackCoda } from "@/components/BlackCoda";
import { EntryVeil } from "@/components/EntryVeil";
import { MemoryTunnel } from "@/components/MemoryTunnel";
import { audioEngine } from "@/lib/AudioEngine";

type Phase = "ENTRY" | "TUNNEL" | "AWAKENING" | "CODA";

export default function HomePage() {
  const [phase, setPhase] = useState<Phase>("ENTRY");
  const [isMuted, setIsMuted] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);

  useEffect(() => {
    audioEngine.preloadTunnel();
  }, []);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      audioEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleEnter = useCallback(() => {
    audioEngine.unlockAndStartTunnel();
    setPhase("TUNNEL");
  }, []);

  const handleDepthChange = useCallback((z: number) => {
    audioEngine.setTunnelDepth(z);
  }, []);

  const handleTunnelStartExit = useCallback(() => {
    audioEngine.cutTunnelToSilence(0.6);
  }, []);

  const handleTunnelComplete = useCallback(() => {
    setPhase("AWAKENING");
  }, []);

  const handleReturnToTunnel = useCallback(() => {
    setSessionKey((k) => k + 1);
    audioEngine.restartTunnel();
    setPhase("TUNNEL");
  }, []);

  const handleAwakeningComplete = useCallback(() => {
    setPhase("CODA");
  }, []);

  const handleRestart = useCallback(() => {
    audioEngine.stopBeyondDesolation(0.6);
    setSessionKey((k) => k + 1);
    setPhase("ENTRY");
  }, []);

  const handleReplayAwakening = useCallback(() => {
    audioEngine.stopBeyondDesolation(0.45);
    setPhase("AWAKENING");
  }, []);

  const showTunnel = phase === "ENTRY" || phase === "TUNNEL";

  return (
    <main className="relative w-screen h-screen bg-[#020303] overflow-hidden">
      {showTunnel && (
        <MemoryTunnel
          key={sessionKey}
          isEntered={phase === "TUNNEL"}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onDepthChange={handleDepthChange}
          onStartExit={handleTunnelStartExit}
          onComplete={handleTunnelComplete}
        />
      )}

      {showTunnel && (
        <EntryVeil visible={phase === "ENTRY"} onEnter={handleEnter} />
      )}

      {phase === "AWAKENING" && (
        <AwakeningSequence
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onReturnToTunnel={handleReturnToTunnel}
          onComplete={handleAwakeningComplete}
        />
      )}

      {phase === "CODA" && (
        <BlackCoda
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onRestart={handleRestart}
          onReplayAwakening={handleReplayAwakening}
        />
      )}

      {/* Subtle film grain overlay across all acts */}
      <div className="film-grain" aria-hidden="true" />
    </main>
  );
}
