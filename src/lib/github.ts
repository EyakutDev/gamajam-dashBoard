export const GITHUB_HINT = "https://github.com/kullanici-adi";
export const githubUrl = (username: string | null | undefined) => (username ? `https://github.com/${username}` : "");

/** Profil bağlantısından kullanıcı adını çıkarır. Çıplak kullanıcı adı, depo ya da başka site bağlantısı null döner. */
export function parseGithubUrl(input: string): string | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([a-z\d](?:[a-z\d-]{0,38}))\/?(?:[?#].*)?$/i.exec(input.trim());
  return m ? m[1] : null;
}
