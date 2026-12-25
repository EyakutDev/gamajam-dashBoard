import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { getCurrentUser } from "@/modules/auth/session";
import { searchUsers } from "@/modules/admin/service";
import { addDepartmentAction, addFacultyAction, eraseUserAction, toggleDepartmentAction, toggleFacultyAction, userActiveAction, userAdminAction } from "@/modules/admin/actions";
import { createEventAction } from "@/modules/events/actions";
import { EventBasicsFields } from "@/components/event-basics-form";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { Pagination } from "@/components/ui/pagination";
import { Button, ButtonLink } from "@/components/ui/button";

export const metadata = { title: "Sistem yönetimi" };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ q?: string; sayfa?: string }> }) {
  const me = await getCurrentUser();
  if (me?.systemRole !== "ADMIN") notFound();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.sayfa) || 1);
  const [events, faculties, users] = await Promise.all([
    db.event.findMany({ orderBy: { year: "desc" }, select: { id: true, name: true, year: true } }),
    db.faculty.findMany({ orderBy: { name: "asc" }, include: { departments: { orderBy: { name: "asc" } } } }),
    searchUsers(sp.q ?? "", page),
  ]);
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10">
      <PageHeader eyebrow="Sistem yöneticisi" title="Sistem yönetimi" description="Yeni etkinlik açın, kullanıcı hesaplarını ve fakülte/bölüm listelerini yönetin." actions={<ButtonLink href="/panel/yonetim/denetim" variant="outline">Denetim kaydı</ButtonLink>} />

      <Card className="mb-8">
        <CardTitle>Yeni etkinlik</CardTitle>
        <p className="mt-1 text-sm text-ink-soft">Önceki bir etkinlikten kopyalarsanız tema, form alanları, kriterler, ödüller, sertifika ve mesaj şablonları ile ücret tarifeleri yeni etkinliğe kopyalanır; eski kayıtlar değişmez.</p>
        <ActionForm action={createEventAction} className="mt-5 flex flex-col gap-4">
          <Field name="copyFrom" label="Ayarları kopyala">
            <Select name="copyFrom" defaultValue="">
              <option value="">Sıfırdan başla</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>{e.year} · {e.name}</option>
              ))}
            </Select>
          </Field>
          <EventBasicsFields />
          <SubmitButton variant="accent">Etkinliği oluştur</SubmitButton>
        </ActionForm>
      </Card>

      <section className="mb-8">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-2xl font-extrabold">Kullanıcılar</h2>
          <form className="flex gap-2" role="search">
            <label htmlFor="q" className="sr-only">Kullanıcı ara</label>
            <input id="q" name="q" defaultValue={sp.q} placeholder="Ad veya e-posta" className="min-h-11 rounded-[10px] border-2 border-ink bg-card px-3" />
            <Button type="submit" variant="outline">Ara</Button>
          </form>
        </div>
        <Table caption="Kullanıcılar">
          <thead><tr><Th>Kullanıcı</Th><Th>Durum</Th><Th>Son giriş</Th><Th>İşlemler</Th></tr></thead>
          <tbody>
            {users.items.map((u) => (
              <tr key={u.id}>
                <Td><strong>{u.firstName} {u.lastName}</strong><br /><span className="text-xs text-muted">{u.email}</span></Td>
                <Td className="space-x-1">
                  <Badge tone={u.isActive ? "pine" : "danger"}>{u.isActive ? "Aktif" : "Pasif"}</Badge>
                  {u.systemRole === "ADMIN" && <Badge tone="info">Yönetici</Badge>}
                </Td>
                <Td className="whitespace-nowrap">{formatDate(u.lastLoginAt, true)}</Td>
                <Td>
                  <div className="flex flex-wrap gap-2">
                    <ActionForm action={userActiveAction} className="flex gap-2" confirm={u.isActive ? "Hesap pasifleştirilecek ve tüm oturumları kapatılacak. Emin misiniz?" : undefined}>
                      <input type="hidden" name="userId" value={u.id} />
                      <input type="hidden" name="active" value={u.isActive ? "0" : "1"} />
                      <label className="sr-only" htmlFor={`r-${u.id}`}>Gerekçe</label>
                      <input id={`r-${u.id}`} name="reason" placeholder="Gerekçe" required className="w-32 rounded-lg border-2 border-ink bg-card px-2 text-sm" />
                      <SubmitButton size="sm" variant={u.isActive ? "danger" : "pine"}>{u.isActive ? "Pasifleştir" : "Etkinleştir"}</SubmitButton>
                    </ActionForm>
                    <ActionForm action={userAdminAction}>
                      <input type="hidden" name="userId" value={u.id} />
                      <input type="hidden" name="admin" value={u.systemRole === "ADMIN" ? "0" : "1"} />
                      <SubmitButton size="sm" variant="outline">{u.systemRole === "ADMIN" ? "Yöneticiliği kaldır" : "Yönetici yap"}</SubmitButton>
                    </ActionForm>
                    {u.systemRole !== "ADMIN" && !u.email.endsWith("@anonim.invalid") && (
                      <ActionForm action={eraseUserAction} className="flex gap-2" confirm={`${u.firstName} ${u.lastName} kişisinin adı, iletişim bilgileri, başvuru içeriği ve transkriptleri kalıcı olarak silinecek, belgeleri iptal edilecek. Geri alınamaz.`}>
                        <input type="hidden" name="userId" value={u.id} />
                        <label className="sr-only" htmlFor={`d-${u.id}`}>Silme gerekçesi</label>
                        <input id={`d-${u.id}`} name="reason" placeholder="Talep notu" required className="w-32 rounded-lg border-2 border-ink bg-card px-2 text-sm" />
                        <SubmitButton size="sm" variant="danger">Verilerini sil</SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <Pagination page={page} pageSize={25} total={users.total} href={(p) => `/panel/yonetim?q=${encodeURIComponent(sp.q ?? "")}&sayfa=${p}`} />
      </section>

      <section>
        <h2 className="mb-3 text-2xl font-extrabold">Fakülte ve bölümler</h2>
        <p className="mb-4 text-sm text-ink-soft">Başvuru formundaki listeler buradan gelir. Pasif yapılan kayıtlar yeni başvurularda görünmez, eski başvurular etkilenmez.</p>
        <div className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardTitle as="h3">Fakülte / yüksekokul ekle</CardTitle>
            <ActionForm action={addFacultyAction} className="mt-3 flex gap-2" resetOnSuccess>
              <Field name="name" label="Ad" className="flex-1"><Input name="name" required /></Field>
              <SubmitButton className="self-end">Ekle</SubmitButton>
            </ActionForm>
          </Card>
          <Card>
            <CardTitle as="h3">Bölüm ekle</CardTitle>
            <ActionForm action={addDepartmentAction} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]" resetOnSuccess>
              <Field name="facultyId" label="Fakülte"><Select name="facultyId">{faculties.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></Field>
              <Field name="name" label="Bölüm adı"><Input name="name" required /></Field>
              <SubmitButton className="self-end">Ekle</SubmitButton>
            </ActionForm>
          </Card>
        </div>
        <ul className="mt-5 grid gap-4 md:grid-cols-2">
          {faculties.map((f) => (
            <li key={f.id} className="rounded-[12px] border-2 border-ink bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <strong className={f.isActive ? "" : "line-through opacity-60"}>{f.name}</strong>
                <form action={toggleFacultyAction.bind(null, f.id, !f.isActive)}><Button type="submit" size="sm" variant="ghost">{f.isActive ? "Pasifleştir" : "Etkinleştir"}</Button></form>
              </div>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {f.departments.map((d) => (
                  <li key={d.id}>
                    <form action={toggleDepartmentAction.bind(null, d.id, !d.isActive)}>
                      <button type="submit" title={d.isActive ? "Pasifleştir" : "Etkinleştir"} className={`rounded-full border px-2.5 py-1 text-xs ${d.isActive ? "border-ink" : "border-line-strong text-muted line-through"}`}>{d.name}</button>
                    </form>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm"><Link className="underline" href="/panel">← Etkinliklerime dön</Link></p>
      </section>
    </div>
  );
}
