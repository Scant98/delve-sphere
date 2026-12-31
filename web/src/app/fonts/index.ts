import localFont from "next/font/local";

// Onest: the one typeface of the back office, the till, sign in and the rider's page. Kept in the project (SIL Open Font License, OFL.txt), so a build
// needs no internet. Not preloaded, because the marketing pages and the shop share this layout and have a typeface of their own.
const onest = localFont({ src: "./onest-latin-wght-normal.woff2", variable: "--font-onest", weight: "100 900", display: "swap", preload: false });
export const appFont = onest.variable;
