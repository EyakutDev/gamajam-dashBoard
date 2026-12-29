# Kendi sunucunuz için uygulama imajı. Kurulum: docs/sunucu.md (sunucu/kur.sh)
ARG NODE_IMAGE=node:22-bookworm
FROM ${NODE_IMAGE}
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY prisma/schema.prisma prisma/
# Geliştirme paketleri de gerekir: migrasyon, örnek veri ve yönetim komutları bu imajdan çalışır
RUN npm ci --no-audit --no-fund
COPY . .
# Bu adresler güvenlik başlıklarına derleme sırasında yazılır; değişirse imaj yeniden derlenir
ARG APP_URL S3_ENDPOINT PUBLIC_FILES_URL GAMES_ORIGIN
# Aşağıdaki gizli değerler yalnızca derlemenin env denetimini geçmek içindir; gerçekleri çalışırken verilir
RUN APP_URL=$APP_URL S3_ENDPOINT=$S3_ENDPOINT PUBLIC_FILES_URL=$PUBLIC_FILES_URL GAMES_ORIGIN=$GAMES_ORIGIN \
    APP_SECRET=derleme-icin-gecici-deger-0123456789 CRON_SECRET=derleme-icin-gecici \
    DATABASE_URL=postgresql://x:x@127.0.0.1:1/x DIRECT_URL=postgresql://x:x@127.0.0.1:1/x \
    npm run build && chown -R node:node .next
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && exec npx next start"]
