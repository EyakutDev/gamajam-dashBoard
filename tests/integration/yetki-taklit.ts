/** Yetki testlerinde taklit edilen modüller: form doğrulaması yetkiyi gölgelemesin, hız sınırı ölçümü bozmasın. */
import type * as Action from "@/lib/action";

export const hizSiniri = { enforce: async () => undefined, hit: async () => ({ allowed: true }), reset: async () => undefined };
export const onbellek = { revalidatePath: () => undefined, revalidateTag: () => undefined };
/** Form geçerliyse gerçek değer, değilse ham girdi servise ulaşır; böylece karar her zaman yetki katmanına kalır. */
export const eylem = (a: typeof Action) => ({ ...a, parse: (s: never, i: unknown) => { try { return a.parse(s, i); } catch { return i; } } });
export const basliklar = (jar: Map<string, string>) => ({
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k) } : undefined), set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ "x-forwarded-for": "10.9.9.9", "user-agent": "vitest" }),
});
