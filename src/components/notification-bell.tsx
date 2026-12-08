import Link from "next/link";
import { db } from "@/lib/db";

export async function NotificationBell({ userId }: { userId: string }) {
  const unread = await db.notification.count({ where: { userId, readAt: null } });
  return (
    <Link
      href="/panel/bildirimler"
      aria-label={unread ? `Bildirimler, ${unread} okunmamış` : "Bildirimler"}
      className="relative inline-flex size-11 items-center justify-center rounded-[10px] border-2 border-ink bg-card"
    >
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" /></svg>
      {unread > 0 && (
        <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full border-2 border-ink bg-accent px-1 text-center font-mono text-[11px] font-bold text-accent-ink">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
