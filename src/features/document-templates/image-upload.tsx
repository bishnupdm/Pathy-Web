"use client";

import { useRef, useState } from "react";
import { ImageUp, Trash2 } from "lucide-react";

import { ApiError, apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { AuthenticatedImage } from "@/features/report-identity/authenticated-image";
import { IMAGE_ACCEPT, MAX_IMAGE_BYTES } from "./types";

/**
 * Upload, preview, replace and remove one piece of artwork
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.9).
 *
 * ## It shows the image, not the file name
 *
 * A file id or a name tells an administrator nothing about whether the
 * right artwork is loaded. The only useful confirmation is seeing it — the
 * same reason `/settings/report-identity` shows the letterhead rather than
 * naming it.
 *
 * ## The size is checked here and again on the server
 *
 * Here so a 9MB scan is refused in the browser rather than after it has
 * been uploaded over a slow line; there because this check is a courtesy
 * and the server's is the rule. The server additionally reads the bytes —
 * a browser's `Content-Type` is a claim, not a fact.
 */
export function ImageUpload({
  label,
  hint,
  path,
  present,
  disabled = false,
  prepare,
  onChanged,
}: {
  label: string;
  hint: string;
  /** The endpoint this band's image is posted to, fetched from and deleted at. */
  path: string;
  present: boolean;
  disabled?: boolean;
  /** Run before the image is sent or removed. Throwing stops it. */
  prepare?: () => Promise<void>;
  /**
   * Called with the row the server answered with.
   *
   * The caller merges the new file id rather than reloading: a reload
   * would replace every unsaved edit on the screen, which is exactly what
   * uploading a logo used to do.
   */
  onChanged: (updated: unknown) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    if (file.size > MAX_IMAGE_BYTES) {
      setError(
        `That image is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${String(
          MAX_IMAGE_BYTES / 1024 / 1024,
        )} MB — resize it and try again.`,
      );
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const body = new FormData();
      body.append("file", file);
      await prepare?.();
      const { data } = await apiRequest<unknown>(path, { method: "POST", body });
      onChanged(data);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : "That image could not be uploaded.");
    } finally {
      setBusy(false);
      // Cleared so choosing the same file twice still fires a change.
      if (input.current !== null) input.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);

    try {
      await prepare?.();
      const { data } = await apiRequest<unknown>(path, { method: "DELETE" });
      onChanged(data);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : "That image could not be removed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex flex-col gap-sm">
      <div className="flex items-baseline justify-between gap-md">
        <span className="text-label text-ink">{label}</span>
        <span className="text-caption text-ink-muted">PNG, JPEG or WebP · max 2 MB</span>
      </div>

      {present ? (
        <div className="overflow-hidden rounded-md border border-border bg-surface-subtle p-sm">
          <AuthenticatedImage
            path={path}
            alt={`${label} artwork`}
            className="mx-auto max-h-28 w-auto"
          />
        </div>
      ) : (
        <p className="rounded-md border border-dashed border-border-strong bg-surface-subtle px-md py-lg text-center text-caption text-ink-muted">
          {hint}
        </p>
      )}

      <div className="flex flex-wrap gap-sm">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={busy}
          loadingLabel="Uploading…"
          icon={<ImageUp aria-hidden="true" className="size-4" />}
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          {present ? "Replace" : "Upload"}
        </Button>

        {present ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={<Trash2 aria-hidden="true" className="size-4" />}
            disabled={disabled || busy}
            onClick={() => void remove()}
          >
            Remove
          </Button>
        ) : null}
      </div>

      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file !== undefined) void upload(file);
        }}
      />

      {error === null ? null : (
        <p role="alert" className="text-caption text-error">
          {error}
        </p>
      )}
    </div>
  );
}
