"use client";

import { useState } from "react";
import { Download } from "lucide-react";

import { saveCsv, toCsv } from "@/lib/csv";
import type { CsvColumn } from "@/lib/csv";
import { useToast } from "@/lib/use-toast";
import { Button } from "./button";

/** Downloads every row the page's filters match, for a spreadsheet. */
export function CsvButton<T>({
  name,
  columns,
  rows,
  disabled = false,
}: {
  /** The file's name, without its ending. */
  name: string;
  columns: readonly CsvColumn<T>[];
  rows: () => Promise<readonly T[]>;
  /** With nothing on screen there is nothing to download. */
  disabled?: boolean;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download(): Promise<void> {
    setBusy(true);
    try {
      const all = await rows();
      saveCsv(`${name}.csv`, toCsv(columns, all));
      toast.success(
        "File downloaded",
        `${String(all.length)} ${all.length === 1 ? "row" : "rows"}`,
      );
    } catch (caught) {
      toast.error(
        "Could not download the file",
        caught instanceof Error ? caught.message : "Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      icon={<Download aria-hidden="true" className="size-4" />}
      loading={busy}
      loadingLabel="Downloading…"
      disabled={busy || disabled}
      onClick={() => void download()}
    >
      Download CSV
    </Button>
  );
}
