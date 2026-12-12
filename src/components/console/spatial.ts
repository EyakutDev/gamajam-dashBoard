/**
 * Konsol modunda yön tuşlarıyla "mekânsal gezinme": odaklı öğenin kutusundan, istenen yönde en yakın
 * odaklanabilir öğeyi seçer. Aynı sütunda/satırda (izdüşümü örtüşen) adaylar önceliklidir; böylece
 * dikey listede aşağı tuşu bir alttakine, kart ızgarasında aynı sütundaki karta gider.
 * Saf fonksiyondur; DOM'dan bağımsız birim testi vardır.
 */
export type Box = { left: number; top: number; right: number; bottom: number };
export type Dir = "up" | "down" | "left" | "right";

const cx = (b: Box) => (b.left + b.right) / 2;
const cy = (b: Box) => (b.top + b.bottom) / 2;
/** Kenarlar arası birkaç piksellik bindirme (kenarlık, gölge) tolere edilir. */
const T = 4;
const gap = (a1: number, a2: number, b1: number, b2: number) => Math.max(0, Math.max(a1, b1) - Math.min(a2, b2));

export function pickNext(from: Box, cands: Box[], dir: Dir): number {
  let best = -1;
  let bestScore = Infinity;
  cands.forEach((c, i) => {
    let primary: number, ortho: number, center: number;
    switch (dir) {
      case "down":
        if (!(c.top >= from.bottom - T || cy(c) >= from.bottom)) return;
        primary = Math.max(0, c.top - from.bottom);
        ortho = gap(c.left, c.right, from.left, from.right);
        center = Math.abs(cx(c) - cx(from));
        break;
      case "up":
        if (!(c.bottom <= from.top + T || cy(c) <= from.top)) return;
        primary = Math.max(0, from.top - c.bottom);
        ortho = gap(c.left, c.right, from.left, from.right);
        center = Math.abs(cx(c) - cx(from));
        break;
      case "right":
        if (!(c.left >= from.right - T || cx(c) >= from.right)) return;
        primary = Math.max(0, c.left - from.right);
        ortho = gap(c.top, c.bottom, from.top, from.bottom);
        center = Math.abs(cy(c) - cy(from));
        break;
      case "left":
        if (!(c.right <= from.left + T || cx(c) <= from.left)) return;
        primary = Math.max(0, from.left - c.right);
        ortho = gap(c.top, c.bottom, from.top, from.bottom);
        center = Math.abs(cy(c) - cy(from));
        break;
    }
    // Örtüşmeyen adaylar ağır cezalı; eşitlikte merkezi daha yakın olan kazanır.
    const score = primary + ortho * 4 + (ortho > 0 ? 1000 : 0) + center * 0.01;
    if (score < bestScore) { bestScore = score; best = i; }
  });
  return best;
}

/** Konsol tuşlarının klavye karşılıkları (WCAG 2.1.4: konsol modu kapatılarak hepsi devre dışı kalır). */
export const KEYMAP: Record<string, "L" | "R" | "START" | "SELECT"> = { q: "L", e: "R", m: "START", t: "SELECT" };

/** Standart gamepad eşlemesi (https://w3c.github.io/gamepad/#remapping). */
export const PAD = { A: 0, B: 1, L: 4, R: 5, SELECT: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;
