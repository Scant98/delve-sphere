// The photographs of the sign-in and signup pages: real ones, supplied by DELVE, in public/auth.
// `focus` is the point that must stay visible, as CSS object-position, in the tall desktop crop and in the wide phone crop.
export interface AuthPhoto { src: string; width: number; height: number; alt: { en: string; sw: string }; focus: { desktop: string; phone: string }; /** the quiet corner, where the glass panel goes */ panel: "top-right" | "bottom-left" }

/** A cashier, barista or manager working at the counter. Null until the photograph is here: the page then shows DELVE itself. */
export const SIGN_IN_PHOTO: AuthPhoto | null = null;
/** A restaurant owner or manager. */
export const SIGN_UP_PHOTO: AuthPhoto | null = null;
