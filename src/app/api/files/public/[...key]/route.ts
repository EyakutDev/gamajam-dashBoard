import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { localDriver } from "@/modules/files/storage";
import { GAME_ASSET_TYPES } from "@/modules/files/policy";

/** Yerel sürücüde genel dosyalar. Üretimde genel dosyalar ayrı origin'den (R2) sunulur. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string[] }> }) {
  if (!localDriver.enabled) return NextResponse.json({ error: "Kapalı" }, { status: 404 });
  const { key } = await params;
  const k = key.join("/");
  try {
    const data = await readFile(localDriver.path("PUBLIC", k));
    const ext = k.split(".").pop()?.toLowerCase() ?? "";
    const isGame = k.startsWith("games/");
    return new NextResponse(data, {
      headers: {
        "Content-Type": GAME_ASSET_TYPES[ext] ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=3600",
        // Yerelde oyunlar aynı origin'den gelir; CSP sandbox ile yine de çerez/oturuma erişemezler.
        ...(isGame ? { "Content-Security-Policy": "sandbox allow-scripts allow-pointer-lock; default-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:" } : {}),
      },
    });
  } catch {
    return NextResponse.json({ error: "Bulunamadı" }, { status: 404 });
  }
}
