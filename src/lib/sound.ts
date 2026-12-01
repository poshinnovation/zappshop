"use client";

/**
 * Notification sounds made with the Web Audio API (no files to load).
 * Browsers only allow sound after the person has tapped/clicked the page once,
 * so call unlockSound() from a tap, or rely on the first-tap listener below.
 */

let ctx: AudioContext | null = null;
const listeners = new Set<() => void>();

function audio() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    ctx.onstatechange = () => listeners.forEach((l) => l());
  }
  return ctx;
}

export function soundReady() {
  return audio()?.state === "running";
}

export async function unlockSound() {
  const a = audio();
  if (a && a.state !== "running") await a.resume().catch(() => {});
  listeners.forEach((l) => l());
  return soundReady();
}

export function onSoundState(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

if (typeof window !== "undefined") {
  const first = () => {
    unlockSound();
    window.removeEventListener("pointerdown", first);
    window.removeEventListener("keydown", first);
  };
  window.addEventListener("pointerdown", first);
  window.addEventListener("keydown", first);
}

function tone(a: AudioContext, freq: number, start: number, dur: number, vol = 0.22, type: OscillatorType = "sine") {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  o.connect(g);
  g.connect(a.destination);
  const t = a.currentTime + start;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/**
 * "order"  – loud 3-note bell for a new order (dashboard + kitchen)
 * "ready"  – soft 2-note chime for the customer when food is ready
 */
export function playSound(kind: "order" | "ready" = "order") {
  const a = audio();
  if (!a) return;
  if (a.state !== "running") a.resume().catch(() => {});
  if (kind === "order") {
    tone(a, 880, 0, 0.35, 0.3, "triangle");
    tone(a, 1175, 0.18, 0.35, 0.3, "triangle");
    tone(a, 1568, 0.36, 0.6, 0.3, "triangle");
    tone(a, 880, 0.9, 0.35, 0.25, "triangle");
    tone(a, 1175, 1.08, 0.35, 0.25, "triangle");
    tone(a, 1568, 1.26, 0.7, 0.25, "triangle");
  } else {
    tone(a, 1046, 0, 0.4, 0.2);
    tone(a, 1318, 0.2, 0.6, 0.2);
  }
  if ("vibrate" in navigator) navigator.vibrate?.(kind === "order" ? [200, 100, 200] : [150, 80, 150]);
}
