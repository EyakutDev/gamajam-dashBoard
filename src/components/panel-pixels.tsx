/** Panel menüsünün piksel çizimleri: durak simgeleri, tren ve kasaba manzarası. Hepsi süstür, ekran okuyucudan gizlidir. */

/** k çizgi, a ana renk, b ışık. Adlar buildMenu'deki bölüm adlarıdır. */
const ICONS: Record<string, string[]> = {
  "Yönetim": ["............", ".....kk.....", "....kaak....", "...kaaaak...", "..kaaaaaak..", ".kkkkkkkkkk.", "..kbbbbbbk..", "..kbkbbkbk..", "..kbbbbbbk..", "..kbbkkbbk..", "..kbbkkbbk..", "..kkkkkkkk.."],
  "Seçim": ["............", ".kkkkkkkkkk.", ".kbbbbbbbbk.", ".kkbbbbbbkk.", ".kbkbbbbkbk.", ".kbbkbbkbbk.", ".kbbbkkbbbk.", ".kbbbaabbbk.", ".kbbbaabbbk.", ".kbbbbbbbbk.", ".kkkkkkkkkk.", "............"],
  "Kamp": ["............", ".....kk.....", ".....kk.....", "....kaak....", "....kaak....", "...kaabak...", "...kabbak...", "..kaabbaak..", "..kabkkbak..", ".kaabkkbaak.", ".kabbkkbbak.", ".kkkkkkkkkk."],
  "Jam": ["............", "............", "..kkk..kkk..", ".kaaakkaaak.", "kaabaaaaaaak", "kabbbaaabaak", "kaabaaabaaak", "kaaaaaaaaaak", "kaaakkkkaaak", "kaak....kaak", ".kk......kk.", "............"],
  "İletişim": ["............", ".........kk.", ".......kkak.", ".....kkaaak.", "kkkkkaaaaakk", "kbbkaaaaaakk", "kbbkaaaaaakk", "kkkkkaaaaakk", "..kk.kkaaak.", "..kbk..kkak.", "..kkk....kk.", "............"],
  "Organizasyon": ["............", ".kkkkkkkkkk.", ".kabaaaabak.", ".kabaaaabak.", ".kkkkkkkkkk.", ".kaakbbkaak.", ".kaakbbkaak.", ".kaaakkaaak.", ".kaaaaaaaak.", ".kaaaaaaaak.", ".kkkkkkkkkk.", "............"],
  "Etkinlik": ["............", "..kk........", "..kkkkkkk...", "..kkaaaakkk.", "..kkabbaaak.", "..kkabbaaak.", "..kkaaaakkk.", "..kkkkkkk...", "..kk........", "..kk........", "..kk........", ".kkkk......."],
  "Katılımcı": ["....kkkk....", "...kaaaak...", "..kaaaaaak..", "..kkkkkkkk..", "..kbkbbkbk..", "..kbbbbbbk..", "...kbbbbk...", "..kkkkkkkk..", ".kaaaaaaaak.", ".kabaaaabak.", ".kaaaaaaaak.", ".kkkkkkkkkk."],
  "Eğitmen": ["kkkkkkkkkkkk", "kaaaaaaaaaak", "kabbbaaaaaak", "kaaaaaaaaaak", "kabbbbbbaaak", "kaaaaaaaaaak", "kabbbbaaaaak", "kaaaaaaaaaak", "kkkkkkkkkkkk", "...kk..kk...", "..kk....kk..", "..kk....kk.."],
  "Jüri": ["............", "..kkkkkkkk..", "kkkabaaaakkk", "k.kabaaaak.k", "k.kabaaaak.k", "kkkabaaaakkk", "...kabaak...", "....kaak....", ".....kk.....", ".....kk.....", "...kkkkkk...", "...kkkkkk..."],
};
const TRAIN = ["..kkkkkk..", ".kaaaaaak.", ".kabbbbak.", ".kabbbbak.", ".kaaaaaak.", "kkkkkkkkkk", "krrrrrrrrk", "kryrrrryrk", "krrrrrrrrk", ".kkkkkkkk.", "..kk..kk.."];

/** Aynı renkteki yan yana pikseller tek dikdörtgendir; sayfa küçük kalır. */
function Pixels({ rows, colors, size }: { rows: string[]; colors: Record<string, string>; size: number }) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={(size * rows.length) / rows[0].length} viewBox={`0 0 ${rows[0].length} ${rows.length}`} shapeRendering="crispEdges" className="block shrink-0">
      {rows.flatMap((r, y) => [...r.matchAll(/([^.])\1*/g)].map((m) => <rect key={`${m.index}-${y}`} x={m.index} y={y} width={m[0].length} height={1} fill={colors[m[1]]} />))}
    </svg>
  );
}

export const StationIcon = ({ name, active }: { name: string; active: boolean }) => (
  <Pixels rows={ICONS[name] ?? ICONS.Etkinlik} size={24} colors={active ? { k: "#1b2c25", a: "#c4452b", b: "#fff6d8" } : { k: "#d6e0cf", a: "#5d7a6c", b: "#24392f" }} />
);

export const Train = () => <Pixels rows={TRAIN} size={30} colors={{ k: "#14211c", a: "#2f6153", b: "#ffe39a", r: "#c4452b", y: "#ffd76b" }} />;

const FAR = [17, 16, 15, 14, 14, 15, 16, 16, 15, 14, 13, 12, 12, 13, 14, 15, 16, 15, 14, 14, 15, 16];
const NEAR = [21, 20, 20, 19, 19, 20, 21, 21, 20, 20, 19, 19, 20, 20, 21, 21, 20, 19, 19, 20, 20, 21];
const SCENE: [number, number, number, number, string][] = [
  [0, 0, 66, 5, "#1f3b3f"], [0, 5, 66, 5, "#2f5a55"], [0, 10, 66, 5, "#4d7a63"], [0, 15, 66, 13, "#e8a24a"],
  [49, 6, 7, 7, "#fff1c4"], [48, 7, 9, 5, "#fff1c4"],
  ...FAR.map((y, i) => [i * 3, y, 3, 28 - y, "#2f5b4c"] as [number, number, number, number, string]),
  ...NEAR.map((y, i) => [i * 3, y, 3, 28 - y, "#24483d"] as [number, number, number, number, string]),
  [0, 23, 66, 5, "#1b2c25"], [0, 23, 66, 1, "#2f6153"],
  // istasyon
  [7, 15, 15, 8, "#e9d6a4"], [7, 15, 15, 1, "#c9ad72"], [5, 13, 19, 2, "#a8432c"], [7, 11, 15, 2, "#c4452b"], [9, 18, 3, 3, "#f2b134"], [17, 18, 3, 3, "#f2b134"], [13, 18, 3, 5, "#5b3a22"],
  // lamba ve ağaçlar
  [29, 15, 1, 8, "#0f1a16"], [28, 13, 3, 3, "#ffd76b"], [42, 16, 7, 6, "#2f6153"], [44, 13, 3, 3, "#2f6153"], [45, 21, 1, 2, "#5b3a22"], [55, 17, 6, 5, "#3a7560"], [57, 15, 2, 2, "#3a7560"], [57, 21, 1, 2, "#5b3a22"],
];
export const TownScene = ({ className }: { className?: string }) => (
  <svg aria-hidden="true" focusable="false" viewBox="0 0 66 28" shapeRendering="crispEdges" className={className}>
    {SCENE.map(([x, y, w, h, f], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={f} />)}
  </svg>
);
