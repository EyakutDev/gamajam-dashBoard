import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

it("şartnamedeki 24 kritik kabul testinin her birinin en az bir testi vardır", () => {
  const dir = path.resolve(import.meta.dirname, "../integration");
  const code = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");
  const titles = [...code.matchAll(/\bit\("([^"]+)"/g)].flatMap((m) => [...m[1].matchAll(/KT-(\d\d)/g)].map((x) => Number(x[1])));
  expect([...new Set(titles)].sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
});
