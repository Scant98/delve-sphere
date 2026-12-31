import localFont from "next/font/local";

// The sign-in, signup and tables pages. Kept in the project (SIL Open Font License, OFL.txt), so a build needs no internet.
const jakarta = localFont({ src: "./plus-jakarta-sans-latin-wght-normal.woff2", variable: "--font-jakarta", weight: "200 800", display: "swap" });
const inter = localFont({ src: "./inter-latin-wght-normal.woff2", variable: "--font-inter", weight: "100 900", display: "swap" });
const jetbrains = localFont({ src: "./jetbrains-mono-latin-wght-normal.woff2", variable: "--font-jetbrains", weight: "100 800", display: "swap", preload: false });
export const authFonts = `${jakarta.variable} ${inter.variable} ${jetbrains.variable}`;
