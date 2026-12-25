"use client";

import { useState, useTransition } from "react";
import { likeAction } from "@/modules/media/actions";

export function LikeButton({ id, liked, count }: { id: string; liked: boolean; count: number }) {
  const [s, setS] = useState({ liked, count });
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button" aria-pressed={s.liked} disabled={pending}
        onClick={() => {
          const before = s;
          const on = !s.liked;
          setS({ liked: on, count: s.count + (on ? 1 : -1) });
          start(async () => {
            const r = await likeAction(id, on);
            if (r.ok) { setError(undefined); setS({ liked: on, count: r.data! }); } else { setS(before); setError(r.error); }
          });
        }}
        className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border-2 border-ink bg-card px-4 font-semibold aria-pressed:bg-accent aria-pressed:text-accent-ink"
      >
        <svg aria-hidden="true" viewBox="0 0 11 10" shapeRendering="crispEdges" className="h-4 w-[18px]" fill="currentColor"><path d="M1 1h1V0h2v1h1v1h1V1h1V0h2v1h1v1h1v3h-1v1H9v1H8v1H7v1H6v1H5V9H4V8H3V7H2V6H1V5H0V2h1z" /></svg>
        Beğen <span className="font-mono">{s.count}</span>
      </button>
      {error && <span role="alert" className="text-sm text-danger">{error}</span>}
    </span>
  );
}
