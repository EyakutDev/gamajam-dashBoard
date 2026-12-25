import { cn } from "@/lib/utils";

/**
 * Sayfa kenarlarına serpilen küçük piksel süsler (kasabadan kopmuş parçalar). Sunucuda, tohumla deterministik
 * yerleşir; dekoratiftir, ekran okuyucudan gizlidir ve tıklamayı engellemez.
 */
const INK: Record<string, string> = { k: "#1b2c25", r: "#c4452b", o: "#e0663c", y: "#f2b134", l: "#ffe9b0", w: "#fff8e6", g: "#5f8f3f", d: "#416a2f", t: "#3f7d6b", b: "#7d4d2c", s: "#8d9488" };
const ART: Record<string, string[]> = {
  flower: [".rr.", "ryyr", "ryyr", ".rr.", "..g.", ".gg.", "..g."],
  mushroom: ["..rrrr..", ".rwrrwr.", "rrrrrrrr", "rwrrrrwr", "..llll..", "..llll.."],
  letter: ["kkkkkkkkkk", "kwllllllwk", "klwllllwlk", "kllwrrwllk", "klllrrlllk", "kllllllllk", "kkkkkkkkkk"],
  hammer: ["ssssssss..", "sssssssss.", "ssssssss..", "...bb.....", "...bb.....", "...bb.....", "...bb....."],
  gamepad: [".kkkkkkkkkk.", "kttttttttttk", "kttwttttyttk", "ktwwwttttrtk", "kttwttttyttk", "ktttkkkktttk", ".kkk....kkk."],
  bug: [".y....y.", "..k..k..", ".orrrro.", "rkwrrwkr", "rrrrrrrr", "krrkkrrk", ".k.kk.k."],
  star: ["...y...", "...y...", "yyylyyy", ".ylyly.", ".yyyyy.", "yy...yy"],
  tree: ["..ggg..", ".glggg.", "gggggdd", "ggggddd", ".gddd..", "...b...", "...b..."],
  heart: [".rr.rr.", "rorrrrr", "rrrrrrr", ".rrrrr.", "..rrr..", "...r..."],
};
const NAMES = ["flower", "mushroom", "bug", "star", "tree", "heart", "gamepad"];

export function PixelArt({ name, size = 4, className, style }: { name: string; size?: number; className?: string; style?: React.CSSProperties }) {
  const rows = ART[name] ?? ART.star;
  const w = Math.max(...rows.map((r) => r.length));
  return (
    <svg aria-hidden="true" focusable="false" width={w * size} height={rows.length * size} viewBox={`0 0 ${w} ${rows.length}`} shapeRendering="crispEdges" className={cn("pointer-events-none select-none", className)} style={style}>
      {rows.flatMap((r, y) => [...r].map((c, x) => (INK[c] ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={INK[c]} /> : null)))}
    </svg>
  );
}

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

/** Kapsayıcı `relative` olmalıdır. İçerikle çakışmasın diye yalnızca geniş ekranda, kenar boşluğunda görünür. */
export function PixelBits({ seed, count = 6, className }: { seed: string; count?: number; className?: string }) {
  const rnd = prng(hashSeed(seed));
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 hidden overflow-hidden min-[1400px]:block", className)}>
      {Array.from({ length: count }, (_, i) => (
        <PixelArt key={i} name={NAMES[Math.floor(rnd() * NAMES.length)]} size={3 + Math.floor(rnd() * 3)} className="absolute" style={{ top: `${5 + (i / count) * 85 + rnd() * 6}%`, [i % 2 ? "right" : "left"]: `${1 + rnd() * 2}%` }} />
      ))}
    </div>
  );
}
