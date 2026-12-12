import { describe, expect, it } from "vitest";
import { pickNext, type Box } from "@/components/console/spatial";

const b = (left: number, top: number, w = 100, h = 40): Box => ({ left, top, right: left + w, bottom: top + h });

describe("konsol: yön tuşlarıyla gezinme", () => {
  const list = [b(0, 0), b(0, 50), b(0, 100), b(0, 150)];
  it("dikey listede aşağı/yukarı bir sonrakine gider", () => {
    expect(pickNext(list[0], list, "down")).toBe(1);
    expect(pickNext(list[2], list, "up")).toBe(1);
    expect(pickNext(list[3], list, "down")).toBe(-1);
  });
  it("kart ızgarasında aynı sütunu tercih eder", () => {
    const grid = [b(0, 0), b(200, 0), b(0, 100), b(200, 100)];
    expect(pickNext(grid[1], grid, "down")).toBe(3);
    expect(pickNext(grid[2], grid, "right")).toBe(3);
    expect(pickNext(grid[3], grid, "left")).toBe(2);
  });
  it("aynı satırdaki öğe aşağı tuşuyla seçilmez", () => {
    const row = [b(0, 0), b(200, 2), b(400, 300)];
    expect(pickNext(row[0], row, "down")).toBe(2);
  });
  it("örtüşen uzak aday, örtüşmeyen yakın adaydan önce gelir", () => {
    const from = b(0, 0);
    expect(pickNext(from, [b(300, 50), b(0, 400)], "down")).toBe(1);
  });
  it("örtüşen aday yoksa en yakın çapraz adaya gider", () => {
    expect(pickNext(b(0, 0), [b(600, 300), b(200, 60)], "down")).toBe(1);
  });
});
