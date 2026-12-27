import Image from "next/image";

/**
 * The microscope behind the menu, asked for directly on 2026-12-27
 * (docs/DESIGN.md §14). Worn by the rail and the drawer it becomes on a phone.
 *
 * Mirrored from the file, so it faces the page. It stands on the foot's rule
 * a little off the left wall. `className` is the height of that foot, which differs
 * between the two. Faint, because entries can lie over it: at 6% white the
 * quietest label still clears 4.5:1. The surface holding it is `relative`, and
 * so are the menu and the foot, which is what draws them on top. A short window
 * has no room to spare and goes without.
 */
export function RailArt({ className }: { className: string }) {
  return (
    <Image
      src="/Microscope.png"
      alt=""
      width={630}
      height={682}
      className={
        "pointer-events-none absolute -left-[12px] h-auto w-[232px] max-w-none -scale-x-100 opacity-6 " +
        "select-none [@media(max-height:719px)]:hidden " +
        className
      }
    />
  );
}
