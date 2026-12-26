/**
 * Dosya deposunu hazırlar: npm run depo:kur
 * İki kovayı (özel, genel) yoksa oluşturur ve tarayıcının doğrudan yükleyebilmesi için CORS iznini yazar.
 * Yerelde genel kovayı okumaya da açar; R2'de genel erişim panelden alan adı bağlanarak açılır.
 */
import { CreateBucketCommand, HeadBucketCommand, PutBucketCorsCommand, PutBucketPolicyCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "@/lib/env";

(async () => {
  if (!env.S3_ENDPOINT || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) return console.log("S3 ayarlı değil: dosyalar diske yazılıyor, kurulacak bir şey yok.");
  const s3 = new S3Client({ region: env.S3_REGION, endpoint: env.S3_ENDPOINT, forcePathStyle: true, requestChecksumCalculation: "WHEN_REQUIRED", credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY } });
  const yerel = /^(localhost|127\.0\.0\.1|s3)$/.test(new URL(env.S3_ENDPOINT).hostname);
  for (const Bucket of [env.S3_PRIVATE_BUCKET, env.S3_PUBLIC_BUCKET]) {
    const genel = Bucket === env.S3_PUBLIC_BUCKET;
    const var_ = await s3.send(new HeadBucketCommand({ Bucket })).then(() => true, (e) => { if (e?.$metadata?.httpStatusCode === 404) return false; throw e; });
    if (!var_) await s3.send(new CreateBucketCommand({ Bucket }));
    // Genel kovadaki oyun dosyaları iframe'in kendi kökeninden okunur; siteye yalnızca yükleme ve okuma izni gerekir
    const cors = s3.send(new PutBucketCorsCommand({ Bucket, CORSConfiguration: { CORSRules: [{ AllowedOrigins: [new URL(env.APP_URL).origin], AllowedMethods: ["GET", "PUT"], AllowedHeaders: ["content-type", "if-none-match"], MaxAgeSeconds: 3600 }] } }));
    const corsTamam = await cors.then(() => true, (e) => { if (!yerel) throw e; return false; });
    if (genel && yerel) await s3.send(new PutBucketPolicyCommand({ Bucket, Policy: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { AWS: ["*"] }, Action: ["s3:GetObject"], Resource: [`arn:aws:s3:::${Bucket}/*`] }] }) }));
    console.log(`${Bucket}: ${var_ ? "zaten vardı" : "oluşturuldu"}, ${genel ? "genel" : "özel"}${corsTamam ? ", CORS yazıldı" : ", sunucu CORS'u kendisi yönetiyor"}`);
  }
})().catch((e) => { console.error(e?.name ?? "Hata", e?.message ?? e); process.exitCode = 1; });
