import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { RETENTION as R, durationText as d } from "@/modules/privacy/policy";

export const metadata: Metadata = { title: "Gizlilik ve KVKK aydınlatma metni", description: "Hangi kişisel verileri neden işliyoruz, kim görüyor, ne kadar saklıyoruz ve nasıl sildirirsin." };

const SECTIONS: [string, string][] = [["veriler", "Hangi verileri alıyoruz"], ["gorenler", "Kim görüyor"], ["herkese-acik", "Herkese açık olanlar"], ["sure", "Ne kadar saklıyoruz"], ["cerez", "Çerezler"], ["haklar", "Hakların ve silme talebi"]];

function H({ id, children }: { id: string; children: ReactNode }) {
  return <h2 id={id} className="scroll-mt-6 pt-10 text-3xl">{children}</h2>;
}
function Rows({ head, rows }: { head: [string, string]; rows: [string, ReactNode][] }) {
  return (
    <table className="mt-4 w-full border-y-2 border-ink text-left">
      <thead className="sr-only sm:not-sr-only"><tr className="border-b-2 border-ink">{head.map((h) => <th key={h} scope="col" className="py-2 pr-4 text-sm">{h}</th>)}</tr></thead>
      <tbody className="divide-y-2 divide-line">{rows.map(([a, b]) => <tr key={a} className="block py-3 sm:table-row sm:py-0"><th scope="row" className="block pr-6 align-top font-semibold sm:table-cell sm:w-2/5 sm:py-3">{a}</th><td className="block align-top text-ink-soft sm:table-cell sm:py-3">{b}</td></tr>)}</tbody>
    </table>
  );
}

