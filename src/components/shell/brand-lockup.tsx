import Image from "next/image";

import { appConfig } from "@/config/app";

/**
 * The brand lockup worn by the rail and by the drawer.
 *
 * Both supplied files are dark ink on transparency — artwork drawn for a
 * light page. The rail is `sidebar` descending to `sidebar-deep`
 * (docs/DESIGN.md §14), so neither can be laid straight onto it.
 *
 * The two halves are therefore treated differently, and the reason is in
 * the artwork rather than in taste:
 *
 * - **The mark keeps its colour, on a `surface` tile.** It is built from
 *   two opaque tones, teal over navy, so flattening it to a single ink
 *   would merge them and swallow the cross inside the P. A tile is the
 *   honest way to show a full-colour mark on a dark field.
 * - **The wordmark is one tone, so it reverses.** `brightness-0 invert`
 *   takes every opaque pixel to white and leaves the alpha alone, which is
 *   the reverse lockup a brand sheet would ship. It needs no tile, which is
 *   what keeps the head of the rail dark.
 *
 * The wordmark is cropped to its own band. Measured from the file: the
 * wordmark inks rows 20–88 of 139 and the strapline rows 105–117. At the
 * width a 232px rail can spare, that strapline lands at roughly three
 * pixels tall — noise rather than type, and below any size at which a
 * strapline is set. The crop is `object-cover` plus `object-position`: the
 * window is 116 × 18, the image covers it at 116 × 32.9, and 25% of the
 * 14.9px of overflow puts row 16 on the top edge.
 */
export function BrandLockup({ wordmark }: { wordmark: boolean }) {
  return (
    <div className="flex items-center gap-sm">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-surface">
        <Image
          src="/IconLogo.png"
          // Decorative when the wordmark is beside it: the wordmark's own
          // alt already announces the name, and twice is worse than once.
          alt={wordmark ? "" : appConfig.shortName}
          width={126}
          height={138}
          className="h-7 w-auto"
          priority
        />
      </span>

      {wordmark ? (
        <Image
          src="/NameLogo.png"
          alt={appConfig.shortName}
          width={490}
          height={139}
          className="h-[18px] w-[116px] shrink-0 object-cover object-[50%_25%] brightness-0 invert"
          priority
        />
      ) : null}
    </div>
  );
}
