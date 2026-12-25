import type { Speaker, StopId } from "@/modules/story/content";

/**
 * Pikselköy: tamamı kodla çizilen, yandan görünüşlü piksel kasaba (görsel dosyası yok).
 * - Kasaba bir kez bellekteki tuvale çizilir; her karede yalnızca hareketliler ve renk sınırı yenilenir.
 * - Rengi henüz dönmemiş bölge, "saturation" karışımıyla griye çevrilir; karakterler ve ateş üstüne renkli çizilir.
 * - React'tan bağımsızdır: bileşen yalnızca döndürülen denetim nesnesini kullanır.
 */

type Ctx = CanvasRenderingContext2D;
type HouseOpts = { rh?: number; win?: [number, number][]; door?: number; dc?: string; chim?: number };
type PersonOpts = { leg: string; dir: number; walk?: boolean; t: number; draw: (bob: number) => void };
type Particle = { x: number; y: number; vx: number; vy: number; g: number; a: number; k: string; s: number };

const TH = 220,
  GY = 190,
  WW = 1840;
export const STOP_ORDER: StopId[] = ["istasyon", "defter", "yol", "postane", "atolye", "ates", "meydan"];
const STOP_X: Record<StopId, number> = { istasyon: 196, defter: 388, yol: 640, postane: 880, atolye: 1090, ates: 1370, meydan: 1620 };
const GUIDE_X: Partial<Record<StopId, number>> = { atolye: 1050, ates: 1444, meydan: 1586 };
/** İlk n durak tamamlandığında rengin ulaştığı nokta */
const zoneX = (n: number) => (n <= 0 ? -20 : n >= 7 ? WW + 80 : (STOP_X[STOP_ORDER[n - 1]] + STOP_X[STOP_ORDER[n]]) / 2 + 18);

