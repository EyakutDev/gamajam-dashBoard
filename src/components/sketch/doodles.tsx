import rough from "roughjs";
import type { Options } from "roughjs/bin/core";
import { cn } from "@/lib/utils";

/**
 * Eskiz karalamaları: rough.js ile SUNUCUDA, tohum (seed) değeriyle deterministik üretilir.
 * Aynı sayfa her açılışta aynı görünür (yerleşim kayması yok), istemciye JS gönderilmez.
 * Tamamen dekoratiftir: ekran okuyuculardan gizli, tıklamaları engellemez.
 */

type Shape = { w: number; h: number; draw: (g: ReturnType<typeof rough.generator>, o: Options) => ReturnType<ReturnType<typeof rough.generator>["path"]>[] };

const SHAPES: Record<string, Shape> = {
  star: { w: 60, h: 60, draw: (g, o) => [g.path("M30 4 L37 22 L56 23 L41 35 L46 54 L30 43 L14 54 L19 35 L4 23 L23 22 Z", o)] },
  arrow: {
    w: 110, h: 50,
    draw: (g, o) => [g.curve([[5, 40], [35, 10], [70, 30], [100, 12]], o), g.linearPath([[86, 6], [102, 12], [92, 26]], o)],
  },
  spiral: {
    w: 70, h: 70,
    draw: (g, o) => {
      const pts: [number, number][] = [];
      for (let i = 0; i < 46; i++) {
        const a = i * 0.42;
        const r = 2 + i * 0.68;
        pts.push([35 + Math.cos(a) * r, 35 + Math.sin(a) * r]);
      }
      return [g.curve(pts, o)];
    },
  },
  gamepad: {
    w: 96, h: 60,
    draw: (g, o) => [
      g.path("M18 14 Q48 6 78 14 Q94 20 92 44 Q90 56 78 52 L66 42 L30 42 L18 52 Q6 56 4 44 Q2 20 18 14 Z", o),
      g.line(20, 28, 34, 28, o), g.line(27, 21, 27, 35, o),
      g.circle(68, 26, 7, o), g.circle(78, 32, 7, o),
    ],
  },
  bulb: {
    w: 56, h: 76,
    draw: (g, o) => [
      g.path("M28 6 Q50 8 50 30 Q50 42 40 50 L38 58 L18 58 L16 50 Q6 42 6 30 Q6 8 28 6 Z", o),
      g.line(19, 64, 37, 64, o), g.line(21, 70, 35, 70, o),
      g.linearPath([[22, 40], [26, 30], [30, 38], [34, 28]], o),
    ],
  },
  squiggle: { w: 120, h: 30, draw: (g, o) => [g.curve([[4, 15], [20, 4], [36, 26], [52, 4], [68, 26], [84, 4], [100, 26], [116, 12]], o)] },
  heartPixel: {
    w: 56, h: 50,
    draw: (g, o) => {
      const cells = ["01100110", "11111111", "11111111", "01111110", "00111100", "00011000"];
      const out: ReturnType<ReturnType<typeof rough.generator>["path"]>[] = [];
      cells.forEach((row, y) => [...row].forEach((c, x) => c === "1" && out.push(g.rectangle(4 + x * 6, 6 + y * 6, 6, 6, { ...o, roughness: 0.6 }))));
      return out;
    },
  },
  cube: {
    w: 70, h: 70,
    draw: (g, o) => [g.polygon([[10, 24], [36, 10], [62, 24], [36, 38]], o), g.linearPath([[10, 24], [10, 52], [36, 66], [62, 52], [62, 24]], o), g.line(36, 38, 36, 66, o)],
  },
  cloud: { w: 100, h: 56, draw: (g, o) => [g.path("M20 46 Q4 46 6 34 Q8 22 22 24 Q24 8 42 10 Q56 2 66 16 Q84 10 88 26 Q98 30 94 42 Q92 48 82 46 Z", o)] },
  dice: { w: 60, h: 60, draw: (g, o) => [g.rectangle(8, 8, 44, 44, o), g.circle(20, 20, 6, { ...o, fill: "currentColor" }), g.circle(30, 30, 6, { ...o, fill: "currentColor" }), g.circle(40, 40, 6, { ...o, fill: "currentColor" })] },
  pencil: { w: 110, h: 40, draw: (g, o) => [g.polygon([[8, 14], [80, 14], [100, 20], [80, 26], [8, 26]], o), g.line(80, 14, 80, 26, o), g.line(18, 14, 18, 26, o)] },
};

