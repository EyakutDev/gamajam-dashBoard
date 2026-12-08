import Link from "next/link";
import { buttonClass } from "./button";

export function Pagination({ page, pageSize, total, href }: { page: number; pageSize: number; total: number; href: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav aria-label="Sayfalama" className="mt-4 flex items-center justify-between gap-3 text-sm">
      <span className="text-ink-soft">
        Toplam {total} kayıt · Sayfa {page}/{pages}
      </span>
      <div className="flex gap-2">
        {page > 1 ? <Link className={buttonClass("outline", "sm")} href={href(page - 1)}>← Önceki</Link> : null}
        {page < pages ? <Link className={buttonClass("outline", "sm")} href={href(page + 1)}>Sonraki →</Link> : null}
      </div>
    </nav>
  );
}
