// DELVE's own dish photographs (public/menu). A photograph is used only for a dish whose name says it is that dish:
// "Mishkaki ya Kuku" must not get the picture of beef mishkaki, and a brand is never shown with another drink. Anything else stays a clean text card.
const NAMES: Record<string, string[]> = {
  "chips-kuku": ["chips kuku", "chipsi kuku", "kuku choma", "kuku choma na chips"],
  "pilau-nyama": ["pilau", "pilau nyama", "pilau ya nyama", "beef pilau"],
  "ugali-nyama-choma": ["ugali nyama", "ugali nyama choma", "ugali na nyama choma", "nyama choma", "nyama choma na ugali"],
  "samaki-wa-kupaka": ["samaki wa kupaka", "samaki wa kupaka nazi"],
  cappuccino: ["cappuccino"],
  "samaki-choma": ["samaki choma", "samaki wa kuchoma"],
  mishkaki: ["mishkaki", "mishkaki ya nyama", "mishkaki ya ngombe"],
  "wali-maharage": ["wali maharage", "wali na maharage"],
  "chai-ya-maziwa": ["chai ya maziwa"],
  "juisi-ya-embe": ["juisi ya embe", "juisi ya maembe"],
  maji: ["maji", "maji ya kunywa"],
  soda: ["soda"],
};
const BY_NAME = new Map(Object.entries(NAMES).flatMap(([file, names]) => names.map((n) => [n, `/menu/${file}.webp`])));
/** The full photograph, 480 px: the Menu page. */
export const dishPhoto = (name: string): string | undefined => BY_NAME.get(name.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim());
/** The small one, 192 px and about 10 KB: tiles and lists. The till keeps these for when there is no internet (public/pos-sw.js). */
export const dishPhotoSmall = (name: string): string | undefined => dishPhoto(name)?.replace("/menu/", "/menu/small/");
/** A business's own photograph comes first, then DELVE's for a dish of that name. */
export const ownPhoto = (p: { id: string; picture?: string }, small = false) => p.picture && `/api/v1/products/${p.id}/picture?v=${p.picture}${small ? "&size=small" : ""}`;
