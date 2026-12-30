// DELVE's own dish photographs (public/menu). A photograph is used only for a dish whose name says it is that dish:
// "Samaki Choma" must not get the picture of samaki wa kupaka. Anything else stays a clean text card.
const NAMES: Record<string, string[]> = {
  "chips-kuku": ["chips kuku", "chipsi kuku", "kuku choma", "kuku choma na chips"],
  "pilau-nyama": ["pilau", "pilau nyama", "pilau ya nyama", "beef pilau"],
  "ugali-nyama-choma": ["ugali nyama", "ugali nyama choma", "ugali na nyama choma", "nyama choma", "nyama choma na ugali"],
  "samaki-wa-kupaka": ["samaki wa kupaka", "samaki wa kupaka nazi"],
  cappuccino: ["cappuccino"],
};
const BY_NAME = new Map(Object.entries(NAMES).flatMap(([file, names]) => names.map((n) => [n, `/menu/${file}.webp`])));
export const dishPhoto = (name: string): string | undefined => BY_NAME.get(name.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim());
