#!/usr/bin/env bash
# Kendi sunucunuza kurar; yeniden çalıştırınca son sürüme günceller, verilere dokunmaz:
#   sudo bash sunucu/kur.sh
# Ayrıntılar: docs/sunucu.md
set -euo pipefail
cd "$(dirname "$0")"
AYAR=.env
yaz() { printf '\n\033[1m▶ %s\033[0m\n' "$*"; }
dur() { printf '\n✗ %s\n' "$*" >&2; exit 1; }
sor() { local c; read -r -p "$1 " c < /dev/tty || true; printf '%s' "${c:-${2:-}}"; }
evet() { [[ "$(sor "$1 [E/h]" e)" =~ ^[eEyY] ]]; }
gizli() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
[ "$(id -u)" = 0 ] || dur "Yönetici yetkisi gerekli: sudo bash sunucu/kur.sh"

yaz "Sunucu denetleniyor"
if ! docker compose version > /dev/null 2>&1; then
  evet "Docker kurulu değil. Resmî betikle (get.docker.com) kurulsun mu?" || dur "Docker olmadan kurulamaz."
  curl -fsSL https://get.docker.com -o /tmp/docker-kur.sh && sh /tmp/docker-kur.sh && rm -f /tmp/docker-kur.sh
fi
docker info > /dev/null 2>&1 || dur "Docker çalışmıyor: systemctl start docker"
BELLEK=$(awk '/^(MemTotal|SwapTotal)/{t+=$2} END{print int(t/1024)}' /proc/meminfo)
if [ "$BELLEK" -lt 3000 ]; then
  echo "Bellek (takas dahil) $BELLEK MB; derleme için en az 3000 MB gerekir."
  if [ ! -e /takas-gamejam ] && evet "2 GB takas dosyası (/takas-gamejam) eklensin mi?"; then
    fallocate -l 2G /takas-gamejam && chmod 600 /takas-gamejam && mkswap /takas-gamejam > /dev/null && swapon /takas-gamejam
    echo '/takas-gamejam none swap sw 0 0' >> /etc/fstab
  fi
fi
BOS=$(df -Pm . | awk 'NR==2{print $4}')
[ "$BOS" -gt 6000 ] || dur "Diskte $BOS MB boş yer var; en az 6000 MB gerekir."

