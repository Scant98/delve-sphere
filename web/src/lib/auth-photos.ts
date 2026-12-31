// The photographs of the sign-in and signup pages: real ones, supplied by DELVE, in public/auth.
// `focus` is the point that must stay visible, as CSS object-position, in the tall desktop crop and in the wide phone crop.
export interface AuthPhoto { src: string; width: number; height: number; alt: { en: string; sw: string }; focus: { desktop: string; phone: string }; /** the quiet corner, where the glass panel goes */ panel: "top-right" | "bottom-left" }

/** A cashier at the counter. Licensed by DELVE. */
export const SIGN_IN_PHOTO: AuthPhoto | null = {
  src: "/auth/sign-in-counter.webp", width: 1014, height: 1520, panel: "top-right", focus: { desktop: "50% 38%", phone: "50% 34%" },
  alt: { en: "A cashier at a café counter working on the till", sw: "Keshia kwenye kaunta ya mgahawa akitumia mashine ya mauzo" },
};
/** A restaurant owner, supplied by DELVE. */
export const SIGN_UP_PHOTO: AuthPhoto | null = {
  src: "/auth/sign-up-owner.webp", width: 1448, height: 1086, panel: "bottom-left", focus: { desktop: "100% 50%", phone: "100% 30%" },
  alt: { en: "A restaurant owner in a teal apron at a table in her dining room", sw: "Mmiliki wa mgahawa mwenye aproni ya kijani kibichi akiwa mezani kwenye ukumbi wake" },
};
