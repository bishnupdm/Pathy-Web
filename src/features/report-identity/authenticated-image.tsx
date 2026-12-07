"use client";

import { useEffect, useState } from "react";

import { apiBlob } from "@/lib/api-client";

/**
 * An image behind an authenticated endpoint.
 *
 * A plain `<img src>` cannot fetch one: the access token lives in a module
 * variable rather than a cookie, precisely so injected script cannot read it
 * (docs/API.md §9), and the browser will not attach it to an image request.
 *
 * So the bytes are fetched like any other call and handed to the `<img>` as
 * an object URL — revoked when the component unmounts or the path changes,
 * because an object URL holds its blob in memory until it is.
 */
export function AuthenticatedImage({
  path,
  alt,
  className,
}: {
  path: string;
  alt: string;
  className?: string;
}) {
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;

    apiBlob(path, { signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setSource(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });

    return () => {
      controller.abort();
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [path]);

  if (failed) {
    return <p className="text-small text-ink-muted">That image could not be loaded.</p>;
  }

  if (source === null) {
    return <p className="text-small text-ink-muted">Loading the image…</p>;
  }

  // `next/image` cannot help here and would get in the way: the bytes have
  // already been fetched into a `blob:` URL that only this document can
  // resolve, so there is nothing for an optimiser to fetch, resize or cache.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={source} alt={alt} className={className} />;
}
