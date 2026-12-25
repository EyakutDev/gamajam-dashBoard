import { z } from "zod";

/**
 * Etkinlik yapılandırması – kaynak koda sabitlenmeyen tüm iş kuralları burada (PDF madde 20).
 * Veritabanında Event.settings (JSON) olarak saklanır; okurken bu şemayla doğrulanıp
 * varsayılanlarla tamamlanır. Yönetim panelindeki "Ayarlar" ekranı bu şemayı düzenler.
 */
export const creativeFieldSchema = z.object({
  kind: z.enum(["CONCEPT", "COLOR", "SENTENCE"]),
  count: z.number().int().min(0).max(5),
  label: z.string().min(1).max(60),
});

export const eventSettingsSchema = z.object({
  selection: z
    .object({
      priorityClassYears: z.array(z.number().int().min(1).max(6)).default([2, 3]),
      classYearBonus: z.number().min(0).max(50).default(5),
      previouslyRejectedBonus: z.number().min(0).max(50).default(5),
      reserveCount: z.number().int().min(0).max(100).default(8),
      confirmationDays: z.number().int().min(1).max(30).default(3),
      acceptanceMethod: z.enum(["ACTIVATION_LINK", "TEMP_PASSWORD"]).default("ACTIVATION_LINK"),
      allowedEmailDomains: z.array(z.string().min(3)).default(["ogr.balikesir.edu.tr"]),
      studentNoPattern: z.string().default("^[0-9]{9,12}$"),
      minGpa: z.number().min(0).max(4).default(0),
      /** true ise e-posta yerel kısmı öğrenci numarasıyla aynı olmalı (ör. 201812345@ogr...) */
      emailMustMatchStudentNo: z.boolean().default(false),
    })
    .prefault({}),
  attendance: z
    .object({
      threshold: z.number().min(0).max(100).default(75),
      warnBelow: z.number().min(0).max(100).default(85),
      lateAfterMinutes: z.number().int().min(0).max(120).default(15),
      lateWeight: z.number().min(0).max(1).default(0.5),
      excusedCountsAsPresent: z.boolean().default(true),
      qrValiditySeconds: z.number().int().min(15).max(600).default(60),
    })
    .prefault({}),
  teams: z
    .object({
      teamCount: z.number().int().min(1).max(100).default(8),
      programmersPerTeam: z.number().int().min(0).max(10).default(2),
      designersPerTeam: z.number().int().min(0).max(10).default(1),
    })
    .prefault({}),
  creative: z
    .object({
      fields: z.array(creativeFieldSchema).default([
        { kind: "CONCEPT", count: 2, label: "Kavram" },
        { kind: "COLOR", count: 2, label: "Renk" },
        { kind: "SENTENCE", count: 1, label: "Cümle" },
      ]),
      deadline: z.string().datetime().nullable().default(null),
    })
    .prefault({}),
  jam: z
    .object({
      maxBuildSizeMb: z.number().int().min(1).max(500).default(200),
    })
    .prefault({}),
  jury: z
    .object({
      tieBreak: z.enum(["FIRST_CRITERION", "PUBLIC_VOTES", "EARLIEST_FINAL"]).default("FIRST_CRITERION"),
    })
    .prefault({}),
  voting: z
    .object({
      enabled: z.boolean().default(true),
      startsAt: z.string().datetime().nullable().default(null),
      endsAt: z.string().datetime().nullable().default(null),
    })
    .prefault({}),
  certificates: z
    .object({
      /** Sonuçlar açıklanınca koşulu sağlayanlara belgeler kendiliğinden düzenlenir */
      autoIssue: z.boolean().default(true),
      participantRequiresAttendance: z.boolean().default(true),
      participantRequiresSubmission: z.boolean().default(true),
    })
    .prefault({}),
  reminders: z
    .object({
      /** Başvuru kapanmadan kaç saat önce, e-postasını doğrulamamış adaylara hatırlatılır */
      applicationHoursBefore: z.number().int().min(0).max(168).default(24),
      trainingHoursBefore: z.number().int().min(0).max(168).default(24),
      submissionHoursBefore: z.number().int().min(0).max(72).default(3),
      /** Organizatör görevinin son tarihinden önce, sorumlusuna */
      taskHoursBefore: z.number().int().min(0).max(168).default(24),
      /** Jam bittikten sonra eksik jüri değerlendirmesi için günlük hatırlatma */
      juryDaily: z.boolean().default(true),
      email: z.boolean().default(true),
    })
    .prefault({}),
  storage: z.object({ userQuotaMb: z.number().int().min(10).max(5000).default(300) }).prefault({}),
  integrations: z
    .object({
      /** Teams kanalı "Workflows" webhook adresi (yalnızca organizatörler görür) */
      teamsWebhookUrl: z
        .string()
        .url()
        .startsWith("https://")
        .refine((u) => /\.(logic\.azure|webhook\.office|powerplatform|powerautomate)\.com$/i.test(new URL(u).hostname), "Teams / Power Automate webhook adresi olmalı.")
        .nullable()
        .default(null),
    })
    .prefault({}),
});

export type EventSettings = z.infer<typeof eventSettingsSchema>;

export function readSettings(raw: unknown): EventSettings {
  const r = eventSettingsSchema.safeParse(raw ?? {});
  return r.success ? r.data : eventSettingsSchema.parse({});
}