if [ ! -f "$AYAR" ]; then
  yaz "İlk kurulum"
  IP=${IP:-$(curl -4fsS --max-time 8 https://api.ipify.org || true)}
  [[ "$IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || IP=$(sor "Sunucunun genel IPv4 adresi:")
  [[ "$IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || dur "Geçerli bir IPv4 adresi gerekli."
  KOK="${IP//./-}.sslip.io"
  echo "Site adresi: https://gamejam.$KOK"

  VEKIL=0 YEREL_PORT=8088
  if ss -Hltn '( sport = :80 or sport = :443 )' | grep -q .; then
    echo "80/443 portunu şu program kullanıyor:"
    ss -Hltnp '( sport = :80 or sport = :443 )' | awk '{print "  " $4 "  " $6}'
    evet "Ona dokunmadan, onun arkasında çalışacak biçimde kurulsun mu?" || dur "Portlar boşalınca yeniden çalıştırın."
    VEKIL=1
    while ss -Hltn "sport = :$YEREL_PORT" | grep -q .; do YEREL_PORT=$((YEREL_PORT + 1)); done
  fi

  echo; echo "E-posta (Gmail: hesapta iki adımlı doğrulama açıkken 'uygulama şifresi' üretin). Boş geçerseniz sonra eklenir."
  SMTP_USER=$(sor "Gönderen e-posta adresi:")
  SMTP_PASS="" SMTP_HOST=""
  if [ -n "$SMTP_USER" ]; then
    SMTP_HOST=$(sor "SMTP sunucusu [smtp.gmail.com]:" smtp.gmail.com)
    read -r -s -p "Uygulama şifresi (ekranda görünmez): " SMTP_PASS < /dev/tty; echo
    [ "$SMTP_HOST" != smtp.gmail.com ] || SMTP_PASS=${SMTP_PASS// /}
    [[ "$SMTP_USER$SMTP_HOST$SMTP_PASS" != *"'"* ]] || dur "E-posta bilgilerinde tek tırnak (') kullanılamaz."
  fi

  umask 077
  cat > "$AYAR.yeni" <<AYARLAR
# kur.sh üretti. Gizlidir, depoya girmez. Değişiklikten sonra: sudo bash sunucu/kur.sh
SITE_HOST=gamejam.$KOK
DOSYA_HOST=dosya.$KOK
OYUN_HOST=oyun.$KOK
VEKIL=$VEKIL
YEREL_PORT=$YEREL_PORT
APP_SECRET=$(gizli)
CRON_SECRET=$(gizli)
DB_PASSWORD=$(gizli)
S3_PASSWORD=$(gizli)
SEED_PASSWORD=Gj-$(gizli | head -c 14)-Aa1
SMTP_HOST='$SMTP_HOST'
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER='$SMTP_USER'
SMTP_PASS='$SMTP_PASS'
MAIL_FROM='BAÜN Game Jam <${SMTP_USER:-noreply@example.com}>'
GITHUB_TOKEN=
AYARLAR
  mv "$AYAR.yeni" "$AYAR"
  umask 022
fi
oku() { sed -n "s/^$1=//p" "$AYAR" | tail -1 | sed "s/^'\(.*\)'\$/\1/"; }
SITE=$(oku SITE_HOST)
DC=(docker compose --env-file "$AYAR" -f compose.yml)
[ "$(oku VEKIL)" != 1 ] || DC+=(-f compose.vekil.yml)
[ -z "${EK_COMPOSE:-}" ] || DC+=(-f "$EK_COMPOSE")

yaz "Uygulama derleniyor (ilk seferde birkaç dakika sürer)"
"${DC[@]}" build app
mkdir -p yedekler && chmod 700 yedekler
yaz "Servisler başlatılıyor"
"${DC[@]}" up -d --wait db s3
# Depoya ağ içinden ulaşılır; HTTPS sertifikası henüz hazır olmasa da çalışır
is() { "${DC[@]}" run --rm --no-deps -T -e S3_ENDPOINT=http://s3:9000 -e SEED_PASSWORD="$(oku SEED_PASSWORD)" app "$@"; }
for i in $(seq 15); do is npm run -s depo:kur && break; [ "$i" -lt 15 ] || dur "Dosya deposu açılmadı: docker logs gamejam-s3-1"; sleep 2; done
"${DC[@]}" up -d --wait --remove-orphans

SAYI=$("${DC[@]}" exec -T db psql -U gamejam -Atc 'select (select count(*) from "Faculty") + (select count(*) from "User")')
if [ "$SAYI" = 0 ]; then
  if evet "Örnek etkinlikler ve her rol için demo hesabı yüklensin mi? (Hocaya göstermek için önerilir)"; then
    yaz "Örnek veri yükleniyor"; is npm run -s db:seed
    echo "Bu şifreyi not edin; yalnızca dersin hocasıyla paylaşın."
  else
    is npm run -s db:seed -- --yalniz-temel
    is npm run -s yonetici -- "$(sor "Yönetici e-postası:")" "$(sor "Adı:")" "$(sor "Soyadı:")"
  fi
fi
docker image prune -f > /dev/null

if [ "$(oku VEKIL)" = 1 ]; then
  sed "s/__SITE__/$SITE/;s/__DOSYA__/$(oku DOSYA_HOST)/;s/__OYUN__/$(oku OYUN_HOST)/;s/__PORT__/$(oku YEREL_PORT)/" nginx.ornek.conf > nginx-gamejam.conf
  yaz "Son adım: öndeki web sunucusu"
  echo "nginx ayarı hazır: $PWD/nginx-gamejam.conf"
  echo "  cp $PWD/nginx-gamejam.conf /etc/nginx/conf.d/gamejam.conf && nginx -t && systemctl reload nginx"
  echo "  certbot --nginx -d $SITE -d $(oku DOSYA_HOST) -d $(oku OYUN_HOST)"
  echo "nginx değilse üç adresi de http://127.0.0.1:$(oku YEREL_PORT) adresine yönlendirin (Host başlığı korunarak): docs/sunucu.md"
else
  yaz "HTTPS bekleniyor"
  for i in $(seq 30); do curl -fsS --max-time 5 ${CURL_EK:-} -o /dev/null "https://$SITE/giris" 2> /dev/null && TAMAM=1 && break; sleep 3; done
  [ "${TAMAM:-0}" = 1 ] || dur "Site kuruldu ama https://$SITE açılmıyor. Sunucu sağlayıcınızın güvenlik duvarında 80 ve 443 portlarını açın. Günlük: docker logs gamejam-caddy-1"
fi
yaz "Hazır: https://$SITE"
