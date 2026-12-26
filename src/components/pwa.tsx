"use client";

import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Card, CardTitle } from "./ui/card";

type InstallEvent = Event & { prompt: () => Promise<void> };
/** Tarayıcı bu olayı sayfa açılırken bir kez verir; Hesabım sayfası açılana kadar saklanır. */
let install: InstallEvent | null = null;

export function RegisterPwa() {
  useEffect(() => {
    const keep = (e: Event) => { e.preventDefault(); install = e as InstallEvent; window.dispatchEvent(new Event("gj:install")); };
    window.addEventListener("beforeinstallprompt", keep);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    return () => window.removeEventListener("beforeinstallprompt", keep);
  }, []);
  return null;
}

export function InstallCard() {
  const [ready, setReady] = useState(false), [installed, setInstalled] = useState(false);
  useEffect(() => {
    const look = () => setReady(!!install), done = () => { install = null; setReady(false); setInstalled(true); };
    look();
    setInstalled(matchMedia("(display-mode: standalone)").matches);
    window.addEventListener("gj:install", look);
    window.addEventListener("appinstalled", done);
    return () => { window.removeEventListener("gj:install", look); window.removeEventListener("appinstalled", done); };
  }, []);
  if (installed) return null;
  return (
    <Card className="mb-6">
      <CardTitle>Uygulama olarak yükle</CardTitle>
      <p className="mt-1 text-sm text-ink-soft">Siteyi telefonunun ya da bilgisayarının ana ekranına ekle; yoklama ve duyurulara tek dokunuşla ulaş.</p>
      {ready
        ? <Button className="mt-3" onClick={async () => { const e = install; install = null; setReady(false); await e?.prompt(); }}>Yükle</Button>
        : <p className="mt-3 text-sm">iPhone: Safari’de <strong>Paylaş → Ana Ekrana Ekle</strong>. Diğer cihazlar: tarayıcı menüsünde <strong>Uygulamayı yükle</strong> ya da <strong>Ana ekrana ekle</strong>.</p>}
    </Card>
  );
}
