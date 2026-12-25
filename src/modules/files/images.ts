import "server-only";
import sharp from "sharp";

/** Bundan büyük görseller (sıkıştırma bombası) açılmaz. */
const MAX_PIXELS = 80_000_000;

/**
 * Fotoğrafı iki WebP sürümüne dönüştürür: ekran (en uzun kenar 1920) ve küçük (640). Yön bilgisi uygulanır;
 * sharp varsayılan olarak üst veriyi yazmadığı için konum (GPS) ve cihaz bilgisi çıktıya geçmez.
 */
export async function optimizePhoto(input: Uint8Array) {
  const base = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" }).rotate();
  const at = (px: number, quality: number) => base.clone().resize(px, px, { fit: "inside", withoutEnlargement: true }).webp({ quality }).toBuffer({ resolveWithObject: true });
  const [large, thumb] = await Promise.all([at(1920, 80), at(640, 72)]);
  return { large: new Uint8Array(large.data), thumb: new Uint8Array(thumb.data), width: large.info.width, height: large.info.height };
}
