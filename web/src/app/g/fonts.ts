import localFont from "next/font/local";

// The guest page only: Instrument Sans with Instrument Serif Italic (both SIL Open Font License 1.1, by the Instrument project), latin letters.
const sans = localFont({ src: "../fonts/instrument-sans-latin.woff2", variable: "--font-gs", weight: "400 700", display: "swap" });
const serif = localFont({ src: "../fonts/instrument-serif-latin-italic.woff2", variable: "--font-gs-serif", weight: "400", style: "italic", display: "swap" });
export const guestFonts = `${sans.variable} ${serif.variable}`;