const NAMES = Object.keys(SHAPES);

function hashSeed(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function prng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLORS = ["var(--ink)", "var(--accent)", "var(--pine)", "var(--kraft)", "var(--info)"];

export function Doodle({ name, seed = 1, color = "var(--ink)", size = 1, className, style }: { name: keyof typeof SHAPES | string; seed?: number; color?: string; size?: number; className?: string; style?: React.CSSProperties }) {
  const shape = SHAPES[name] ?? SHAPES.star;
  const g = rough.generator();
  const drawables = shape.draw(g, { seed: (seed % 2 ** 31) + 1, roughness: 1.6, bowing: 1.4, strokeWidth: 1.8, stroke: "currentColor" });
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={shape.w * size}
      height={shape.h * size}
      viewBox={`0 0 ${shape.w} ${shape.h}`}
      className={cn("pointer-events-none select-none", className)}
      style={{ color, overflow: "visible", ...style }}
    >
      {drawables.flatMap((d, i) =>
        g.toPaths(d).map((p, j) => (
          <path key={`${i}-${j}`} d={p.d} stroke={p.stroke === "none" ? "none" : "currentColor"} strokeWidth={p.strokeWidth} fill={p.fill && p.fill !== "none" ? "currentColor" : "none"} strokeLinecap="round" strokeLinejoin="round" />
        )),
      )}
    </svg>
  );
}

/**
 * Bir kapsayıcının kenar boşluklarına rastgele (ama tohumla sabit) karalamalar serpiştirir.
 * Kapsayıcı `relative` olmalıdır. Küçük ekranlarda içerikle çakışmasın diye gizlenir.
 */
export function Doodles({ seed, count = 6, className, opacity = 0.55 }: { seed: string; count?: number; className?: string; opacity?: number }) {
  const rnd = prng(hashSeed(seed));
  const items = Array.from({ length: count }, (_, i) => {
    const left = i % 2 === 0;
    const name = NAMES[Math.floor(rnd() * NAMES.length)];
    const top = 4 + ((i / count) * 88 + rnd() * (80 / count));
    const x = 0.4 + rnd() * 1.2;
    const rot = Math.round(rnd() * 40 - 20);
    // Kenar boşluğuna sığsın: en fazla ~68px genişlik
    const shape = SHAPES[name];
    const size = Math.min(0.6 + rnd() * 0.4, 68 / shape.w);
    const color = COLORS[Math.floor(rnd() * COLORS.length)];
    return { name, top, x, left, rot, size, color, s: Math.floor(rnd() * 1e6) };
  });
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 hidden overflow-hidden xl:block", className)} style={{ opacity }}>
      {items.map((it, i) => (
        <Doodle
          key={i}
          name={it.name}
          seed={it.s}
          color={it.color}
          size={it.size}
          className="absolute"
          style={{ top: `${it.top}%`, [it.left ? "left" : "right"]: `${it.x}%`, transform: `rotate(${it.rot}deg)` }}
        />
      ))}
    </div>
  );
}

/** Kalemle çizilmiş alt çizgi (başlık vurgusu) */
export function Scribble({ seed = 3, className }: { seed?: number; className?: string }) {
  return <Doodle name="squiggle" seed={seed} color="var(--accent)" className={className} />;
}
