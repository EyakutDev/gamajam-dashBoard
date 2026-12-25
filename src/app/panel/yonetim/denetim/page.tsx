import Link from "next/link";
import { notFound } from "next/navigation";
import { AuditView } from "@/components/audit-view";
import { getCurrentUser } from "@/modules/auth/session";

export const metadata = { title: "Denetim kaydı" };

export default async function SystemAuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if ((await getCurrentUser())?.systemRole !== "ADMIN") notFound();
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10">
      <Link href="/panel/yonetim" className="mb-4 inline-flex min-h-8 items-center text-sm underline">← Sistem yönetimi</Link>
      <AuditView eventId={null} base="/panel/yonetim/denetim" search={await searchParams} />
    </div>
  );
}
