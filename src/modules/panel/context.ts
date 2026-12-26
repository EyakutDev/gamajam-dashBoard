import "server-only";
import type { EventRole } from "@prisma/client";
import { cache } from "react";
import { redirect, notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/modules/auth/session";
import { getEventRoles, isAdmin } from "@/modules/authz/policy";

/** Panel sayfaları için: oturum + etkinlik + kullanıcının o etkinlikteki rolleri. */
export const getPanelEvent = cache(async (eventId: string) => {
  const user = await getCurrentUser();
  if (!user) redirect(`/giris?next=/panel/e/${eventId}`);
  if (user.mustChangePassword) redirect("/hesap/sifre?zorunlu=1");
  const event = await db.event.findUnique({ where: { id: eventId }, include: { activeTheme: true } });
  if (!event) notFound();
  const admin = isAdmin(user);
  const roles: EventRole[] = [...new Set([...(admin ? (["ORGANIZER"] as const) : []), ...(await getEventRoles(user.id, eventId))])];
  if (roles.length === 0) notFound(); // yetkisiz etkinliğin varlığı da gizlenir
  const has = (...r: EventRole[]) => roles.some((x) => r.includes(x));
  return { user, event, roles, has, admin };
});

/** Belirli rol gerektiren panel sayfaları; yetki yoksa 404. */
export async function requirePanelRole(eventId: string, ...allowed: EventRole[]) {
  const ctx = await getPanelEvent(eventId);
  if (!ctx.has(...allowed)) notFound();
  return ctx;
}

export type MenuItem = { href: string; label: string; group: string };

export function buildMenu(eventId: string, roles: EventRole[]): MenuItem[] {
  const base = `/panel/e/${eventId}`;
  const items: MenuItem[] = [];
  const has = (r: EventRole) => roles.includes(r);
  if (has("PARTICIPANT")) {
    items.push(
      { group: "Katılımcı", href: `${base}/katilimci`, label: "Panelim" },
      { group: "Katılımcı", href: `${base}/katilimci/program`, label: "Eğitim programı" },
      { group: "Katılımcı", href: `${base}/katilimci/pasaport`, label: "Jam Pasaportu" },
      { group: "Katılımcı", href: `${base}/katilimci/girdiler`, label: "Yaratıcı girdiler" },
      { group: "Katılımcı", href: `${base}/takim`, label: "Takımım" },
    );
  }
  if (has("INSTRUCTOR") || has("ASSISTANT")) {
    items.push(
      { group: "Eğitmen", href: `${base}/egitmen`, label: "Eğitimlerim" },
      { group: "Eğitmen", href: `${base}/egitmen/hakedis`, label: "Hakedişim" },
      { group: "Eğitmen", href: `${base}/destek`, label: "Destek masası" },
    );
  }
  if (has("JURY")) items.push({ group: "Jüri", href: `${base}/juri-paneli`, label: "Değerlendirme" });
  if (has("ORGANIZER")) {
    items.push(
      { group: "Yönetim", href: `${base}`, label: "Genel bakış" },
      { group: "Yönetim", href: `${base}/ayarlar`, label: "Etkinlik ayarları" },
      { group: "Yönetim", href: `${base}/tema`, label: "Görsel tema" },
      { group: "Yönetim", href: `${base}/personel`, label: "Ekip ve roller" },
      { group: "Seçim", href: `${base}/basvurular`, label: "Başvurular" },
      { group: "Seçim", href: `${base}/kriterler`, label: "Kriterler" },
      { group: "Seçim", href: `${base}/kabul`, label: "Kabul ve davetler" },
      { group: "Kamp", href: `${base}/egitimler`, label: "Eğitimler" },
      { group: "Kamp", href: `${base}/yoklama`, label: "Yoklama" },
      { group: "Kamp", href: `${base}/hakedis`, label: "Hakedişler" },
      { group: "Jam", href: `${base}/takimlar`, label: "Takımlar" },
      { group: "Jam", href: `${base}/jam`, label: "Jam kontrol" },
      { group: "Jam", href: `${base}/oyunlar`, label: "Oyunlar" },
      { group: "Jam", href: `${base}/destek`, label: "Destek masası" },
      { group: "Jam", href: `${base}/juri`, label: "Jüri ve ödüller" },
      { group: "İletişim", href: `${base}/duyurular`, label: "Duyurular" },
      { group: "İletişim", href: `${base}/sablonlar`, label: "Mesaj şablonları" },
      { group: "İletişim", href: `${base}/e-postalar`, label: "E-posta durumu" },
      { group: "İletişim", href: `${base}/medya`, label: "Medya moderasyonu" },
      { group: "Organizasyon", href: `${base}/sertifikalar`, label: "Sertifikalar" },
      { group: "Organizasyon", href: `${base}/butce`, label: "Bütçe ve sponsor" },
      { group: "Organizasyon", href: `${base}/kaynaklar`, label: "Ekipman ve ikram" },
      { group: "Organizasyon", href: `${base}/gorevler`, label: "Görev dağılımı" },
      { group: "Organizasyon", href: `${base}/raporlar`, label: "Raporlar" },
      { group: "Organizasyon", href: `${base}/denetim`, label: "Denetim kaydı" },
    );
  }
  items.push(
    { group: "Etkinlik", href: `${base}/duyuru-panosu`, label: "Duyurular" },
    { group: "Etkinlik", href: `${base}/galeri`, label: "Galeri" },
    { group: "Etkinlik", href: "/panel/belgelerim", label: "Belgelerim" },
  );
  // Birden fazla rolü olan kişide aynı bağlantı iki kez görünmesin
  return items.filter((it, i) => items.findIndex((x) => x.href === it.href) === i);
}
