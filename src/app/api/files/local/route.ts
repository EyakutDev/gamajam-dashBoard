import { readFile } from "node:fs/promises";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { GAME_ASSET_TYPES } from "@/modules/files/policy";
import { localDriver } from "@/modules/files/storage";

/** Yerel geliştirme sürücüsü: imzalı PUT/GET. Üretimde (S3 varken) kapalıdır. */
export async function PUT(req: NextRequest) {
  if (!localDriver.enabled) return NextResponse.json({ error: "Kapalı" }, { status: 404 });
  const ok = localDriver.verify("put", req.nextUrl.searchParams);
  if (!ok) return NextResponse.json({ error: "İmza geçersiz" }, { status: 403 });
  const body = new Uint8Array(await req.arrayBuffer());
  if (body.byteLength !== ok.size) return NextResponse.json({ error: "Boyut uyuşmuyor" }, { status: 400 });
  const p = localDriver.path(ok.v, ok.key);
  await mkdir(path.dirname(p), { recursive: true });
  // Adres tek kullanımlıktır: denetimden geçen dosya aynı adresle sonradan değiştirilemez (S3'te If-None-Match)
  try {
    await writeFile(p, body, { flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") return NextResponse.json({ error: "Bu adres daha önce kullanıldı" }, { status: 412 });
    throw e;
  }
  return new NextResponse(null, { status: 200 });
}

export async function GET(req: NextRequest) {
  if (!localDriver.enabled) return NextResponse.json({ error: "Kapalı" }, { status: 404 });
  const ok = localDriver.verify("get", req.nextUrl.searchParams);
  if (!ok) return NextResponse.json({ error: "Bağlantının süresi dolmuş" }, { status: 403 });
  try {
    const data = await readFile(localDriver.path(ok.v, ok.key));
    return new NextResponse(data, { headers: { "Content-Type": GAME_ASSET_TYPES[ok.key.split(".").pop() ?? ""]?.match(/^(image\/(?!svg)|video\/)/) ? GAME_ASSET_TYPES[ok.key.split(".").pop()!] : "application/octet-stream", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Bulunamadı" }, { status: 404 });
  }
}
