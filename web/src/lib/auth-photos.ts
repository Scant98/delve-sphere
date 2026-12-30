// The photographs of the sign-in and signup pages: real ones, supplied by DELVE, in public/auth.
// `focus` is the point that must stay visible, as CSS object-position, in the tall desktop crop and in the wide phone crop.
export interface AuthPhoto { src: string; width: number; height: number; alt: { en: string; sw: string }; focus: { desktop: string; phone: string }; /** the quiet corner, where the glass panel goes */ panel: "top-right" | "bottom-left" }

/** A cashier at the counter. Licensed by DELVE. Enlarged from a 511 px file, so a larger original is welcome. */
export const SIGN_IN_PHOTO: AuthPhoto | null = {
  src: "/auth/sign-in-counter.webp", width: 1400, height: 2101, panel: "top-right", focus: { desktop: "50% 38%", phone: "50% 34%" },
  alt: { en: "A cashier at a café counter working on the till", sw: "Keshia kwenye kaunta ya mgahawa akitumia mashine ya mauzo" },
};
/** A restaurant owner. Licensed by DELVE. Enlarged from a 376 px file, so a larger original is welcome. */
export const SIGN_UP_PHOTO: AuthPhoto | null = {
  src: "/auth/sign-up-owner.webp", width: 1504, height: 988, panel: "bottom-left", focus: { desktop: "55% 50%", phone: "50% 30%" },
  alt: { en: "A smiling man in an apron in a restaurant, holding out a card machine", sw: "Mwanaume mwenye tabasamu na aproni ndani ya mgahawa, akinyoosha mashine ya kadi" },
};
