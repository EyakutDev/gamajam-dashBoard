import type { MessageChannel } from "@prisma/client";
import { db, type Tx } from "@/lib/db";
import { escapeHtml, renderTemplate } from "@/lib/utils";

type Tpl = { subject?: string; body: string; description: string; vars: string[] };

/**
 * Varsayılan şablonlar. Organizatör panelden etkinliğe özel kopyasını düzenleyebilir (MessageTemplate).
 * Gövde düz metindir; {{değişken}} yer tutucuları desteklenir. HTML'e dönüştürülürken kaçışlanır.
 */
export const DEFAULT_TEMPLATES: Record<MessageChannel, Record<string, Tpl>> = {
  EMAIL: {
    "application.verify": {
      subject: "{{eventName}} başvurunu doğrula",
      body: "Merhaba {{firstName}},\n\n{{eventName}} başvurunu tamamlamak için e-posta adresini doğrula:\n{{link}}\n\nBağlantı {{hours}} saat geçerlidir. Bu başvuruyu sen yapmadıysan bu e-postayı yok sayabilirsin.",
      description: "Başvuru e-posta doğrulaması",
      vars: ["firstName", "eventName", "link", "hours"],
    },
    "application.received": {
      subject: "{{eventName}} başvurun alındı",
      body: "Merhaba {{firstName}},\n\nBaşvurun alındı. Son başvuru tarihine ({{deadline}}) kadar bilgilerini güncelleyebilir ve sonucu takip edebilirsin:\n{{link}}\n\nBol şans!",
      description: "Başvuru alındı onayı",
      vars: ["firstName", "eventName", "deadline", "link"],
    },
    "application.manage": {
      subject: "{{eventName}} başvuru yönetim bağlantın",
      body: "Merhaba {{firstName}},\n\nBaşvurunu görüntülemek ve güncellemek için:\n{{link}}\n\nBağlantı {{hours}} saat geçerlidir.",
      description: "Başvuru yönetim bağlantısı",
      vars: ["firstName", "eventName", "link", "hours"],
    },
    "application.accepted": {
      subject: "Tebrikler! {{eventName}} için kabul edildin",
      body: "Merhaba {{firstName}},\n\n{{eventName}} etkinliğine {{category}} olarak kabul edildin.\n\nHesabını etkinleştirip katılımını {{deadline}} tarihine kadar onaylaman gerekiyor:\n{{link}}\n\nBu süre içinde onay vermezsen yerin yedek listedeki adaya verilecektir.",
      description: "Kabul ve hesap aktivasyonu",
      vars: ["firstName", "eventName", "category", "deadline", "link"],
    },
    "application.rejected": {
      subject: "{{eventName}} başvuru sonucu",
      body: "Merhaba {{firstName}},\n\nBu yıl kontenjan sınırlı olduğu için seni aramıza alamadık. Bir sonraki etkinlikte başvurun önceliklendirilecek.\n\nİlgin için teşekkürler!",
      description: "Ret bildirimi",
      vars: ["firstName", "eventName"],
    },
    "application.waitlisted": {
      subject: "{{eventName}} – yedek listedesin",
      body: "Merhaba {{firstName}},\n\nŞu an yedek listede {{rank}}. sıradasın. Bir yer açılırsa sana hemen haber vereceğiz.",
      description: "Yedek liste bildirimi",
      vars: ["firstName", "eventName", "rank"],
    },
    "auth.reset": {
      subject: "Şifre sıfırlama",
      body: "Merhaba {{firstName}},\n\nŞifreni sıfırlamak için:\n{{link}}\n\nBağlantı {{minutes}} dakika geçerlidir ve yalnızca bir kez kullanılabilir. Bu isteği sen yapmadıysan bu e-postayı yok say.",
      description: "Şifre sıfırlama",
      vars: ["firstName", "link", "minutes"],
    },
    "staff.invite": {
      subject: "{{eventName}} – {{role}} daveti",
      body: "Merhaba {{firstName}},\n\n{{eventName}} etkinliğinde {{role}} olarak görev almanı istiyoruz.\n\nHesabını etkinleştirmek için:\n{{link}}",
      description: "Eğitmen/jüri/organizatör daveti",
      vars: ["firstName", "eventName", "role", "link"],
    },
    "invite.reminder": {
      subject: "Katılım onayın bekleniyor",
      body: "Merhaba {{firstName}},\n\n{{eventName}} katılımını henüz onaylamadın. Son tarih: {{deadline}}.\n{{link}}",
      description: "Katılım onayı hatırlatması",
      vars: ["firstName", "eventName", "deadline", "link"],
    },
    "training.changed": {
      subject: "Program değişikliği: {{title}}",
      body: "Merhaba {{firstName}},\n\n\"{{title}}\" eğitiminin bilgileri güncellendi.\nZaman: {{when}}\nKonum: {{location}}\n\n{{link}}",
      description: "Eğitim programı değişikliği",
      vars: ["firstName", "title", "when", "location", "link"],
    },
    "announcement": {
      subject: "{{eventName}}: {{title}}",
      body: "{{body}}\n\n{{link}}",
      description: "Duyuru e-postası",
      vars: ["eventName", "title", "body", "link"],
    },
    "reminder.generic": {
      subject: "Hatırlatma: {{title}}",
      body: "Merhaba {{firstName}},\n\n{{body}}\n\n{{link}}",
      description: "Genel hatırlatma",
      vars: ["firstName", "title", "body", "link"],
    },
  },
  TEAMS: {
    "teams.participant.accepted": {
      body: "Merhaba {{firstName}} 👋\n\n{{eventName}} etkinliğine {{category}} olarak kabul edildin, tebrikler!\n\nKatılımını {{deadline}} tarihine kadar şu bağlantıdan onaylaman gerekiyor:\n{{link}}\n\nKamp {{trainingStart}} başlıyor. Görüşmek üzere!\n– {{senderName}}",
      description: "Kabul edilen öğrenciye Teams mesajı",
      vars: ["firstName", "eventName", "category", "deadline", "link", "trainingStart", "senderName"],
    },
    "teams.instructor.invite": {
      body: "Merhaba {{firstName}},\n\n{{eventName}} kapsamında {{role}} olarak sizinle çalışmak isteriz.\n\nAtanan eğitimleriniz:\n{{trainings}}\n\nÜcret: {{rate}} (organizatörün onayladığı gerçekleşen süre üzerinden hesaplanır).\n\nHesabınızı etkinleştirmek ve materyal yüklemek için:\n{{link}}\n\nTeşekkürler,\n{{senderName}}",
      description: "Eğitmen / yardımcı eğitmen davet mesajı",
      vars: ["firstName", "eventName", "role", "trainings", "rate", "link", "senderName"],
    },
    "teams.channel.announcement": {
      body: "📣 {{title}}\n\n{{body}}\n\n{{link}}",
      description: "Teams kanalına duyuru",
      vars: ["title", "body", "link"],
    },
  },
};

