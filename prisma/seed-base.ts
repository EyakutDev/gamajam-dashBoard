import type { PrismaClient } from "@prisma/client";

/** BAÜN fakülte/yüksekokul ve bölüm listesi (yönetim panelinden değiştirilebilir). */
export const FACULTIES: Record<string, string[]> = {
  "Mühendislik Fakültesi": ["Bilgisayar Mühendisliği", "Elektrik-Elektronik Mühendisliği", "Endüstri Mühendisliği", "Makine Mühendisliği", "İnşaat Mühendisliği"],
  "Fen-Edebiyat Fakültesi": ["Matematik", "Fizik", "Türk Dili ve Edebiyatı", "Tarih"],
  "Güzel Sanatlar Fakültesi": ["Grafik Tasarım", "Resim", "Müzik"],
  "Mimarlık Fakültesi": ["Mimarlık", "İç Mimarlık"],
  "İktisadi ve İdari Bilimler Fakültesi": ["İşletme", "İktisat", "Yönetim Bilişim Sistemleri"],
  "Necatibey Eğitim Fakültesi": ["Bilgisayar ve Öğretim Teknolojileri Eğitimi", "Matematik Eğitimi"],
  "Balıkesir Meslek Yüksekokulu": ["Bilgisayar Programcılığı", "Grafik Tasarımı"],
};

export async function seedFaculties(db: PrismaClient) {
  for (const [name, deps] of Object.entries(FACULTIES)) {
    const f = await db.faculty.upsert({ where: { name }, create: { name }, update: {} });
    for (const d of deps) await db.department.upsert({ where: { facultyId_name: { facultyId: f.id, name: d } }, create: { facultyId: f.id, name: d }, update: {} });
  }
}
