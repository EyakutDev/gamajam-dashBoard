import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

/**
 * GitHub profil analizi (REST API, salt okunur). Sonuçlar 24 saat önbelleklenir; ETag ile koşullu istek atılır.
 * GitHub erişilemezse son başarılı veri "eski" işaretiyle gösterilir, sistem çalışmaya devam eder (kabul testi 21).
 */
export type RepoSummary = {
  name: string; url: string; description: string | null; language: string | null; stars: number; forks: number;
  pushedAt: string; isFork: boolean; topics: string[]; gameRelated: boolean; homepage: string | null;
};
export type GithubSummary = {
  username: string; name: string | null; avatarUrl: string; profileUrl: string; bio: string | null; createdAt: string;
  followers: number; publicRepos: number; totalStars: number; activeReposLastYear: number; lastPushAt: string | null;
  languages: { name: string; count: number; percent: number }[];
  gameRepos: RepoSummary[]; topRepos: RepoSummary[];
  signals: string[];
};
export type GithubResult =
  | { status: "ok" | "stale"; data: GithubSummary; fetchedAt: Date; note?: string }
  | { status: "not_found" | "unavailable" | "none"; note: string };

const TTL_MS = 24 * 3600e3;
const RETRY_AFTER_FAIL_MS = 5 * 60e3;
const GAME_RE = /\b(game|games|oyun|jam|unity|godot|unreal|phaser|pygame|love2d|monogame|gamedev|itch|platformer|roguelike|shooter|puzzle|rpg)\b/i;
const GAME_LANGS = new Set(["GDScript", "ShaderLab", "HLSL", "GLSL"]);

let tokenRejected = false;

async function gh(path: string, etag?: string | null): Promise<Response> {
  const useToken = !!env.GITHUB_TOKEN && !tokenRejected;
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "gamejam-platform",
      ...(useToken ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}),
      ...(etag ? { "If-None-Match": etag } : {}),
    },
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  // Token geçersiz/iptal edilmişse herkese açık (anonim) erişimle devam edilir; hata loglanır.
  if (res.status === 401 && useToken) {
    tokenRejected = true;
    console.warn("[github] GITHUB_TOKEN reddedildi; anonim erişime geçiliyor.");
    return gh(path, etag);
  }
  return res;
}

function summarize(user: Record<string, unknown>, repos: Record<string, unknown>[]): GithubSummary {
  const yearAgo = Date.now() - 365 * 864e5;
  const mapped: RepoSummary[] = repos.map((r) => {
    const topics = (r.topics as string[]) ?? [];
    const text = `${r.name} ${r.description ?? ""} ${topics.join(" ")}`;
    return {
      name: String(r.name), url: String(r.html_url), description: (r.description as string) ?? null, language: (r.language as string) ?? null,
      stars: Number(r.stargazers_count ?? 0), forks: Number(r.forks_count ?? 0), pushedAt: String(r.pushed_at), isFork: Boolean(r.fork), topics,
      homepage: (r.homepage as string) || null,
      gameRelated: GAME_RE.test(text) || GAME_LANGS.has(String(r.language)),
    };
  });
  const own = mapped.filter((r) => !r.isFork);
  const langCount = new Map<string, number>();
  for (const r of own) if (r.language) langCount.set(r.language, (langCount.get(r.language) ?? 0) + 1);
  const totalLang = [...langCount.values()].reduce((a, b) => a + b, 0) || 1;
  const languages = [...langCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, count]) => ({ name, count, percent: Math.round((count / totalLang) * 100) }));
  const totalStars = own.reduce((s, r) => s + r.stars, 0);
  const active = own.filter((r) => new Date(r.pushedAt).getTime() > yearAgo).length;
  const gameRepos = own.filter((r) => r.gameRelated).slice(0, 6);
  const topRepos = [...own].sort((a, b) => b.stars - a.stars || +new Date(b.pushedAt) - +new Date(a.pushedAt)).slice(0, 5);
  const lastPush = own.map((r) => r.pushedAt).sort().pop() ?? null;
  const ageYears = (Date.now() - new Date(String(user.created_at)).getTime()) / (365 * 864e5);

  const signals: string[] = [];
  if (gameRepos.length) signals.push(`${gameRepos.length} oyunla ilgili depo`);
  if (active >= 5) signals.push("Son bir yılda düzenli aktif");
  else if (active === 0) signals.push("Son bir yılda aktivite yok");
  if (totalStars >= 10) signals.push(`${totalStars} yıldız`);
  if (ageYears < 0.25) signals.push("Hesap çok yeni (3 aydan az)");
  if (own.length === 0) signals.push("Kendi deposu yok (yalnızca fork)");
  if (own.some((r) => r.homepage)) signals.push("Yayında demo bağlantısı var");

  return {
    username: String(user.login), name: (user.name as string) ?? null, avatarUrl: String(user.avatar_url), profileUrl: String(user.html_url),
    bio: (user.bio as string) ?? null, createdAt: String(user.created_at), followers: Number(user.followers ?? 0), publicRepos: Number(user.public_repos ?? 0),
    totalStars, activeReposLastYear: active, lastPushAt: lastPush, languages, gameRepos, topRepos, signals,
  };
}