export async function getTemplate(eventId: string | null, channel: MessageChannel, key: string, tx: Tx = db) {
  const override = eventId
    ? await tx.messageTemplate.findUnique({ where: { eventId_channel_key: { eventId, channel, key } } })
    : null;
  const def = DEFAULT_TEMPLATES[channel][key];
  if (!override && !def) throw new Error(`Şablon yok: ${channel}/${key}`);
  return { subject: override?.subject ?? def?.subject ?? "", body: override?.body ?? def!.body };
}

export async function renderMessage(
  eventId: string | null,
  channel: MessageChannel,
  key: string,
  vars: Record<string, string | number | null | undefined>,
  tx: Tx = db,
) {
  const t = await getTemplate(eventId, channel, key, tx);
  const subject = renderTemplate(t.subject, vars);
  const text = renderTemplate(t.body, vars);
  return { subject, text, html: emailLayout(subject, text) };
}

/** Düz metni güvenli HTML'e çevirir; bağlantıları tıklanabilir yapar. */
export function emailLayout(title: string, text: string) {
  const body = escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#D2452E">$1</a>')
    .replace(/\n/g, "<br>");
  return `<!doctype html><html lang="tr"><body style="margin:0;background:#F6F3EC;font-family:Inter,Arial,sans-serif;color:#22211F">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<div style="font-weight:800;font-size:18px;margin-bottom:16px">BAÜN Game Jam</div>
<div style="background:#FFFDF8;border:2px solid #22211F;border-radius:12px;padding:24px">
<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(title)}</h1>
<div style="font-size:15px;line-height:1.6">${body}</div></div>
<p style="font-size:12px;color:#6B655B;margin-top:16px">Bu e-posta otomatik gönderilmiştir.</p></div></body></html>`;
}
