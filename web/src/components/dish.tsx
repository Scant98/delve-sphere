"use client";
import Image from "next/image";
import { createContext, useContext } from "react";
import { dishPhoto, dishPhotoSmall, ownPhoto } from "@/lib/dish-photos";
import type { Product } from "@/lib/types";
import { cx } from "./ui";

/** The products of the business, so an order line can find its product's own photograph. */
export const Dishes = createContext<Product[]>([]);
type Line = { productId: string; name: string };
const own = (all: Product[], l: Line, small?: boolean) => { const p = all.find((x) => x.id === l.productId); return p && ownPhoto(p, small); };

/** The dish's small photograph. Decoration: the name always stands beside it. It vanishes if it cannot load. */
export function DishPic({ productId, name, className }: Line & { className?: string }) {
  const mine = own(useContext(Dishes), { productId, name }, true), src = mine || dishPhotoSmall(name);
  // Not through the image optimiser: the till keeps these very files for when it is offline.
  return src && <Image key={src} src={src} alt="" width={192} height={192} unoptimized draggable={false} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className={cx(mine ? "rounded-xl object-cover" : "object-contain", className)} />;
}

/** In a list: the photograph, or an empty place of the same width when a neighbour has one, so the names stay in line. */
export function DishThumb({ line, among, className = "size-11" }: { line: Line; among: Line[]; className?: string }) {
  const all = useContext(Dishes);
  if (!among.some((x) => own(all, x) || dishPhoto(x.name))) return null;
  return <span className={cx("shrink-0", className)}><DishPic productId={line.productId} name={line.name} className="size-full" /></span>;
}
