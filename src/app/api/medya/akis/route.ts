import { NextResponse, type NextRequest } from "next/server";
import { AppError } from "@/lib/errors";
import { requireEventRole } from "@/modules/authz/policy";
import { ANY_ROLE, wallItems } from "@/modules/media/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const LIFE_MS = 50_000;
const POLL_MS = 3000;

/**
 * Canlı duvar akışı (Server-Sent Events). Sunucusuz ortamda bağlantı süresi sınırlı olduğu için akış
 * 50 saniyede kapanır; tarayıcının EventSource'u kendiliğinden yeniden bağlanır ve yetki tekrar denetlenir.
 */
export async function GET(req: NextRequest) {
  const eventId = req.nextUrl.searchParams.get("e") ?? "";
  try {
    await requireEventRole(eventId, ANY_ROLE);
  } catch (e) {
    return NextResponse.json({ error: "Yetkisiz" }, { status: e instanceof AppError ? e.status : 500 });
  }
  const enc = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const stop = () => { closed = true; clearTimeout(timer); };
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      const end = Date.now() + LIFE_MS;
      let last = "";
      const close = () => { if (closed) return; stop(); ctrl.close(); };
      req.signal.addEventListener("abort", close);
      const tick = async () => {
        if (closed) return;
        try {
          const data = JSON.stringify(await wallItems(eventId));
          if (closed) return;
          ctrl.enqueue(enc.encode(data === last ? ": bekle\n\n" : `data: ${data}\n\n`));
          last = data;
        } catch (e) {
          console.error("[akis]", e);
          return close();
        }
        if (Date.now() > end) return close();
        timer = setTimeout(tick, POLL_MS);
      };
      ctrl.enqueue(enc.encode("retry: 2000\n\n"));
      void tick();
    },
    cancel: stop,
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
}
