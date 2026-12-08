# BAÜN Game Jam – Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu

Balıkesir Üniversitesi bünyesindeki kamp ve Game Jam etkinliklerinin başvurudan arşive kadar tüm süreçlerini
yöneten, yıllarca kullanılabilecek modüler web uygulaması (İleri İnternet Programlama dönem projesi).

> Belgeler geliştikçe güncellenir: kurulum, mimari, ER diyagramı, yetki matrisi, API, tehdit analizi ve test raporu `docs/` altındadır.

## Hızlı başlangıç

```bash
cp .env.example .env          # değerleri doldurun
docker compose up -d          # Postgres + MinIO + Mailpit
npm install
npm run db:migrate
npm run db:seed               # sentetik demo verisi
npm run dev
```
