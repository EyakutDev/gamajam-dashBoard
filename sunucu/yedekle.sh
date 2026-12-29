#!/usr/bin/env bash
# "yedek" servisinde çalışır. Elle hemen yedek: docker compose -f sunucu/compose.yml exec yedek bash /yedekle.sh
set -euo pipefail
umask 077
al() {
  local ad; ad=$(date -u +%Y%m%d-%H%M%S)
  local d="/yedekler/.$ad"
  mkdir -p "$d"
  # Önce veritabanı: arada yüklenen dosyanın kaydı olup kendisi eksik kalmasın
  pg_dump --format=custom --no-owner --no-privileges --file="$d/veritabani.dump"
  pg_restore --list "$d/veritabani.dump" > /dev/null
  tar -czf "$d/depo.tar.gz" -C /dosyalar .
  (cd "$d" && sha256sum -- * > SHA256SUMS)
  mv "$d" "/yedekler/$ad"
  find /yedekler -mindepth 1 -maxdepth 1 -type d -name '20*-*' -mtime +14 -exec rm -rf {} +
  echo "Yedek hazır: sunucu/yedekler/$ad"
}
if [ "${1:-}" != dongu ]; then al; exit; fi
while true; do
  sleep $(( ( $(date -u -d 'tomorrow 00:30' +%s) - $(date -u +%s) ) ))
  al || echo "YEDEK ALINAMADI" >&2
done