// Çizim yardımcıları tek bir "etkin" bağlama yazar; JavaScript tek iş parçacıklı olduğu için güvenlidir.
let g: Ctx;
const ctx2d = (c: HTMLCanvasElement) => c.getContext("2d")!;
const mk = (w: number, h: number) => {
  const a = document.createElement("canvas");
  a.width = w;
  a.height = h;
  return a;
};
const R = (x: number, y: number, w: number, h: number, k: string) => {
  g.fillStyle = k;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
const disc = (x: number, y: number, r: number, k: string) => {
  for (let j = -r; j <= r; j++) {
    const w = Math.round(Math.sqrt(r * r - j * j));
    R(x - w, y + j, w * 2, 1, k);
  }
};

function house(x: number, w: number, h: number, wall: string, shade: string, roof: string, roofD: string, o: HouseOpts = {}) {
  const y = GY - h;
  R(x, y, w, h, wall);
  R(x + w - w * 0.28, y, w * 0.28, h, shade);
  for (let i = 6; i < h; i += 7) for (let j = i % 14 ? 2 : 7; j < w - 4; j += 13) R(x + j, y + i, 5, 1, shade);
  const rh = o.rh || Math.round(w * 0.38);
  for (let i = 0; i < rh; i++) {
    const t = (i + 1) / rh,
      ww = (w + 12) * (0.35 + 0.65 * t);
    R(x + w / 2 - ww / 2, y - rh + i, ww, 1, i % 5 == 4 ? roofD : roof);
    R(x + w / 2 + ww * 0.2, y - rh + i, ww * 0.3, 1, roofD);
  }
  R(x - 6, y, w + 12, 2, "#2b2018");
  (o.win || []).forEach(([a, b]) => {
    R(x + a - 1, y + b - 1, 14, 16, "#3a2a1c");
    R(x + a, y + b, 12, 14, "#ffd27a");
    R(x + a, y + b, 12, 5, "#ffe9b0");
    R(x + a + 5, y + b, 2, 14, "#3a2a1c");
    R(x + a, y + b + 6, 12, 2, "#3a2a1c");
    R(x + a - 2, y + b + 15, 16, 3, "#7d4d2c");
    R(x + a, y + b + 13, 3, 2, "#e0663c");
    R(x + a + 6, y + b + 12, 3, 3, "#e25d76");
  });
  if (o.door != null) {
    R(x + o.door - 2, GY - 28, 20, 28, "#3a2a1c");
    R(x + o.door, GY - 26, 16, 26, o.dc || "#8c4a2a");
    R(x + o.door + 8, GY - 26, 1, 26, "#5b2f1a");
    R(x + o.door + 12, GY - 13, 2, 2, "#ffd27a");
  }
  if (o.chim) {
    R(x + o.chim, y - rh - 6, 9, rh * 0.8, "#8a5a44");
    R(x + o.chim - 1, y - rh - 8, 11, 3, "#5e3b2c");
  }
}
function sign(x: number, y: number, w: number, t: string, k = "#7d4d2c") {
  R(x, y, w, 13, "#3a2a1c");
  R(x + 1, y + 1, w - 2, 11, k);
  R(x + 1, y + 1, w - 2, 2, "#a87246");
  g.fillStyle = "#ffe9b0";
  g.font = '10px "Jersey 10",monospace';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(t, Math.round(x + w / 2), y + 7);
}
function tree(x: number, s: number, k: string, d: string, l: string) {
  R(x - 2, GY - s * 0.5, 5, s * 0.5, "#5b3a22");
  [
    [0, 0.95, 0.36],
    [-0.24, 0.7, 0.28],
    [0.25, 0.68, 0.29],
    [0, 0.58, 0.32],
  ].forEach(([a, b, r]) => {
    disc(x + a * s + 2, GY - b * s + 2, Math.round(r * s * 0.8), d);
    disc(x + a * s, GY - b * s, Math.round(r * s * 0.72), k);
  });
  disc(x - s * 0.12, GY - s * 1.02, Math.round(s * 0.12), l);
}
function lamp(x: number) {
  R(x, GY - 50, 3, 50, "#24352c");
  R(x - 4, GY - 60, 11, 3, "#24352c");
  R(x - 3, GY - 57, 9, 8, "#ffd86b");
  R(x - 1, GY - 56, 4, 5, "#fff3c4");
  R(x - 3, GY - 3, 9, 3, "#24352c");
}
function person(x: number, y: number, o: PersonOpts) {
  // ayak noktası (x,y)
  g.save();
  g.translate(Math.round(x), Math.round(y));
  if (o.dir < 0) g.scale(-1, 1);
  const st = o.walk ? Math.round(Math.sin(o.t * 12) * 3) : 0,
    b = o.walk ? Math.abs(Math.round(Math.sin(o.t * 12))) : 0;
  g.globalAlpha = 0.28;
  R(-8, -1, 16, 2, "#14211c");
  g.globalAlpha = 1;
  R(-4 + st, -7, 4, 7, o.leg);
  R(1 - st, -7, 4, 7, o.leg);
  R(-4 + st, -2, 5, 2, "#2b2018");
  R(1 - st, -2, 5, 2, "#2b2018");
  o.draw(-b);
  g.restore();
}
const hero = (b: number) => {
  R(-9, b - 21, 5, 12, "#3f7d6b");
  R(-9, b - 21, 5, 3, "#62a68f");
  R(-5, b - 22, 11, 15, "#e0663c");
  R(-5, b - 22, 3, 15, "#f58a5c");
  R(3, b - 22, 3, 15, "#b8452c");
  R(-5, b - 12, 11, 2, "#5b2f1a");
  R(5, b - 19, 3, 8, "#b8452c");
  R(5, b - 12, 3, 3, "#f0c39a");
  R(-4, b - 33, 10, 11, "#f0c39a");
  R(4, b - 30, 2, 8, "#d9a377");
  R(-5, b - 36, 11, 5, "#4a2c1a");
  R(-6, b - 34, 4, 8, "#4a2c1a");
  R(3, b - 29, 2, 3, "#14211c");
  R(-5, b - 24, 11, 3, "#f2b134");
  R(-8, b - 23, 4, 3, "#d08c1c");
};
const kahya = (b: number) => {
  R(-6, b - 28, 13, 23, "#2f5144");
  R(-6, b - 28, 3, 23, "#47705f");
  R(4, b - 28, 3, 23, "#213a30");
  R(-1, b - 26, 2, 20, "#f2b134");
  R(6, b - 25, 8, 3, "#213a30");
  R(13, b - 25, 3, 4, "#e9b88d");
  R(-4, b - 39, 10, 11, "#e9b88d");
  R(-5, b - 34, 3, 6, "#e7e0cf");
  R(0, b - 31, 8, 3, "#f5eedd");
  R(2, b - 36, 4, 4, "#14211c");
  R(3, b - 35, 2, 2, "#cfeee0");
  R(-7, b - 41, 15, 3, "#213a30");
  R(-4, b - 50, 10, 9, "#2f5144");
  R(-4, b - 43, 10, 2, "#e0663c");
  R(14, b - 21, 1, 4, "#24352c");
  R(11, b - 17, 7, 9, "#24352c");
  R(12, b - 16, 5, 7, "#ffd86b");
  R(13, b - 15, 3, 4, "#fff6d0");
};
const usta = (b: number) => {
  R(-8, b - 26, 17, 21, "#8a4a2c");
  R(-5, b - 23, 11, 18, "#d9b98a");
  R(3, b - 23, 3, 18, "#bb9565");
  R(-10, b - 25, 4, 12, "#e0a679");
  R(8, b - 25, 4, 12, "#c98d62");
  R(9, b - 15, 3, 9, "#6b6f63");
  R(7, b - 19, 7, 5, "#8d9488");
  R(-5, b - 38, 12, 12, "#d99f73");
  R(-5, b - 31, 12, 6, "#5b3a22");
  R(1, b - 32, 5, 2, "#d99f73");
  R(-6, b - 41, 14, 4, "#4a2c1a");
  R(-6, b - 38, 14, 2, "#2b2018");
  R(1, b - 39, 6, 4, "#62a68f");
  R(2, b - 39, 2, 2, "#cfeee0");
  R(3, b - 34, 2, 2, "#14211c");
};
function bug(x: number, y: number, t: number) {
  g.save();
  g.translate(Math.round(x), Math.round(y));
  const l = Math.round(Math.sin(t * 20));
  for (const i of [-6, 0, 6]) {
    R(i + l, -3, 2, 3, "#2b1712");
  }
  for (let j = 0; j < 10; j++) {
    const w = [8, 12, 15, 17, 18, 18, 18, 17, 16, 14][j];
    R(-w / 2, -13 + j, w, 1, j < 3 ? "#f5835c" : "#d8432b");
  }
  R(0, -13, 1, 10, "#7c1f13");
  R(-5, -9, 3, 3, "#7c1f13");
  R(3, -7, 3, 3, "#7c1f13");
  R(7, -13, 9, 9, "#3a1710");
  R(9, -12, 3, 4, "#fff");
  R(13, -12, 3, 4, "#fff");
  R(10, -10, 2, 2, "#14211c");
  R(14, -10, 2, 2, "#14211c");
  R(9, -6, 6, 1, "#ffe9b0");
  R(10, -18, 1, 5, "#3a1710");
  R(14, -17, 1, 4, "#3a1710");
  R(9, -19, 2, 2, "#ffd86b");
  R(14, -18, 2, 2, "#ffd86b");
  g.restore();
}
function train(x: number) {
  const y = GY - 6;
  for (let i = 0; i < 2; i++) {
    const a = x - 88 - i * 88;
    R(a, y - 40, 82, 32, "#b8452c");
    R(a, y - 40, 82, 4, "#e8724f");
    R(a, y - 14, 82, 6, "#8f3320");
    R(a - 1, y - 43, 84, 3, "#3a2a1c");
    for (let j = 0; j < 4; j++) {
      R(a + 8 + j * 18, y - 34, 12, 13, "#ffd86b");
      R(a + 8 + j * 18, y - 34, 12, 4, "#fff0bd");
    }
    for (const w of [14, 30, 54, 70]) {
      disc(a + w, y - 5, 5, "#24352c");
      disc(a + w, y - 5, 2, "#8d9488");
    }
  }
  R(x, y - 48, 26, 40, "#24352c");
  R(x + 4, y - 42, 16, 14, "#ffd86b");
  R(x - 3, y - 51, 32, 3, "#14211c");
  R(x + 26, y - 32, 40, 24, "#2f5144");
  R(x + 26, y - 32, 40, 4, "#47705f");
  R(x + 52, y - 46, 8, 14, "#24352c");
  R(x + 50, y - 48, 12, 3, "#14211c");
  R(x + 66, y - 28, 4, 16, "#f2b134");
  R(x + 66, y - 24, 5, 6, "#fff3c4");
  R(x - 4, y - 9, 76, 3, "#e0663c");
  for (const w of [8, 30, 46, 60]) {
    disc(x + w, y - 5, 6, "#14211c");
    disc(x + w, y - 5, 2, "#e0663c");
  }
}

export function drawFace(fc: Ctx, w: Speaker, mouth: boolean, blink: boolean) {
  g = fc;
  R(0, 0, 26, 26, w === "bug" ? "#6d2a1c" : "#5b8272");
  R(0, 18, 26, 8, w === "bug" ? "#4a1a10" : "#466356");
  fc.save();
  const m = mouth ? 2 : 1;
  if (w === "kahya") {
    R(3, 20, 20, 6, "#2f5144");
    R(12, 20, 2, 6, "#f2b134");
    R(7, 9, 12, 12, "#e9b88d");
    R(16, 9, 3, 12, "#cf9869");
    R(5, 13, 3, 6, "#e7e0cf");
    R(18, 13, 3, 6, "#d2cab6");
    R(9, 11, 4, 4, "#14211c");
    R(14, 11, 4, 4, "#14211c");
    R(10, 12, 2, blink ? 1 : 2, "#cfeee0");
    R(15, 12, 2, blink ? 1 : 2, "#cfeee0");
    R(8, 16, 11, 2, "#f5eedd");
    R(11, 18, 5, m, "#6d2a1c");
    R(3, 7, 20, 2, "#213a30");
    R(7, 0, 12, 7, "#2f5144");
    R(7, 5, 12, 2, "#e0663c");
  } else if (w === "usta") {
    R(2, 20, 22, 6, "#8a4a2c");
    R(8, 20, 10, 6, "#d9b98a");
    R(6, 7, 14, 14, "#d99f73");
    R(17, 7, 3, 14, "#bd8054");
    R(6, 15, 14, 7, "#5b3a22");
    R(10, 16, 6, 1 + m, "#e8b48c");
    R(9, 11, 2, blink ? 1 : 2, "#14211c");
    R(15, 11, 2, blink ? 1 : 2, "#14211c");
    R(5, 3, 16, 4, "#4a2c1a");
    R(5, 6, 16, 2, "#2b2018");
    R(7, 4, 5, 4, "#62a68f");
    R(14, 4, 5, 4, "#62a68f");
    R(8, 5, 2, 1, "#cfeee0");
  } else {
    for (let j = 0; j < 16; j++) {
      const q = [10, 14, 18, 20, 22, 22, 22, 22, 22, 22, 22, 20, 18, 16, 12, 8][j];
      R(13 - q / 2, 7 + j, q, 1, j < 4 ? "#f5835c" : "#d8432b");
    }
    R(6, 10, 6, 7, "#fff");
    R(14, 10, 6, 7, "#fff");
    R(9, 12, 3, blink ? 1 : 4, "#14211c");
    R(14, 12, 3, blink ? 1 : 4, "#14211c");
    R(7, 19, 12, 1 + m, "#3a1710");
    R(9, 19, 2, 1, "#fff");
    R(15, 19, 2, 1, "#fff");
    R(7, 1, 2, 7, "#3a1710");
    R(17, 1, 2, 7, "#3a1710");
    R(6, 0, 4, 3, "#ffd86b");
    R(16, 0, 4, 3, "#ffd86b");
  }
  fc.restore();
}

export type World = ReturnType<typeof createWorld>;

export function createWorld(
  cv: HTMLCanvasElement,
  o: { stage: HTMLElement; still: boolean; town: string; stop: StopId; colored: number; arrive: boolean; onReady?: () => void },
) {
  const still = o.still,
    townName = o.town;
  const c = ctx2d(cv);
  let VW = 320,
    VH = 180,
    K = 3,
    seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const signW = Math.max(68, Math.round(townName.length * 6.4) + 12);
  const town = mk(WW, TH),
    hills = mk(900, TH),
    sky = mk(1, TH * 2);
  function drawTown() {
    g = ctx2d(town);
    g.clearRect(0, 0, WW, TH);
    seed = 7;
    R(0, GY, WW, 30, "#7a5534");
    R(0, GY, WW, 5, "#6f9a3f");
    R(0, GY, WW, 2, "#9cc257");
    for (let i = 0; i < WW; i += 3) {
      const h = 1 + rnd() * 3;
      R(i, GY - h, 1, h, rnd() < 0.5 ? "#6f9a3f" : "#8db64c");
      if (rnd() < 0.12) R(i, GY + 8 + rnd() * 18, 3 + rnd() * 5, 2, "#5e3f25");
      if (i > 330 && rnd() < 0.05) {
        R(i, GY - 5, 1, 5, "#5c8436");
        R(i - 1, GY - 7, 3, 3, ["#e0663c", "#ffd27a", "#f3a0ae"][(rnd() * 3) | 0]);
      }
    }
    // İstasyon
    R(0, GY - 6, 330, 6, "#8d8b7c");
    R(0, GY - 6, 330, 2, "#b9b6a2");
    for (let i = 0; i < 330; i += 16) R(i, GY - 4, 1, 4, "#6d6b5f");
    house(206, 92, 58, "#d9b98a", "#bb9565", "#3f7d6b", "#2f6153", {
      win: [
        [12, 20],
        [66, 20],
      ],
      door: 38,
      chim: 70,
    });
    sign(252 - signW / 2, GY - 70, signW, townName);
    lamp(180);
    R(306, GY - 16, 20, 3, "#7d4d2c");
    R(308, GY - 13, 2, 8, "#3a2a1c");
    R(322, GY - 13, 2, 8, "#3a2a1c");
    // Defter kulübesi
    tree(348, 46, "#5f8f3f", "#416a2f", "#8fbb55");
    R(404, GY - 24, 46, 24, "#8c5a34");
    R(404, GY - 24, 46, 3, "#b9824e");
    R(438, GY - 21, 12, 21, "#6d4326");
    R(400, GY - 62, 3, 62, "#5b3a22");
    R(451, GY - 62, 3, 62, "#5b3a22");
    for (let i = 0; i < 9; i++) R(396 + i * 7, GY - 70, 7, 12 + (i % 2) * 2, i % 2 ? "#f5e6c4" : "#e0663c");
    R(396, GY - 72, 63, 3, "#3a2a1c");
    R(416, GY - 30, 22, 6, "#f8efd8");
    R(426, GY - 30, 1, 6, "#b9a57d");
    R(418, GY - 28, 6, 1, "#7b6a4a");
    R(430, GY - 28, 6, 1, "#7b6a4a");
    house(478, 70, 64, "#c98d62", "#a56c46", "#b8452c", "#8f3320", {
      win: [
        [10, 16],
        [46, 16],
      ],
      door: 28,
      dc: "#2f6153",
      chim: 12,
    });
    tree(576, 58, "#d98a35", "#b0651f", "#f3b75a");
    // Yol ayrımı
    lamp(612);
    R(676, GY - 64, 5, 64, "#6d4326");
    R(677, GY - 64, 1, 64, "#94623a");
    sign(640, GY - 60, 52, "< Kod");
    sign(668, GY - 43, 52, "Çizim >", "#3f7d6b");
    tree(742, 50, "#5f8f3f", "#416a2f", "#8fbb55");
    // Postane
    house(800, 74, 50, "#e8d3a2", "#c9ae76", "#d06a2e", "#a44d1c", { win: [[10, 14]], door: 46, dc: "#b8452c", chim: 52 });
    sign(812, GY - 62, 50, "Postane", "#b8452c");
    R(898, GY - 28, 16, 18, "#c4452b");
    R(898, GY - 28, 16, 4, "#e8724f");
    R(901, GY - 21, 10, 2, "#3a1710");
    R(904, GY - 10, 4, 10, "#3a2a1c");
    tree(950, 64, "#7fa446", "#587a2e", "#a9c969");
    lamp(990);
    // Atölye
    house(1034, 104, 56, "#9c7a5b", "#7a5b41", "#5c6f66", "#445349", { win: [[12, 18]], chim: 80, rh: 30 });
    R(1078, GY - 38, 50, 38, "#2c2219");
    R(1080, GY - 36, 46, 36, "#5b3b22");
    R(1084, GY - 14, 30, 4, "#a87246");
    R(1086, GY - 10, 3, 10, "#7d4d2c");
    R(1109, GY - 10, 3, 10, "#7d4d2c");
    R(1090, GY - 26, 14, 11, "#24352c");
    R(1092, GY - 24, 10, 7, "#8fe0b0");
    R(1095, GY - 15, 4, 1, "#24352c");
    sign(1050, GY - 68, 46, "Atölye");
    for (let i = 0; i < 3; i++) {
      disc(1156 + i * 9, GY - 7, 6, "#6b6f63");
      disc(1156 + i * 9, GY - 7, 2, "#2f3a34");
    }
    tree(1210, 54, "#d98a35", "#b0651f", "#f3b75a");
    tree(1262, 70, "#5f8f3f", "#416a2f", "#8fbb55");
    // Ateş başı
    R(1330, GY - 9, 30, 7, "#7d4d2c");
    R(1330, GY - 9, 30, 2, "#a87246");
    R(1428, GY - 9, 30, 7, "#7d4d2c");
    R(1428, GY - 9, 30, 2, "#a87246");
    disc(1400, GY - 1, 3, "#6b6f63");
    disc(1412, GY - 1, 3, "#8d8b7c");
    disc(1388, GY - 1, 3, "#8d8b7c");
    tree(1486, 52, "#7fa446", "#587a2e", "#a9c969");
    lamp(1530);
    // Meydan
    house(1690, 60, 96, "#dcc08e", "#b99a66", "#b8452c", "#8f3320", {
      win: [
        [8, 54],
        [40, 54],
      ],
      door: 22,
      rh: 44,
      dc: "#2f6153",
    });
    disc(1720, GY - 74, 14, "#3a2a1c");
    disc(1720, GY - 74, 12, "#f8efd8");
    R(1719, GY - 83, 2, 10, "#3a2a1c");
    R(1720, GY - 75, 7, 2, "#3a2a1c");
    house(1560, 56, 52, "#8fae7c", "#6f8d5e", "#d98a35", "#b0651f", {
      win: [
        [8, 16],
        [34, 16],
      ],
      door: 20,
    });
    house(1770, 60, 60, "#e2a26a", "#c1814c", "#3f7d6b", "#2f6153", {
      win: [
        [8, 18],
        [38, 18],
      ],
      door: 22,
    });
    R(1640, GY - 20, 30, 20, "#8d8b7c");
    R(1640, GY - 20, 30, 3, "#b9b6a2");
    R(1662, GY - 17, 8, 17, "#6d6b5f");
    for (let i = 0; i < 14; i++) {
      const x = 1560 + i * 18,
        y = GY - 104 + Math.round(Math.sin((i / 13) * Math.PI * 2) * 4);
      R(x, y, 18, 1, "#3a2a1c");
      for (let j = 0; j < 7; j++) R(x + 5 + j / 2, y + 1 + j, 7 - j, 1, ["#e0663c", "#f2b134", "#3f9b80"][i % 3]);
    }
  }
  function drawHills() {
    g = ctx2d(hills);
    g.clearRect(0, 0, 900, TH);
    const ridge = (b: number, a: number, f: number, k: string, l: string) => {
      for (let x = 0; x < 900; x++) {
        const y = b - Math.round(a * (Math.sin(x * f) + 0.5 * Math.sin(x * f * 2 + 1)));
        R(x, y, 1, TH - y, k);
        R(x, y, 1, 2, l);
      }
    };
    ridge(112, 14, 0.0139626, "#9fbfa2", "#bfd6b0");
    ridge(142, 10, 0.0209439, "#7ea383", "#9fbf92");
    for (let i = 0; i < 26; i++) {
      const x = (i * 71) % 900,
        y = 142 - Math.round(10 * (Math.sin(x * 0.0209439) + 0.5 * Math.sin(x * 0.0209439 * 2 + 1)));
      for (let j = 0; j < 14; j++) R(x - j / 2.4, y - 13 + j, j / 1.2, 1, "#648a6d");
    }
  }
  function drawSky() {
    g = ctx2d(sky);
    const s = ["#4f8f8b", "#76ab98", "#a7c7a1", "#dcd9a4", "#f6d694", "#f8bd7c"];
    const n = TH * 2;
    for (let y = 0; y < n; y++) {
      const t = Math.max(0, (y - n * 0.42) / (n * 0.4)) * (s.length - 1),
        i = Math.min(s.length - 1, t | 0),
        f = t - i;
      R(0, y, 1, 1, s[Math.min(s.length - 1, i + ((f > 0.8 && y % 2) || f > 0.92 ? 1 : 0))]);
    }
  }

  let goal = STOP_X[o.stop],
    scene: StopId = o.stop,
    free = false,
    sealed = o.colored >= 7,
    ustaFront = false,
    showStamp = false,
    guideX = 0;
  const P = { x: -40, y: 0, vy: 0, dir: 1, walk: false, goal: null as number | null },
    H = { x: 236, dir: -1, walk: false },
    cam = { x: 0 },
    tr = { x: -140, state: "in" };
  let col = zoneX(o.colored),
    colGoal = col,
    shake = 0,
    bugT = -9,
    now = 0,
    prev = 0,
    raf = 0,
    fire = 0,
    fireGoal = 0,
    seal = 0;
  let fx: Particle[] = [],
    smoke: { x: number; y: number; a: number }[] = [],
    pigeon: { x: number; y: number; t: number } | null = null;
  let keys: { left?: boolean; right?: boolean } = {};
  const ready = () => o.onReady?.();
  function setScene(id: StopId) {
    scene = id;
    goal = STOP_X[id];
    guideX = GUIDE_X[id] ?? goal + 40;
    const i = STOP_ORDER.indexOf(id);
    ustaFront = i >= 4;
    showStamp = i >= 5;
    if (id === "ates") fireGoal = Math.max(fireGoal, 0.25);
  }
  setScene(o.stop);
  if (!o.arrive || still) {
    tr.x = 130;
    tr.state = "wait";
    P.x = goal;
    H.x = guideX;
  }
  function fit() {
    const r = o.stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    K = Math.max(2, Math.ceil(r.height / 400), Math.min(Math.round(r.height / 165), Math.floor(r.width / 185)));
    VW = Math.ceil(r.width / K);
    VH = Math.ceil(r.height / K);
    cv.width = VW;
    cv.height = VH;
    cv.style.width = VW * K + "px";
    cv.style.height = VH * K + "px";
  }
  function step(d: number) {
    if (tr.state === "in") {
      tr.x += (130 - tr.x) * Math.min(1, d * 1.5);
      if (tr.x > 124) {
        tr.state = "wait";
        P.x = 112;
        P.goal = goal;
        ready();
      }
    }
    if (Math.random() < d * 5 && tr.state !== "gone") smoke.push({ x: tr.x + 56, y: GY - 54, a: 0 });
    smoke.forEach((s) => {
      s.a += d;
      s.y -= d * 11;
      s.x -= d * (tr.state === "in" ? 26 : 7);
    });
    smoke = smoke.filter((s) => s.a < 2.6);
    let vx = 0;
    const k = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (tr.state !== "in") {
      if (k) {
        vx = k * 78;
        P.goal = null;
      } else if (P.goal != null) {
        const q = P.goal - P.x;
        if (Math.abs(q) < 2) {
          P.goal = null;
          if (!free) P.dir = 1;
        } else vx = Math.sign(q) * Math.min(Math.abs(q) * 8, Math.abs(q) > 130 ? 165 : 92);
      }
    }
    P.x = Math.max(10, Math.min(WW - 14, P.x + vx * d));
    P.walk = !!vx;
    if (vx) P.dir = Math.sign(vx);
    P.y += P.vy * d;
    P.vy += 420 * d;
    if (P.y >= 0) {
      P.y = 0;
      P.vy = 0;
    }
    const hq = guideX - H.x;
    H.walk = Math.abs(hq) > 2;
    if (H.walk) {
      H.x += Math.sign(hq) * Math.min(Math.abs(hq), (Math.abs(hq) > 130 ? 170 : 96) * d);
      H.dir = Math.sign(hq);
    } else H.dir = P.x < H.x ? -1 : 1;
    col += (colGoal - col) * Math.min(1, d * (sealed ? 1.3 : 2.2));
    shake = Math.max(0, shake - d * 2);
    const cg = Math.max(0, Math.min(WW - VW, (tr.state === "in" ? 150 : P.x + 24) - VW / 2));
    cam.x += (cg - cam.x) * (still ? 1 : Math.min(1, d * 4));
    fire += (fireGoal - fire) * Math.min(1, d * 3);
    fx.forEach((p) => {
      p.x += p.vx * d;
      p.y += p.vy * d;
      p.vy += p.g * d;
      p.a -= d;
    });
    fx = fx.filter((p) => p.a > 0);
    if (pigeon) {
      pigeon.t += d;
      pigeon.x += d * 46;
      pigeon.y -= d * 26;
      if (pigeon.t > 6) pigeon = null;
    }
    if (seal > 0) seal = Math.max(0, seal - d);
  }
  const burst = (x: number, y: number, n: number, ks: string[], v = 60) => {
    if (!still)
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.3,
          q = v * (0.3 + Math.random());
        fx.push({
          x,
          y,
          vx: Math.cos(a) * q,
          vy: Math.sin(a) * q - 30,
          a: 0.6 + Math.random() * 0.9,
          g: 60,
          k: ks[i % ks.length],
          s: 1 + Math.random() * 2.4,
        });
      }
  };
  const drawUsta = (t: number) => person(1122, GY, { leg: "#3a2a1c", dir: P.x < 1122 ? -1 : 1, t, draw: usta });
  function draw(t: number) {
    g = c;
    const cx = Math.round(cam.x),
      oy = VH - TH + 8 + (shake && !still ? Math.round((Math.random() - 0.5) * 8 * shake) : 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(sky, 0, TH * 2 - VH - 20, 1, VH, 0, 0, VW, VH);
    disc(Math.round(VW * 0.72 - cx * 0.03), oy + 92, 17, "#fbe0a0");
    disc(Math.round(VW * 0.72 - cx * 0.03), oy + 92, 14, "#fff1c6");
    for (let i = 0; i < 5; i++) {
      const x = ((((i * 173 - cx * 0.08 + t * (still ? 0 : 2 + (i % 2))) % (VW + 120)) + VW + 120) % (VW + 120)) - 60,
        y = oy + 34 + ((i * 13) % 44);
      R(x, y, 46, 5, "#f7e6c0");
      R(x + 8, y - 4, 26, 4, "#fff6df");
      R(x + 4, y + 5, 34, 2, "#e3cfa0");
    }
    const hx = -((cx * 0.35) % 900);
    for (let k = 0; k < 3; k++) c.drawImage(hills, Math.round(hx) + k * 900, oy);
    c.save();
    c.translate(-cx, oy);
    smoke.forEach((s) => {
      c.globalAlpha = Math.max(0, 0.75 - s.a * 0.28);
      disc(s.x, s.y, 4 + Math.round(s.a * 3.5), "#efe6d2");
    });
    c.globalAlpha = 1;
    c.drawImage(town, 0, 0);
    train(tr.x);
    if (!ustaFront) drawUsta(t);
    c.restore();
    // Renk henüz dönmemiş bölge: doygunluğu sil, karart, yağmur yağdır
    for (let y = 0; y < VH; y += 3) {
      const e = Math.round(col - cx + Math.sin(y * 0.21 + t * 1.5) * 3 + Math.sin(y * 0.07) * 6),
        x = Math.max(0, e);
      if (x < VW) {
        c.globalCompositeOperation = "saturation";
        R(x, y, VW - x, 3, "#808080");
        c.globalCompositeOperation = "multiply";
        R(x, y, VW - x, 3, "#a9b0ab");
        c.globalCompositeOperation = "source-over";
        if (e > 0 && col < WW) R(e - 1, y, 2, 3, y % 2 ? "#fff1c6" : "#f2b134");
      }
    }
    if (!still)
      for (let i = 0; i < 70; i++) {
        const h = Math.abs(Math.sin(i * 12.9898) * 43758.5) % 1,
          X = (((h * (VW + 20) - t * 34 - cx * 0.6) % (VW + 20)) + VW + 20) % (VW + 20),
          y = (i * 61.7 + h * 300 + t * (150 + (i % 5) * 14)) % VH;
        if (X + cx > col) R(X, y, 1, 5, "#dfe6e0");
      }
    // Karakterler, ateş ve ışık gri bölgede de renkli kalır
    c.save();
    c.translate(-cx, oy);
    if (ustaFront) drawUsta(t);
    // Ateş
    {
      const h = 7 + fire * 24 + (still ? 0 : Math.sin(t * 11) * 2);
      for (let i = 0; i < h; i++) {
        const q = i / h,
          w = (8 + fire * 8) * (1 - q) * (0.75 + 0.25 * Math.sin(t * 9 + i * 0.7));
        R(1400 - w, GY - 3 - i, w * 2, 1, q < 0.35 ? "#ffe07a" : q < 0.7 ? "#f2952e" : "#e0563c");
      }
      R(1388, GY - 4, 26, 3, "#5b3a22");
      R(1392, GY - 6, 18, 2, "#7d4d2c");
    }
    if (scene === "ates" && Math.random() < fire * 0.4 && !still)
      fx.push({ x: 1400, y: GY - 20 - fire * 16, vx: (Math.random() - 0.5) * 20, vy: -28, g: -6, a: 1.2, k: "#ffd86b", s: 1 });
    // Mühür kürsüsü
    {
      const q = seal > 0 ? seal : 0,
        sy = sealed ? 0 : q ? 0 : Math.sin(t * 2) * 2;
      if (sealed || showStamp) {
        const y = GY - 24 - (sealed && !q ? 0 : q ? q * 60 : 16 + sy);
        R(1647, y - 12, 16, 6, "#7d4d2c");
        R(1652, y - 20, 6, 9, "#a87246");
        R(1645, y - 6, 20, 5, "#c4452b");
      }
      if (sealed && !q) {
        R(1648, GY - 22, 14, 2, "#c4452b");
      }
    }
    person(H.x, GY, { leg: "#213a30", dir: H.dir, walk: H.walk && !still, t, draw: kahya });
    if (tr.state !== "in") person(P.x, GY + P.y, { leg: "#4b5a3a", dir: P.dir, walk: P.walk && !still, t: t * 1.1, draw: hero });
    const glow = (x: number, y: number, r: number, a: number) => {
      const q = c.createRadialGradient(x, y, 1, x, y, r);
      q.addColorStop(0, `rgba(255,214,110,${a})`);
      q.addColorStop(1, "rgba(255,214,110,0)");
      c.fillStyle = q;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    };
    glow(H.x + 15 * H.dir, GY - 13, 34, 0.62);
    if (fire > 0.02 || ustaFront) glow(1400, GY - 12, 26 + fire * 50, 0.5);
    const bt = t - bugT;
    if (bt < 3.4) {
      const q = Math.min(1, bt * 3),
        o = bt > 2.7 ? (bt - 2.7) * 190 : 0;
      bug(P.x - 30 - o, GY - Math.abs(Math.sin(bt * 7)) * 9 * q, t);
    }
    if (pigeon) {
      const p = pigeon,
        w = Math.sin(p.t * 16) > 0;
      R(p.x - 5, p.y, 11, 4, "#f8f3e6");
      R(p.x + 5, p.y - 3, 5, 5, "#f8f3e6");
      R(p.x + 10, p.y - 1, 2, 1, "#f2952e");
      R(p.x + 7, p.y - 2, 1, 1, "#14211c");
      R(p.x - 3, p.y + (w ? -6 : 3), 7, w ? 6 : 4, "#d5d0c0");
      R(p.x - 1, p.y + 5, 8, 5, "#ffe9b0");
      R(p.x + 2, p.y + 6, 2, 2, "#c4452b");
    }
    fx.forEach((p) => R(p.x, p.y, p.s, p.s, p.k));
    c.restore();
  }

  const loop = (ms: number) => {
    const d = Math.min(0.05, (ms - prev) / 1000);
    prev = ms;
    now = ms / 1000;
    step(d);
    draw(now);
    raf = requestAnimationFrame(loop);
  };
  const start = () => {
      if (!raf) {
        prev = performance.now();
        raf = requestAnimationFrame(loop);
      }
    },
    stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
  drawTown();
  drawHills();
  drawSky();
  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(o.stage);
  // Ekranda değilken çizim yapma (pil)
  const io = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()));
  io.observe(o.stage);
  // Tabelalar piksel yazı tipi yüklenince yeniden çizilir
  document.fonts?.load('10px "Jersey 10"', townName + "ğşıİ").then(
    () => drawTown(),
    () => {},
  );
  const jump = () => {
    if (P.y >= 0) P.vy = -150;
  };
  return {
    /** Karakteri durağa yürütür; colored: rengi dönmüş durak sayısı */
    goTo(id: StopId, colored?: number) {
      free = false;
      setScene(id);
      if (tr.state !== "in") P.goal = goal;
      if (colored !== undefined) colGoal = Math.max(colGoal, zoneX(colored));
    },
    color(n: number) {
      colGoal = Math.max(colGoal, zoneX(n));
    },
    setFire(v: number) {
      fireGoal = Math.min(1, Math.max(0, v));
    },
    cheer() {
      burst(P.x + 6, GY - 24, 26, ["#f2b134", "#e0663c", "#62a68f", "#fff1c6"], 80);
    },
    showBug() {
      bugT = now;
    },
    /** Mühür iner, kasabanın tamamı renklenir */
    stamp(done: () => void) {
      seal = still ? 0 : 0.5;
      setTimeout(
        () => {
          sealed = true;
          shake = 1;
          colGoal = WW + 80;
          burst(1655, GY - 24, 90, ["#f2b134", "#e0663c", "#62a68f", "#fff1c6", "#c4452b"], 150);
          pigeon = still ? null : { x: 1610, y: GY - 40, t: 0 };
          done();
        },
        still ? 0 : 520,
      );
    },
    wander() {
      free = true;
      P.goal = STOP_X.istasyon + 44;
    },
    key(k: "left" | "right" | "up", down: boolean) {
      if (k === "up") {
        if (down) jump();
      } else keys[k] = down;
    },
    releaseKeys() {
      keys = {};
    },
    click(clientX: number) {
      const x = (clientX - cv.getBoundingClientRect().left) / K + cam.x;
      if (now - bugT < 3 && Math.abs(x - P.x + 30) < 18) {
        burst(P.x - 30, GY - 10, 20, ["#d8432b", "#ffd86b"]);
        bugT = -9;
      } else if (Math.abs(x - P.x) < 12) jump();
      else {
        free = true;
        P.goal = Math.max(12, Math.min(WW - 14, x));
      }
    },
    destroy() {
      stop();
      ro.disconnect();
      io.disconnect();
    },
  };
}
