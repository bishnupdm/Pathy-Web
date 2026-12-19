import Image from "next/image";

import { appConfig } from "@/config/app";

/**
 * The brand lockup worn by the rail and by the drawer.
 *
 * Both supplied files are dark ink on transparency — artwork drawn for a
 * light page. The rail is `sidebar` descending to `sidebar-deep`
 * (docs/DESIGN.md §14), so neither can be laid straight onto it.
 *
 * **Both halves reverse.** `brightness-0 invert` takes every opaque pixel
 * to white and leaves the alpha untouched, which is the reverse lockup a
 * brand sheet would ship. Neither half needs a tile, which is what keeps
 * the head of the rail dark.
 *
 * The mark used to be the exception: it was shown in full colour on a
 * `surface` tile, on the reasoning that it is built from two opaque tones,
 * teal over navy, and that flattening it to one ink would merge them and
 * swallow the cross inside the P. The first half of that is true and the
 * conclusion did not follow — **the cross is not ink, it is a hole.**
 * Measured from `IconLogo.png`: of 7,115 opaque pixels, 0 are near-white,
 * and the cross and the gap between the swoosh and the bowl are alpha-0.
 * Reversing therefore keeps every boundary that carries the mark's shape,
 * because each is drawn as transparency rather than as a change of tone.
 * The cross reads as rail-green through a white P, which is more contrast
 * than it had sitting on a white tile, not less.
 *
 * What is genuinely lost is the teal-to-navy modelling and the mint of the
 * swoosh. That is the ordinary cost of a one-colour reverse lockup, and it
 * is the trade the wordmark beside it has always made.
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
      {/* The box stays 36px with the tile gone: `sidebar.tsx` puts the nav
          icon column on the same left edge as this mark, so changing its
          footprint would pull the whole rail out of alignment. */}
      <span className="flex size-9 shrink-0 items-center justify-center">
        <Image
          src="/IconLogo.png"
          // Decorative when the wordmark is beside it: the wordmark's own
          // alt already announces the name, and twice is worse than once.
          alt={wordmark ? "" : appConfig.shortName}
          width={126}
          height={138}
          className="h-8 w-auto brightness-0 invert"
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
