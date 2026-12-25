-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "anonymizedAt" TIMESTAMPTZ;


-- Arşiv kilidi: arşivlenmiş etkinliğin sayfasını oluşturan kayıtlar uygulama hatasıyla bile değişemez.
-- Etkinliğin kendisi silinirse (cascade) üst kayıt artık bulunmadığı için kilit devreye girmez.
CREATE FUNCTION guard_archived_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent text := TG_ARGV[0];  -- boşsa satırda doğrudan "eventId" vardır
  fk text := TG_ARGV[1];
  r jsonb;
  ev text;
BEGIN
  FOREACH r IN ARRAY CASE TG_OP WHEN 'INSERT' THEN ARRAY[to_jsonb(NEW)] WHEN 'DELETE' THEN ARRAY[to_jsonb(OLD)] ELSE ARRAY[to_jsonb(OLD), to_jsonb(NEW)] END LOOP
    IF parent IS NULL THEN ev := r->>'eventId';
    ELSE EXECUTE format('SELECT "eventId" FROM %I WHERE id = $1', parent) INTO ev USING r->>fk;
    END IF;
    IF EXISTS (SELECT 1 FROM "Event" WHERE id = ev AND status = 'ARCHIVED') THEN
      RAISE EXCEPTION 'ARCHIVED_EVENT: % kaydı kilitli', TG_TABLE_NAME;
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION guard_archived_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- İletişim bilgisi kişisel veri olabilir; arşivden sonra da kaldırılabilmelidir.
  IF OLD.status = 'ARCHIVED' AND NEW.status = 'ARCHIVED'
     AND (to_jsonb(NEW) - '{updatedAt,contactEmail,contactPhone}'::text[]) IS DISTINCT FROM (to_jsonb(OLD) - '{updatedAt,contactEmail,contactPhone}'::text[]) THEN
    RAISE EXCEPTION 'ARCHIVED_EVENT: etkinlik kilitli';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER archive_guard BEFORE UPDATE ON "Event" FOR EACH ROW EXECUTE FUNCTION guard_archived_event();
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['EventTheme','Faq','Sponsor','Training','Team','TeamMember','JamTheme','Game','AwardCategory'] LOOP
    EXECUTE format('CREATE TRIGGER archive_guard BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION guard_archived_child()', t);
  END LOOP;
END $$;
CREATE TRIGGER archive_guard BEFORE INSERT OR UPDATE OR DELETE ON "TrainingStaff" FOR EACH ROW EXECUTE FUNCTION guard_archived_child('Training', 'trainingId');
CREATE TRIGGER archive_guard BEFORE INSERT OR UPDATE OR DELETE ON "Award" FOR EACH ROW EXECUTE FUNCTION guard_archived_child('AwardCategory', 'categoryId');
CREATE TRIGGER archive_guard BEFORE INSERT OR UPDATE OR DELETE ON "GameCredit" FOR EACH ROW EXECUTE FUNCTION guard_archived_child('Game', 'gameId');
