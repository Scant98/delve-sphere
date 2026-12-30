"use client";
import Image from "next/image";
import { dishPhoto, dishPhotoSmall } from "@/lib/dish-photos";
import { cx } from "./ui";

/** The dish's small photograph. Decoration: the name always stands beside it. It vanishes if it cannot load. */
export function DishPic({ name, className }: { name: string; className?: string }) {
  const src = dishPhotoSmall(name);
  // Not through the image optimiser: the till keeps these very files for when it is offline.
  return src && <Image src={src} alt="" width={192} height={192} unoptimized draggable={false} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className={cx("object-contain", className)} />;
}

/** In a list: the photograph, or an empty place of the same width when a neighbour has one, so the names stay in line. */
export function DishThumb({ name, among, className = "size-11" }: { name: string; among: { name: string }[]; className?: string }) {
  if (!among.some((x) => dishPhoto(x.name))) return null;
  return <span className={cx("shrink-0", className)}><DishPic name={name} className="size-full" /></span>;
}
