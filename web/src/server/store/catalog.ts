import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CATEGORIES, DEFAULT_WHATSAPP, type AdminProduct, type Banner, type BannerSection, type CategorySlug, type Picture, type Product, type StoreSettings } from "../../lib/store.ts";
import { bad, conflict, money, notFound, unprocessable } from "../http.ts";
import { all, get, run, tx } from "./db.ts";

interface ProductRow { id: string; model: string; brand: string; category: CategorySlug; description: string; price: number | null; stock: number | null; cost: number | null; supplierNote: string | null; ports: number | null; power: string | null; featured: number; active: number; updatedAt: number }
interface PictureRow { id: string; productId: string | null; bannerId: string | null; src: string | null; width: number; height: number }

const pic = (r: PictureRow): Picture => ({ id: r.id, url: r.src ?? `/api/v1/store/pictures/${r.id}`, width: r.width, height: r.height });
const PIC = "SELECT id,productId,bannerId,src,width,height FROM pictures";

function publicView(r: ProductRow, pictures: Picture[]): Product {
  return { id: r.id, model: r.model, brand: r.brand, category: r.category, description: r.description, price: r.price,
    availability: r.stock === null ? "ask" : r.stock > 0 ? "in" : "out", stockLeft: r.stock, ports: r.ports, power: r.power, featured: !!r.featured, pictures };
}
const adminView = (r: ProductRow, pictures: Picture[]): AdminProduct => ({ ...publicView(r, pictures), stock: r.stock, cost: r.cost, supplierNote: r.supplierNote, active: !!r.active, updatedAt: r.updatedAt });

function withPictures<T>(rows: ProductRow[], view: (r: ProductRow, p: Picture[]) => T): T[] {
  const by = new Map<string, Picture[]>();
  const pictures = rows.length > 20 ? all<PictureRow>(`${PIC} WHERE productId IS NOT NULL ORDER BY position,createdAt`)
    : rows.flatMap((r) => all<PictureRow>(`${PIC} WHERE productId=? ORDER BY position,createdAt`, r.id));
  for (const p of pictures) by.set(p.productId!, [...(by.get(p.productId!) ?? []), pic(p)]);
  return rows.map((r) => view(r, by.get(r.id) ?? []));
}

/** Products with a picture come first, then the catalogue order. */
const ORDER = "ORDER BY NOT EXISTS(SELECT 1 FROM pictures x WHERE x.productId=p.id), p.position";
export const byCategory = (category: string) => withPictures(all<ProductRow>(`SELECT * FROM products p WHERE active=1 AND category=? ${ORDER}`, category), publicView);
export const featured = () => withPictures(all<ProductRow>(`SELECT * FROM products p WHERE active=1 AND featured=1 ${ORDER} LIMIT 16`), publicView);
export const latest = (accessories: boolean) => withPictures(all<ProductRow>(
  `SELECT * FROM products p WHERE active=1 AND (category IN ('cabling','it-pos'))=? AND EXISTS(SELECT 1 FROM pictures x WHERE x.productId=p.id AND x.width>=240) ORDER BY createdAt DESC, stock IS NULL, (position*37)%101 LIMIT 10`, Number(accessories)), publicView);
export function product(id: string): Product | undefined {
  return withPictures(all<ProductRow>("SELECT * FROM products WHERE id=? AND active=1", id), publicView)[0];
}
export const productsByIds = (ids: string[]) => ids.map(product).filter((p): p is Product => !!p);
export function search(q: string): Product[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  const like = words.map((w) => `%${w.replace(/[\\%_]/g, "\\$&")}%`);
  return withPictures(all<ProductRow>(`SELECT * FROM products p WHERE active=1 AND ${like.map(() => "(brand||' '||model||' '||description||' '||category) LIKE ? ESCAPE '\\'").join(" AND ")}
    ORDER BY (model LIKE ? ESCAPE '\\') DESC, ${ORDER.slice(9)} LIMIT 60`, ...like, like[0]), publicView);
}
/** One picture per category for the "explore" cards. */
export const categoryCards = () => CATEGORIES.map((c) => {
  const pictured = byCategory(c.slug).filter((p) => p.pictures.length);
  return { ...c, picture: (pictured.find((p) => p.featured) ?? pictured[0])?.pictures[0] ?? null };
});

