import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { toCsv } from "@/modules/export/format";

describe("CSV çıktısı", () => {
  it("eksi sayı sayı kalır, formül gibi başlayan metin etkisizleştirilir", () => {
    const out = toCsv([{ n: -8000.5, t: "=1+1" }, { n: 3, t: "-ad" }], [{ header: "N", value: (r) => r.n }, { header: "T", value: (r) => r.t }]);
    expect(out.replace("﻿", "").split("\r\n")).toEqual(["N,T", "-8000.5,'=1+1", "3,'-ad"]);
  });
});
