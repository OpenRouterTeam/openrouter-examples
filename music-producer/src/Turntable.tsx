import type { RefObject } from "react";

import { useEffect, useRef } from "react";

function landscape(
  ctx: CanvasRenderingContext2D,
  width: number,
  time: number,
  bins: Uint8Array,
): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, 400);
  gradient.addColorStop(0, "#ffbd73");
  gradient.addColorStop(0.38, "#ff6645");
  gradient.addColorStop(0.75, "#cb78ff");
  gradient.addColorStop(1, "#6658ea");
  ctx.fillStyle = "#11101d";
  ctx.fillRect(0, 0, width, 400);
  ctx.strokeStyle = gradient;
  ctx.lineWidth = 1.4;
  for (let row = 0; row < 56; row++) {
    ctx.beginPath();
    for (let x = 0; x <= width + 3; x += 3) {
      const distance = Math.abs(x - width / 2) / width;
      const band = (bins[Math.floor(distance * 160)] ?? 0) / 255;
      const phase = (x / width) * 11 + row * 0.055;
      const ridge =
        Math.sin(phase + time) * 48 +
        Math.cos(phase * 2.5 - time) * 19 +
        Math.sin(phase * 4 + time) * 8;
      const y =
        135 +
        row * 5 +
        ridge * (1 + band * 0.7) -
        band * 64 * Math.sin(row * 0.07);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.lineTo(width, 500);
    ctx.lineTo(0, 500);
    ctx.fill();
  }
}

export function Turntable({
  cover,
  lessBass,
  player,
  busy,
}: {
  cover?: string;
  lessBass: boolean;
  player: RefObject<HTMLAudioElement | null>;
  busy: boolean;
}): React.JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const art = useRef<HTMLImageElement | null>(null);
  const rendering = useRef(busy);
  const shelf = useRef<BiquadFilterNode | null>(null);
  const gain = useRef(0);
  useEffect(() => {
    gain.current = lessBass ? -16 : 0;
    const filter = shelf.current;
    if (filter)
      filter.gain.setTargetAtTime(
        gain.current,
        filter.context.currentTime,
        0.02,
      );
  }, [lessBass]);
  useEffect(() => {
    rendering.current = busy;
  }, [busy]);
  useEffect(() => {
    const image = new Image();
    art.current = null;
    image.onload = () => {
      art.current = image;
    };
    if (cover) image.src = cover;
    return () => {
      image.onload = null;
    };
  }, [cover]);
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    const audio = player.current;
    if (!element || !ctx || !audio) return;
    let graph: AudioContext | undefined;
    let analyser: AnalyserNode | undefined;
    const start = (): void => {
      if (!graph) {
        graph = new AudioContext();
        analyser = graph.createAnalyser();
        analyser.fftSize = 512;
        const filter = graph.createBiquadFilter();
        filter.type = "lowshelf";
        filter.frequency.value = 180;
        filter.gain.value = gain.current;
        shelf.current = filter;
        graph
          .createMediaElementSource(audio)
          .connect(filter)
          .connect(analyser)
          .connect(graph.destination);
      }
      void graph.resume();
    };
    audio.addEventListener("play", start);
    const bins = new Uint8Array(256);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      last = -100;
    let previousWidth = 0;
    let previousImage: HTMLImageElement | null = null;
    let previousTime = -1;
    const draw = (now: number): void => {
      frame = requestAnimationFrame(draw);
      if (now - last < 33) return;
      last = now;
      const width = Math.max(
        510,
        Math.round(
          (element.clientWidth * 400) / Math.max(1, element.clientHeight),
        ),
      );
      if (
        width === previousWidth &&
        art.current === previousImage &&
        previousTime === audio.currentTime &&
        (motion.matches || (!rendering.current && audio.paused))
      )
        return;
      previousWidth = width;
      previousTime = audio.currentTime;
      previousImage = art.current;
      if (element.width !== width) element.width = width;
      if (!motion.matches) analyser?.getByteFrequencyData(bins);
      const time = motion.matches
        ? 0
        : audio.currentTime * 0.4 + (rendering.current ? now * 0.001 : 0);
      landscape(ctx, width, time, bins);
      ctx.save();
      ctx.translate(width / 2, 200);
      ctx.rotate(motion.matches ? 0 : audio.currentTime * 1.75);
      ctx.fillStyle = "#0c0b13";
      ctx.beginPath();
      ctx.arc(0, 0, 170, 0, Math.PI * 2);
      ctx.fill();
      const sheen = ctx.createConicGradient(0, 0, 0);
      for (let i = 0; i <= 8; i++)
        sheen.addColorStop(i / 8, i % 4 === 1 ? "#a699b7" : "#302d3a");
      ctx.strokeStyle = sheen;
      for (let r = 94; r <= 169; r += 2.6) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 88, 0, Math.PI * 2);
      ctx.clip();
      if (art.current) ctx.drawImage(art.current, -88, -88, 176, 176);
      else {
        ctx.fillStyle = "#ff6749";
        ctx.fillRect(-88, -88, 176, 176);
        ctx.fillStyle = "#ffe4a7";
        for (let i = 0; i < 32; i++) {
          ctx.rotate(Math.PI / 16);
          ctx.fillRect(18, 0, 75, 3);
        }
      }
      ctx.fillStyle = "#11101d";
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      audio.removeEventListener("play", start);
      void graph?.close();
    };
  }, [player]);
  return (
    <canvas aria-hidden="true" className="vinyl" height={400} ref={canvas} />
  );
}
