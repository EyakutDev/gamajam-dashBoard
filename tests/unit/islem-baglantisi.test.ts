/**
 * Veritabanı işlemi ($transaction) sürerken `db` ile ikinci bağlantı istenmemeli: yoğun anda bütün bağlantılar bu işlemlerde
 * olur ve herkes birbirini bekler (100 eşzamanlı başvuruda yaşandı). İçerideki yardımcılara `tx` verilmelidir.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const src = path.resolve(import.meta.dirname, "../../src");
/** Veritabanına dokunmayan yardımcılar */
const SERBEST = new Set(["hashPassword"]);

/** `bas` konumundaki parantezin kapandığı yer */
function kapanis(s: string, bas: number) {
  for (let i = bas, d = 0; i < s.length; i++) {
    if ("({[".includes(s[i])) d++;
    else if (")}]".includes(s[i]) && --d === 0) return i;
  }
  throw new Error("parantez kapanmıyor");
}

it("işlem içinde ikinci veritabanı bağlantısı istenmez", () => {
  const ihlal: string[] = [];
  let sayi = 0;
  for (const f of readdirSync(src, { recursive: true, encoding: "utf8" }).filter((x) => /\.tsx?$/.test(x))) {
    const s = readFileSync(path.join(src, f), "utf8");
    for (const m of s.matchAll(/\$transaction\(\s*async \((\w+)\) =>/g)) {
      sayi++;
      const ac = m.index + "$transaction".length, govde = s.slice(ac + 1, kapanis(s, ac)), satir = `${f}:${s.slice(0, m.index).split("\n").length}`;
      if (/\bdb\./.test(govde)) ihlal.push(`${satir} işlem içinde db kullanıyor`);
      for (const c of govde.matchAll(/await ((?:\w+\.)*\w+)\(/g)) {
        const arg = govde.slice(c.index, kapanis(govde, c.index + c[0].length - 1));
        if (!c[1].startsWith(`${m[1]}.`) && !SERBEST.has(c[1]) && !new RegExp(`\\b${m[1]}\\b`).test(arg)) ihlal.push(`${satir} ${c[1]} çağrısına ${m[1]} verilmemiş`);
      }
    }
  }
  expect(sayi).toBeGreaterThan(20);
  expect(ihlal).toEqual([]);
});