export async function getGithubSummary(usernameRaw: string | null | undefined, opts: { force?: boolean } = {}): Promise<GithubResult> {
  const username = usernameRaw?.trim().toLowerCase();
  if (!username) return { status: "none", note: "GitHub kullanıcı adı verilmemiş." };
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38})$/.test(username)) return { status: "not_found", note: "Geçersiz kullanıcı adı." };

  const cache = await db.githubProfileCache.findUnique({ where: { username } });
  const fresh = cache && cache.status === "ok" && Date.now() - cache.fetchedAt.getTime() < TTL_MS;
  if (fresh && !opts.force) return { status: "ok", data: cache.data as unknown as GithubSummary, fetchedAt: cache.fetchedAt };
  if (cache?.status === "not_found" && Date.now() - cache.fetchedAt.getTime() < TTL_MS && !opts.force) return { status: "not_found", note: "GitHub'da bu kullanıcı bulunamadı." };
  // Devre kesici: son deneme kısa süre önce başarısız olduysa GitHub'ı tekrar zorlamayız
  if (cache?.status === "error" && Date.now() - cache.fetchedAt.getTime() < RETRY_AFTER_FAIL_MS && !opts.force) {
    return cache.data && (cache.data as { username?: string }).username
      ? { status: "stale", data: cache.data as unknown as GithubSummary, fetchedAt: cache.fetchedAt, note: "GitHub şu an erişilemiyor; son kaydedilen veri gösteriliyor." }
      : { status: "unavailable", note: "GitHub şu an erişilemiyor. Daha sonra tekrar deneyin." };
  }

  try {
    const ures = await gh(`/users/${username}`, cache?.status === "ok" ? cache.etag : null);
    if (ures.status === 304 && cache) {
      await db.githubProfileCache.update({ where: { username }, data: { fetchedAt: new Date() } });
      return { status: "ok", data: cache.data as unknown as GithubSummary, fetchedAt: new Date() };
    }
    if (ures.status === 404) {
      await db.githubProfileCache.upsert({ where: { username }, create: { username, data: {}, fetchedAt: new Date(), status: "not_found" }, update: { data: {}, fetchedAt: new Date(), status: "not_found" } });
      return { status: "not_found", note: "GitHub'da bu kullanıcı bulunamadı." };
    }
    if (!ures.ok) throw new Error(`GitHub ${ures.status}`);
    const user = (await ures.json()) as Record<string, unknown>;
    const rres = await gh(`/users/${username}/repos?per_page=100&sort=pushed&type=owner`);
    if (!rres.ok) throw new Error(`GitHub repos ${rres.status}`);
    const repos = (await rres.json()) as Record<string, unknown>[];
    const data = summarize(user, repos);
    const row = { data: data as unknown as Prisma.InputJsonValue, etag: ures.headers.get("etag"), fetchedAt: new Date(), status: "ok" };
    await db.githubProfileCache.upsert({ where: { username }, create: { username, ...row }, update: row });
    return { status: "ok", data, fetchedAt: row.fetchedAt };
  } catch (e) {
    console.warn("[github] erişilemedi:", e instanceof Error ? e.message : e);
    if (cache) {
      await db.githubProfileCache.update({ where: { username }, data: { status: "error", fetchedAt: new Date() } });
      if ((cache.data as { username?: string })?.username)
        return { status: "stale", data: cache.data as unknown as GithubSummary, fetchedAt: cache.fetchedAt, note: "GitHub şu an erişilemiyor; son kaydedilen veri gösteriliyor." };
    } else {
      await db.githubProfileCache.create({ data: { username, data: {}, fetchedAt: new Date(), status: "error" } }).catch(() => undefined);
    }
    return { status: "unavailable", note: "GitHub şu an erişilemiyor. Başvuru değerlendirmesine diğer bilgilerle devam edebilirsiniz." };
  }
}
