#!/usr/bin/env bash
# Yedek alır: npm run db:backup [-- klasör]
# Veritabanı tek dosyada (pg_dump özel biçimi), diskteki dosyalar varsa ayrı arşivde. Yedekler kişisel veri içerir.
set -euo pipefail
umask 077
[ -f .env ] && [ -z "${DATABASE_URL:-}" ] && { set -a; . ./.env; set +a; }
# Prisma'ya özgü adres parametreleri (schema, pgbouncer...) pg_dump'ta geçersizdir; yalnızca sslmode kalır
temiz() { node -e 'const u=new URL(process.argv[1]),s=u.searchParams.get("sslmode");u.search=s?"?sslmode="+s:"";console.log(u.href)' "$1"; }
URL=$(temiz "${DIRECT_URL:-${DATABASE_URL:?DATABASE_URL gerekli}}")
DIR="${1:-yedekler}/$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$DIR"
pg_dump --format=custom --no-owner --no-privileges --file="$DIR/veritabani.dump" "$URL"
pg_restore --list "$DIR/veritabani.dump" > /dev/null
STORE="${LOCAL_STORAGE_DIR:-.storage}"
if [ -z "${S3_ENDPOINT:-}" ] && [ -d "$STORE" ]; then tar -czf "$DIR/dosyalar.tar.gz" -C "$STORE" .; fi
(cd "$DIR" && sha256sum -- * > SHA256SUMS)
echo "Yedek hazır: $DIR"
[ -n "${S3_ENDPOINT:-}" ] && echo "Dosyalar S3 deposunda; kova yedeği README'deki komutla ayrıca alınır."
exit 0
