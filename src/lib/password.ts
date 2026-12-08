import { hash, verify } from "@node-rs/argon2";

// OWASP önerisi: Argon2id, m=19 MiB, t=2, p=1
const OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (plain: string) => hash(plain, OPTS);

export async function verifyPassword(hashed: string | null | undefined, plain: string) {
  if (!hashed) {
    // Kullanıcı yoksa da aynı sürede yanıt vermek için sahte doğrulama (kullanıcı adı keşfini zorlaştırır)
    await hash(plain, OPTS);
    return false;
  }
  try {
    return await verify(hashed, plain);
  } catch {
    return false;
  }
}

export const passwordPolicy = {
  min: 10,
  message: "Şifre en az 10 karakter olmalı; harf ve rakam içermelidir.",
  test: (p: string) => p.length >= 10 && /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(p) && /\d/.test(p),
};
