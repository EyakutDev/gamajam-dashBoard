#!/usr/bin/env bash
# Yedeği geri yükler: npm run db:restore -- yedekler/<tarih> <hedef-veritabanı-adresi> [dosya klasörü]
# Güvenlik için yalnızca BOŞ bir veritabanına yükler; var olan veriyi asla silmez.
set -euo pipefail
DIR="${1:?Yedek klasörü gerekli}"; HEDEF="${2:?Hedef veritabanı adresi gerekli}"
(cd "$DIR" && sha256sum --check --quiet SHA256SUMS)
N=$(psql "$HEDEF" -Atc "select count(*) from information_schema.tables where table_schema='public'")
[ "$N" = 0 ] || { echo "Hedef veritabanında $N tablo var. Boş bir veritabanı verin." >&2; exit 1; }
pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$HEDEF" "$DIR/veritabani.dump"
if [ -f "$DIR/dosyalar.tar.gz" ] && [ -n "${3:-}" ]; then
  [ -z "$(ls -A "$3" 2>/dev/null)" ] || { echo "$3 klasörü boş değil." >&2; exit 1; }
  mkdir -p "$3" && tar -xzf "$DIR/dosyalar.tar.gz" -C "$3"
fi
echo "Geri yüklendi."
