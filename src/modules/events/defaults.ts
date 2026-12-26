import "server-only";
import type { Prisma } from "@prisma/client";
import { seedCategories } from "@/modules/organization/budget";

/** Yeni (kopyasız) etkinlik için makul varsayılan kriterler ve ödüller. */
export async function seedDefaults(tx: Prisma.TransactionClient, eventId: string) {
  await seedCategories(eventId, tx);
  await tx.criterion.createMany({
    data: [
      { eventId, scope: "APPLICATION", name: "Teknik deneyim", weight: 0.35, order: 1 },
      { eventId, scope: "APPLICATION", name: "Portfolyo / GitHub", weight: 0.25, order: 2 },
      { eventId, scope: "APPLICATION", name: "Motivasyon", weight: 0.25, order: 3 },
      { eventId, scope: "APPLICATION", name: "Akademik durum", weight: 0.15, order: 4 },
      { eventId, scope: "JURY", name: "Temaya uygunluk", weight: 0.25, order: 1 },
      { eventId, scope: "JURY", name: "Oynanış", weight: 0.3, order: 2 },
      { eventId, scope: "JURY", name: "Görsel ve ses", weight: 0.25, order: 3 },
      { eventId, scope: "JURY", name: "Yaratıcılık", weight: 0.2, order: 4 },
    ],
  });
  await tx.awardCategory.createMany({
    data: [
      { eventId, name: "Genel sıralama", source: "JURY", places: 3, order: 1 },
      { eventId, name: "Halkın favorisi", source: "PUBLIC_VOTE", places: 1, order: 2 },
    ],
  });
  await tx.certificateTemplate.createMany({
    data: [
      { eventId, kind: "PARTICIPANT", title: "Katılım Belgesi", body: "{{name}}, {{eventName}} oyun geliştirme kampı ve Game Jam etkinliğini başarıyla tamamlamıştır." },
      { eventId, kind: "INSTRUCTOR", title: "Teşekkür Belgesi", body: "{{name}}, {{eventName}} kapsamında eğitmen olarak {{hours}} saat eğitim vermiştir." },
      { eventId, kind: "ASSISTANT", title: "Teşekkür Belgesi", body: "{{name}}, {{eventName}} kapsamında yardımcı eğitmen olarak görev almıştır." },
      { eventId, kind: "JURY", title: "Teşekkür Belgesi", body: "{{name}}, {{eventName}} Game Jam jürisinde görev almıştır." },
      { eventId, kind: "AWARD", title: "Başarı Belgesi", body: "{{name}}, {{eventName}} Game Jam'de “{{game}}” oyunuyla {{award}} kazanmıştır." },
    ],
  });
}
