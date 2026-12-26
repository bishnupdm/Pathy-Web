/**
 * What the document's head and `theme-color.ts` share. Not a client module: the
 * root layout runs on the server and needs the script's text.
 */
export const THEME_COLORS = ["green", "blue", "navy", "purple", "plum", "graphite"] as const;
export type ThemeColor = (typeof THEME_COLORS)[number];

/** What `globals.css` declares with no `data-theme` at all. */
export const DEFAULT_THEME: ThemeColor = "green";
export const STORAGE_KEY = "labman.theme";

/**
 * Run in the document's head, before the first paint, so a page never shows
 * green and then changes. It cannot import anything, so it is built here,
 * beside the key and the list it depends on.
 */
export const THEME_SCRIPT =
  `try{var t=localStorage.getItem(${JSON.stringify(STORAGE_KEY)});` +
  `if(${JSON.stringify(THEME_COLORS.filter((theme) => theme !== DEFAULT_THEME))}.includes(t))` +
  `document.documentElement.dataset.theme=t}catch(e){}`;