export function pictureFile(id: string) { return get<{ data: Uint8Array | null }>("SELECT data FROM pictures WHERE id=?", id)?.data ?? null; }

// ---------- home page cards ----------
export function banners(section?: BannerSection, includeHidden = false): Banner[] {
  return all<{ id: string; section: BannerSection; tag: string; title: string; body: string; href: string; cta: string; productId: string | null; position: number; active: number }>(
    "SELECT * FROM banners ORDER BY section,position").filter((b) => (!section || b.section === section) && (includeHidden || b.active)).map((b) => {
    const own = get<PictureRow>(`${PIC} WHERE bannerId=?`, b.id);
    const linked = own || !b.productId ? undefined : get<PictureRow>(`${PIC} WHERE productId=? ORDER BY position,createdAt LIMIT 1`, b.productId);
    const p = own ?? linked;
    return { ...b, active: !!b.active, picture: p ? { ...pic(p), own: !!own } : null };
  });
}

// ---------- settings ----------
const SETTINGS: StoreSettings = { sellerName: "Smartbricks Engineering", sellerAddress: "", tin: "", whatsapp: DEFAULT_WHATSAPP, payInstructions: "", pickupAddress: "", deliveryFee: null, vatPercent: 0, alertEmail: "" };
export function settings(): StoreSettings {
  const r = get<{ value: string }>("SELECT value FROM settings WHERE key='store'");
  return { ...SETTINGS, ...(r ? JSON.parse(r.value) as Partial<StoreSettings> : {}) };
}
export const settingsBody = z.object({
  sellerName: z.string().trim().min(1).max(120), sellerAddress: z.string().trim().max(300), tin: z.string().trim().max(30),
  whatsapp: z.string().trim().regex(/^\+?[\d ]{9,18}$/, "enter the number with its country code, like 255746822307"), payInstructions: z.string().trim().max(1500), pickupAddress: z.string().trim().max(300),
  deliveryFee: money.nullable(), vatPercent: z.number().min(0).max(50),
  alertEmail: z.union([z.literal(""), z.email("enter a valid email address for order alerts").max(200)]).default(""),
});
export const saveSettings = (s: z.infer<typeof settingsBody>) => { run("INSERT INTO settings VALUES('store',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify(s)); };

// ---------- admin: products ----------
const slugs = CATEGORIES.map((c) => c.slug) as [CategorySlug, ...CategorySlug[]];
const price = z.number().int().min(1).max(1_000_000_000).nullable();
const fields = {
  model: z.string().trim().min(1).max(120), brand: z.string().trim().max(60), category: z.enum(slugs), description: z.string().trim().max(4000),
  price, stock: z.number().int().min(0).max(1_000_000).nullable(), cost: price, ports: z.number().int().min(1).max(1000).nullable(), power: z.string().trim().max(60).nullable(),
  featured: z.boolean(), active: z.boolean(),
};
export const newProductBody = z.object({ ...fields, brand: fields.brand.default(""), description: fields.description.default(""), price: price.default(null), stock: fields.stock.default(null), cost: price.default(null),
  ports: fields.ports.default(null), power: fields.power.default(null), featured: fields.featured.default(false), active: fields.active.default(true) }).strict();
export const productPatch = z.object(fields).partial().strict();

export const adminProducts = () => withPictures(all<ProductRow>("SELECT * FROM products ORDER BY position"), adminView);
export function adminProduct(id: string) {
  const p = withPictures(all<ProductRow>("SELECT * FROM products WHERE id=?", id), adminView)[0];
  if (!p) throw notFound("Product");
  return p;
}
export function createProduct(b: z.infer<typeof newProductBody>) {
  const base = `${b.brand} ${b.model}`.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "product";
  return tx(() => {
    let id = base;
    for (let n = 2; get("SELECT 1 FROM products WHERE id=?", id); n++) id = `${base}-${n}`;
    const now = Date.now();
    run(`INSERT INTO products(id,model,brand,category,description,price,stock,cost,ports,power,featured,active,position,createdAt,updatedAt)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,(SELECT COALESCE(MIN(position),0)-1 FROM products),?,?)`,
      id, b.model, b.brand, b.category, b.description, b.price, b.stock, b.cost, b.ports, b.power, Number(b.featured), Number(b.active), now, now);
    return adminProduct(id);
  });
}
export function updateProduct(id: string, b: z.infer<typeof productPatch>) {
  return tx(() => {
    adminProduct(id);
    for (const [k, v] of Object.entries(b)) if (v !== undefined) run(`UPDATE products SET ${k}=? WHERE id=?`, typeof v === "boolean" ? Number(v) : v, id);   // keys come from the strict schema
    run("UPDATE products SET updatedAt=? WHERE id=?", Date.now(), id);
    return adminProduct(id);
  });
}
export function deleteProduct(id: string) {
  adminProduct(id);
  if (get("SELECT 1 FROM order_items WHERE productId=?", id)) throw conflict("in_use", "Customers have ordered this product. Hide it instead.");
  run("DELETE FROM products WHERE id=?", id);
}
export const pricingBody = z.object({ category: z.enum(slugs).nullable(), markupPercent: z.number().min(0).max(500), addVat: z.boolean(), overwrite: z.boolean(), preview: z.boolean() });
/** Selling price = supplier cost + markup (+ 18% VAT), rounded up to the next 500 (or 100 for small items). */
export function bulkPrice(b: z.infer<typeof pricingBody>) {
  return tx(() => {
    const rows = all<ProductRow>("SELECT * FROM products WHERE cost IS NOT NULL ORDER BY position").filter((r) => (!b.category || r.category === b.category) && (b.overwrite || r.price === null));
    const priced = rows.map((r) => {
      const raw = Math.round(r.cost! * (100 + b.markupPercent) * (b.addVat ? 118 : 100)) / 10_000, step = raw < 10_000 ? 100 : 500;
      return { id: r.id, model: r.model, cost: r.cost!, price: Math.ceil(raw / step) * step };
    });
    if (!b.preview) for (const p of priced) run("UPDATE products SET price=?,updatedAt=? WHERE id=?", p.price, Date.now(), p.id);
    return { count: priced.length, examples: priced.slice(0, 5) };
  });
}

// ---------- admin: pictures ----------
const MAX_UPLOAD = 12 * 1024 * 1024;
/** Decodes and re-encodes every upload: nothing but a clean WebP is stored or served, and hidden data (location, camera) is dropped. */
export async function readPicture(req: Request) {
  if (Number(req.headers.get("content-length")) > MAX_UPLOAD) throw bad("The picture is too big. Use one under 12 MB.");
  const chunks: Uint8Array[] = []; let size = 0;
  for await (const c of (req.body ?? []) as unknown as AsyncIterable<Uint8Array>) { size += c.length; if (size > MAX_UPLOAD) throw bad("The picture is too big. Use one under 12 MB."); chunks.push(c); }
  if (!size) throw bad("No picture was sent");
  const sharp = (await import("sharp")).default;
  try {
    const input = sharp(Buffer.concat(chunks), { limitInputPixels: 60_000_000 });
    const { format } = await input.metadata();
    if (!["jpeg", "png", "webp", "avif", "heif", "gif"].includes(format ?? "")) throw new Error("format");
    const { data, info } = await input.rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 86 }).toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch { throw unprocessable("This file is not a picture we can read. Use a JPG, PNG or WebP."); }
}
type Upload = Awaited<ReturnType<typeof readPicture>>;
export function addProductPicture(productId: string, u: Upload, main: boolean) {
  return tx(() => {
    const p = adminProduct(productId);
    if (p.pictures.length >= 12) throw unprocessable("A product can have up to 12 pictures. Remove one first.");
    const at = get<{ lo: number | null; hi: number | null }>("SELECT MIN(position) lo, MAX(position) hi FROM pictures WHERE productId=?", productId)!;
    run("INSERT INTO pictures(id,productId,data,width,height,position,createdAt) VALUES(?,?,?,?,?,?,?)", randomUUID(), productId, u.data, u.width, u.height, main ? (at.lo ?? 1) - 1 : (at.hi ?? -1) + 1, Date.now());
    run("UPDATE products SET updatedAt=? WHERE id=?", Date.now(), productId);
    return adminProduct(productId);
  });
}
export function makeMainPicture(id: string) {
  return tx(() => {
    const p = get<{ productId: string | null }>("SELECT productId FROM pictures WHERE id=?", id);
    if (!p?.productId) throw notFound("Picture");
    run("UPDATE pictures SET position=(SELECT MIN(position)-1 FROM pictures WHERE productId=?) WHERE id=?", p.productId, id);
    return adminProduct(p.productId);
  });
}
export function deletePicture(id: string) {
  const p = get<{ productId: string | null }>("SELECT productId FROM pictures WHERE id=?", id);
  if (!p) throw notFound("Picture");
  run("DELETE FROM pictures WHERE id=?", id);
  return p.productId ? adminProduct(p.productId) : null;
}

// ---------- admin: home page cards ----------
export const bannerBody = z.object({
  section: z.enum(["new", "wide", "support"]), tag: z.string().trim().max(40), title: z.string().trim().min(1).max(80), body: z.string().trim().max(200), cta: z.string().trim().max(30),
  href: z.string().trim().max(300).regex(/^(whatsapp|\/(?!\/)\S*|https:\/\/\S+)$/, "use a page on this site like /hardware/c/wifi, an https:// link, or the word whatsapp"),
  productId: z.string().max(120).nullable(), active: z.boolean(),
}).strict();
const checkProduct = (id: string | null | undefined) => { if (id && !get("SELECT 1 FROM products WHERE id=?", id)) throw unprocessable("That product does not exist"); };
export function createBanner(b: z.infer<typeof bannerBody>) {
  checkProduct(b.productId);
  const id = randomUUID();
  run("INSERT INTO banners(id,section,tag,title,body,href,cta,productId,active,position) VALUES(?,?,?,?,?,?,?,?,?,(SELECT COALESCE(MAX(position),-1)+1 FROM banners WHERE section=?))",
    id, b.section, b.tag, b.title, b.body, b.href, b.cta, b.productId, Number(b.active), b.section);
  return banners(undefined, true).find((x) => x.id === id)!;
}
export const bannerPatch = bannerBody.partial().extend({ move: z.enum(["up", "down"]).optional() });
export function updateBanner(id: string, { move, ...b }: z.infer<typeof bannerPatch>) {
  return tx(() => {
    const cur = get<{ section: string; position: number }>("SELECT section,position FROM banners WHERE id=?", id);
    if (!cur) throw notFound("Card");
    checkProduct(b.productId);
    for (const [k, v] of Object.entries(b)) if (v !== undefined) run(`UPDATE banners SET ${k}=? WHERE id=?`, typeof v === "boolean" ? Number(v) : v, id);
    if (move) {
      const other = get<{ id: string; position: number }>(move === "up" ? "SELECT id,position FROM banners WHERE section=? AND position<? ORDER BY position DESC LIMIT 1"
        : "SELECT id,position FROM banners WHERE section=? AND position>? ORDER BY position LIMIT 1", cur.section, cur.position);
      if (other) { run("UPDATE banners SET position=? WHERE id=?", other.position, id); run("UPDATE banners SET position=? WHERE id=?", cur.position, other.id); }
    }
    return banners(undefined, true).find((x) => x.id === id)!;
  });
}
export function deleteBanner(id: string) { if (!run("DELETE FROM banners WHERE id=?", id).changes) throw notFound("Card"); }
export function setBannerPicture(id: string, u: Upload) {
  return tx(() => {
    if (!get("SELECT 1 FROM banners WHERE id=?", id)) throw notFound("Card");
    run("DELETE FROM pictures WHERE bannerId=?", id);
    run("INSERT INTO pictures(id,bannerId,data,width,height,position,createdAt) VALUES(?,?,?,?,?,0,?)", randomUUID(), id, u.data, u.width, u.height, Date.now());
    return banners(undefined, true).find((x) => x.id === id)!;
  });
}
