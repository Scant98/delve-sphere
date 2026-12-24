// Solid grey device glyphs for the category menu, and line icons for the toolbar.
import type { ReactNode } from "react";

const DEVICE: Record<string, ReactNode> = {
  new: <><path d="M10 17v8a2 2 0 0 0 2 2h4l3 8a2 2 0 0 0 4-1l-2-7 14 6V9L16 15h-4a2 2 0 0 0-2 2z" /><path d="M39 15c3 1 5 3 5 6s-2 5-5 6zM43 8l4-3 1 2-4 3zM48 20h5v2h-5zM43 34l4 3 1-2-4-3z" /></>,
  switching: <><path d="M12 6h52a2 2 0 0 1 2 2v9H10V8a2 2 0 0 1 2-2zM4 20h68a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V22a2 2 0 0 1 2-2z" /><path fill="#fff" d="M16 10h4v4h-4zM23 10h4v4h-4zM30 10h4v4h-4zM37 10h4v4h-4zM44 10h4v4h-4zM10 25h5v5h-5zM18 25h5v5h-5zM26 25h5v5h-5zM34 25h5v5h-5zM42 25h5v5h-5zM50 25h5v5h-5zM62 27h6v2h-6z" /></>,
  wifi: <><path d="M18 6a15 15 0 1 0 0 30 15 15 0 0 0 0-30zm0 10a5 5 0 1 1 0 10 5 5 0 0 1 0-10z" /><path d="M37 24h26a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H37a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM39 5h3v17h-3zM58 5h3v17h-3z" /><path fill="#fff" d="M40 29h3v2h-3zM46 29h3v2h-3z" /></>,
  cameras: <><path d="M4 9l32-3a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3L6 22a3 3 0 0 1-3-3v-7a3 3 0 0 1 1-3z" /><path d="M18 24h6v7h10v5H18z" /><path d="M46 14h22v5a11 11 0 0 1-22 0zM44 8h26v4H44z" /><circle cx="57" cy="20" r="5" fill="#fff" /><circle cx="57" cy="20" r="2.5" /><circle cx="10" cy="15.500" r="3.500" fill="#fff" /></>,
  access: <><path d="M8 4h22a2 2 0 0 1 2 2v30H6V6a2 2 0 0 1 2-2z" /><circle cx="27" cy="21" r="2" fill="#fff" /><path d="M39 8h15a2 2 0 0 1 2 2v24a2 2 0 0 1-2 2H39a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z" /><path fill="#fff" d="M40 12h13v9H40zM41 25h3v3h-3zM45 25h3v3h-3zM49 25h3v3h-3zM41 30h3v3h-3zM45 30h3v3h-3zM49 30h3v3h-3z" /></>,
  cabling: <><path fillRule="evenodd" d="M20 5a15 15 0 1 1 0 31 15 15 0 0 1 0-31zm0 4a11 11 0 1 0 0 23 11 11 0 0 0 0-23zm0 3a8.500 8.500 0 1 1 0 17 8.500 8.500 0 0 1 0-17zm0 4a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9z" /><path d="M20 32h20v4H20zM40 24h9v-3h12v3h3v14h-3v2H49v-2h-9z" /><path fill="#fff" d="M51 24h1.500v5H51zM54 24h1.500v5H54zM57 24h1.500v5H57z" /></>,
  "it-pos": <><path d="M4 6h34a2 2 0 0 1 2 2v19a2 2 0 0 1-2 2H25v4h6v3H11v-3h6v-4H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" /><path fill="#fff" d="M6 10h30v15H6z" /><path d="M46 14h22a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H46a2 2 0 0 1-2-2V16a2 2 0 0 1 2-2zM49 5h16v7H49z" /><path fill="#fff" d="M48 19h18v3H48z" /></>,
};
export const DeviceIcon = ({ name }: { name: string }) => <svg viewBox="0 0 76 42" width="76" height="42" fill="currentColor" aria-hidden="true" className="s-device">{DEVICE[name]}</svg>;

const LINE = {
  search: "M10.500 3.500a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM15.700 15.700L21 21",
  cart: "M2.500 4h2.800l2.400 11.500h10.600L20.500 7.500H6M9 20.200a.8.8 0 1 0 0-1.600.8.8 0 0 0 0 1.600zM17 20.200a.8.8 0 1 0 0-1.600.8.8 0 0 0 0 1.600z",
  user: "M12 2.800a9.200 9.200 0 1 0 0 18.400 9.200 9.200 0 0 0 0-18.400zM12 6.500a3.200 3.200 0 1 0 0 6.400 3.200 3.200 0 0 0 0-6.400zM5.800 18.500c.8-2.400 3.200-3.900 6.200-3.900s5.400 1.500 6.200 3.900",
  down: "M7 10l5 5 5-5", right: "M9.500 6l6 6-6 6", left: "M14.500 6l-6 6 6 6", close: "M6 6l12 12M18 6L6 18",
  filter: "M4 7h9M17 7h3M15 5v4M4 12h3M11 12h9M9 10v4M4 17h9M17 17h3M15 15v4", truck: "M2.500 6h11v10h-11zM13.500 10h4l3 3v3h-7zM7 18.500a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400zM17 18.500a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400z",
  ports: "M4 4h16v16H4zM10 4v16M10 11h10", bolt: "M13 3L6 13.500h5L10.500 21 18 10.500h-5z", check: "M5 12.500l4.500 4.500L19 7.500",
};
export const Icon = ({ name, size = 24 }: { name: keyof typeof LINE; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.500" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={LINE[name]} /></svg>
);
