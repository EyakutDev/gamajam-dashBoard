import "server-only";

/**
 * Microsoft Teams entegrasyonu – yönetici onayı (Graph API izinleri) GEREKTİRMEYEN iki yol:
 *  1) Derin bağlantı: Teams'te ilgili kişiyle sohbeti, mesaj önceden yazılmış halde açar.
 *     https://learn.microsoft.com/microsoftteams/platform/concepts/build-and-test/deep-link-teams
 *  2) Kanal "Workflows" webhook'u: kanal sahibinin oluşturduğu adrese Adaptive Card gönderir.
 */

const MAX_DEEPLINK_MESSAGE = 1800; // URL uzunluğu sınırları için

export function teamsChatLink(emails: string | string[], message: string) {
  const users = (Array.isArray(emails) ? emails : [emails]).join(",");
  const msg = message.length > MAX_DEEPLINK_MESSAGE ? message.slice(0, MAX_DEEPLINK_MESSAGE - 1) + "…" : message;
  return `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(users)}&message=${encodeURIComponent(msg)}`;
}

/** Yalnızca Microsoft'un webhook alan adlarına istek atılır (sunucu taraflı istek sahteciliğine karşı). */
const TEAMS_HOSTS = [/\.logic\.azure\.com$/, /\.webhook\.office\.com$/, /\.powerplatform\.com$/, /\.powerautomate\.com$/];
export function isTeamsWebhookHost(hostname: string) {
  return TEAMS_HOSTS.some((r) => r.test(hostname.toLowerCase()));
}

export async function postToTeamsChannel(webhookUrl: string, title: string, text: string, link?: string) {
  const url = new URL(webhookUrl);
  if (url.protocol !== "https:") throw new Error("Webhook adresi HTTPS olmalı");
  if (!isTeamsWebhookHost(url.hostname)) throw new Error("Webhook adresi bir Microsoft Teams/Power Automate adresi olmalı");
  const card = {
    type: "AdaptiveCard",
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    version: "1.4",
    body: [
      { type: "TextBlock", text: title, weight: "Bolder", size: "Medium", wrap: true },
      { type: "TextBlock", text, wrap: true },
    ],
    actions: link ? [{ type: "Action.OpenUrl", title: "Aç", url: link }] : [],
  };
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "message", attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", content: card }] }),
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!res.ok) throw new Error(`Teams webhook ${res.status}`);
}
