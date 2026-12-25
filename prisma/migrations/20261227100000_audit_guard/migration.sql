-- Gizli kalması gereken eski içerikler: kimin hangi oyuna oy verdiği, başvuru değerlendirme puanları, Teams webhook adresi
UPDATE "AuditLog" SET "entityType" = 'Event', "entityId" = "eventId" WHERE "action" = 'vote.cast';
UPDATE "AuditLog" SET "before" = NULL, "after" = NULL WHERE "action" IN ('review.submit', 'review.draft');
UPDATE "AuditLog" SET "before" = jsonb_set("before", '{integrations,teamsWebhookUrl}', '"[gizli]"') WHERE "before" #>> '{integrations,teamsWebhookUrl}' IS NOT NULL;
UPDATE "AuditLog" SET "after" = jsonb_set("after", '{integrations,teamsWebhookUrl}', '"[gizli]"') WHERE "after" #>> '{integrations,teamsWebhookUrl}' IS NOT NULL;

-- Tüm etkinliklerin listesi ve bir kaydın geçmişi
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- Denetim kaydı silinemez ve değiştirilemez. Tek istisna kişisel verinin boşaltılmasıdır:
-- kişi, eski/yeni değer, gerekçe ve IP yalnızca NULL yapılabilir (saklama süresi, silme talebi).
CREATE FUNCTION "audit_log_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Denetim kaydı silinemez';
  END IF;
  IF (NEW."id", NEW."action", NEW."entityType", NEW."createdAt") IS DISTINCT FROM (OLD."id", OLD."action", OLD."entityType", OLD."createdAt")
    OR NEW."eventId" IS DISTINCT FROM OLD."eventId"
    OR NEW."entityId" IS DISTINCT FROM OLD."entityId"
    OR (NEW."actorId" IS NOT NULL AND NEW."actorId" IS DISTINCT FROM OLD."actorId")
    OR (NEW."before" IS NOT NULL AND NEW."before" IS DISTINCT FROM OLD."before")
    OR (NEW."after" IS NOT NULL AND NEW."after" IS DISTINCT FROM OLD."after")
    OR (NEW."reason" IS NOT NULL AND NEW."reason" IS DISTINCT FROM OLD."reason")
    OR (NEW."ip" IS NOT NULL AND NEW."ip" IS DISTINCT FROM OLD."ip")
  THEN
    RAISE EXCEPTION 'Denetim kaydı değiştirilemez';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "audit_log_guard" BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION "audit_log_guard"();