export default async function PrivacyPage() {
  const contacts = await db.event.findMany({ where: { status: { not: "DRAFT" }, contactEmail: { not: null } }, orderBy: [{ year: "desc" }, { createdAt: "desc" }], take: 1, select: { name: true, contactEmail: true } });
  const c = contacts[0];
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="Bölümler" className="h-fit lg:sticky lg:top-6">
        <ul className="flex flex-col gap-2 border-l-4 border-highlight pl-4 text-sm">{SECTIONS.map(([id, t]) => <li key={id}><a href={`#${id}`} className="hover:underline">{t}</a></li>)}</ul>
      </nav>
      <article className="max-w-[72ch] leading-relaxed">
        <h1 className="text-4xl sm:text-5xl">Gizlilik ve KVKK aydınlatma metni</h1>
        <p className="mt-4 text-lg text-ink-soft">Bu site, Balıkesir Üniversitesi bünyesindeki oyun geliştirme kampı ve Game Jam etkinliklerini yürütür. Verilerini yalnızca başvurunu değerlendirmek ve katıldığın etkinliği yönetmek için kullanırız; satmayız, reklam için kullanmayız.</p>

        <H id="veriler">Hangi verileri alıyoruz</H>
        <Rows head={["Veri", "Neden"]} rows={[
          ["Ad, e-posta, telefon, öğrenci numarası", "Başvurunun sana ait olduğunu doğrulamak, aynı kişinin iki kez başvurmasını önlemek ve sonucu iletmek."],
          ["Fakülte, bölüm, sınıf, not ortalaması, transkript", "Öğrencilik durumunu doğrulamak ve ilan edilen kriterlere göre puanlamak."],
          ["GitHub bağlantısı, portfolyo, deneyim, katılma nedeni", "Teknik değerlendirmede ve seçimde kullanılır; zorunlu olanlar formda işaretlidir. GitHub bağlantını yazarsan herkese açık profilin ve depoların GitHub’dan okunur."],
          ["Yoklama, takım, oyun, puan, sertifika", "Katılım koşullarını, sonuçları ve belgeleri hazırlamak."],
          ["Galeriye yüklenen fotoğraf, video, yorum ve etiketler", "Etkinliğin ortak albümünü oluşturmak. Fotoğraflardaki konum ve cihaz bilgisi yüklenince silinir; videoların içindeki bilgi silinmez."],
          ["Eğitmenlerin ders saati ve ücreti", "Hakedişi hesaplamak."],
          ["IP adresi, tarayıcı bilgisi, işlem kayıtları", "Hesapları korumak, oy tekrarını ve kötüye kullanımı önlemek."],
        ]} />
        <p className="mt-4">Bu verileri formlara yazdığında ve siteyi kullandığında elektronik ortamda alırız. Hukuki dayanak, 6698 sayılı Kanun’un 5. maddesidir: etkinliğe katılım ilişkisinin kurulması ve yürütülmesi, güvenlik için meşru menfaat ve başvuru formunda verdiğin onay.</p>

        <H id="gorenler">Kim görüyor</H>
        <ul className="mt-4 list-disc space-y-2 pl-5">
          <li>Başvurunu ve transkriptini yalnızca o etkinliğin organizatörleri ile sistem yöneticisi açabilir. Her transkript görüntülemesi kayda geçer.</li>
          <li>Eğitmenler kendi derslerinin katılımcı listesini ve yoklamasını görür. Jüri, oyunları değerlendirir; başvuru bilgilerine erişemez.</li>
          <li>Galerideki paylaşımları varsayılan olarak yalnızca o etkinlikte görevi olanlar görür; etkinlik salonundaki büyük ekranda da gösterilebilir. Etiketlendiğinde bildirim alırsın ve etiketini kaldırabilirsin.</li>
          <li>Site; barındırma, veritabanı, dosya depolama ve e-posta gönderimi için hizmet sağlayıcılar kullanır. Bunların sunucuları yurt dışında olabilir.</li>
          <li>Yasal bir zorunluluk olmadıkça başka kimseyle paylaşılmaz.</li>
        </ul>

        <H id="herkese-acik">Herkese açık olanlar</H>
        <p className="mt-4">Etkinlik tamamlanınca <Link href="/arsiv" className="underline">arşivde</Link> kalıcı bir sayfası olur. Orada takım üyelerinin, organizatörlerin, eğitmenlerin ve jürinin adı ile yayımlanan oyunlar ve ödüller görünür. Oyun sayfasında, oyunu yapanların GitHub adı da görünebilir. Sertifika numarasını bilen biri belgenin geçerliliğini sorgulayabilir.</p>
        <p className="mt-3">Yükleyenin “herkese açık” seçtiği fotoğraf ve videolar etkinlik ve arşiv sayfasında, kişi adı ve yorumlar olmadan görünür. Seni gösteren bir paylaşımı kaldırtmak için galerideki “Bildir” düğmesini kullanabilir ya da aşağıdaki adrese yazabilirsin.</p>
        <p className="mt-3">E-posta, telefon, öğrenci numarası, not ortalaması, transkript, başvuru puanı ve ücretler hiçbir zaman yayımlanmaz. İstatistiklerde üç kişiden küçük gruplar “Diğer” altında toplanır.</p>

        <H id="sure">Ne kadar saklıyoruz</H>
        <Rows head={["Veri", "Süre"]} rows={[
          ["E-postası doğrulanmamış başvuru", `${d(R.unverifiedApplicationDays)} sonra silinir.`],
          ["Başvuruya ya da galeriye bağlanmamış yüklemeler", `${d(R.orphanUploadDays)} sonra silinir.`],
          ["Transkript", `Etkinlik bittikten ${d(R.transcriptDaysAfterEvent)} sonra silinir.`],
          ["Başvurudaki kişisel bilgiler", `Etkinlik bittikten ${d(R.applicationDaysAfterEvent)} sonra silinir. Bu süre, önceki yıl yer alamayanlara öncelik verebilmek içindir. Geriye adsız istatistik kalır.`],
          ["Gönderilen e-postaların kopyası", `${d(R.emailDays)} sonra silinir.`],
          ["Oylamadaki IP özeti", `${d(R.voteIpDays)} sonra silinir.`],
          ["İşlem kayıtlarındaki IP adresi", `${d(R.auditIpDays)} sonra silinir.`],
          ["GitHub’dan okunan profil bilgisi", `${d(R.githubCacheDays)} yenilenmezse silinir.`],
          ["Hesap, takım, oyun, galeri paylaşımı ve sertifika", "Etkinliğin arşivi ve belge doğrulama için, silinmesini isteyene kadar saklanır."],
        ]} />
        <p className="mt-4">Silme işlemleri süre dolduğunda kendiliğinden çalışır.</p>

        <H id="cerez">Çerezler</H>
        <p className="mt-4">Reklam ya da izleme çerezi yok. Kullandıklarımız:</p>
        <Rows head={["Çerez", "Ne işe yarar"]} rows={[
          ["Oturum", "Giriş yaptığında seni tanır. En fazla 7 gün kullanılmazsa süresi dolar."],
          ["Yükleme", "Hesabın yokken yüklediğin transkripti yalnızca senin tarayıcına bağlar; 30 gün."],
          ["Görünüm tercihleri", "Hikâyeli ya da klasik form, konsol çerçevesi ve koyu tema seçimini hatırlar."],
        ]} />
        <p className="mt-4">Tanıtım videoları YouTube’un çerez azaltılmış adresinden gelir; videoyu açtığında YouTube’a bağlanırsın.</p>

        <H id="haklar">Hakların ve silme talebi</H>
        <p className="mt-4">Kanun’un 11. maddesi uyarınca verilerinin işlenip işlenmediğini öğrenebilir, bir kopyasını, düzeltilmesini ya da silinmesini isteyebilir, işlemeye itiraz edebilirsin.</p>
        <ul className="mt-4 list-disc space-y-2 pl-5">
          <li>Başvurunu görmek, düzeltmek ya da geri çekmek için etkinliğin başvuru sayfasındaki “Başvurumu yönet” bölümünden e-postana bağlantı iste.</li>
          <li>Hesap bilgilerini <Link href="/hesap" className="underline">Hesabım</Link> sayfasından değiştirebilirsin.</li>
          <li>Diğer talepler ve silme için {c?.contactEmail ? <><a className="underline" href={`mailto:${c.contactEmail}`}>{c.contactEmail}</a> adresine</> : "etkinlik sayfasındaki iletişim adresine"} kayıtlı e-postandan yaz. Talepler en geç 30 gün içinde sonuçlanır.</li>
        </ul>
        <p className="mt-4">Silme talebinde adın, iletişim bilgilerin, başvuru içeriğin ve transkriptin kaldırılır; arşivde adın yerine “Silinmiş Kullanıcı” yazar ve sertifikaların iptal edilir. Bu işlem geri alınamaz. Yanıttan memnun kalmazsan Kişisel Verileri Koruma Kurulu’na başvurabilirsin.</p>
      </article>
    </div>
  );
}
