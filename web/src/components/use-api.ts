"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, ApiRequestError, errMsg } from "@/lib/client";

/** GET `path` (null = skip). Keeps previous data while refetching; `reload()` refetches. */
export function useApi<T>(path: string | null) {
  const router = useRouter();
  const [nonce, setNonce] = useState(0);
  const [res, setRes] = useState<{ key: string; data?: T; error?: string }>();
  const key = path === null ? null : `${path}#${nonce}`;

  useEffect(() => {
    if (key === null || path === null) return;
    let stale = false;
    api<T>(path).then(
      (data) => { if (!stale) setRes({ key, data }); },
      (e) => {
        if (stale) return;
        if (e instanceof ApiRequestError && e.status === 401) router.replace(`/login?next=${encodeURIComponent(location.pathname)}`);
        setRes({ key, error: errMsg(e) });
      },
    );
    return () => { stale = true; };
  }, [key, path, router]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const settled = key !== null && res?.key === key;
  return { data: res?.data, error: settled ? res?.error : undefined, loading: key !== null && !settled, reload };
}
