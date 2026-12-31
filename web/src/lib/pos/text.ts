// Texts of the web POS in English and Swahili. app-text.json is the Android app's (scripts/pos-text.mjs); the few below exist only here.
import app from "./app-text.json" with { type: "json" };

export type Lang = "en" | "sw";
const WEB = {
  en: {
    menu: "Menu", language: "Language", print: "Print", print_asking: "Sending…", print_here: "Print from this device instead", print_silent: "The Android device beside the printer does not answer. Check that DELVE is open on it. If it comes back within 10 minutes, it still prints.", print_nobody: "No Android device is ready to print for this one. On the Android device beside the printer: install the newest DELVE POS from delve.africa/get-app, sign in, tap the gear, then Printers, and choose the printer for Receipts.", copied: "Copied. You can paste it anywhere.", back_office: "Back office", my_work: "My work: shifts, pay and leave",
    elsewhere: "DELVE POS is open in another window", elsewhere_body: "Only one window at a time can sell on this device, so nothing is sent twice.", use_here: "Use it here",
    install: "Install on this device", err_cmd_storage: "This device has no space left to save the sale. Free some space, then try again.",
    err_cmd_suspended: "The DELVE service for this business is paused.", err_cmd_price_changed: "The price changed while this device was offline. Make the sale again at today's price.", err_cmd_too_many: "One order can hold 100 lines at a time.",
    err_cmd_unresolved: "The server refused a change to this order. Open the notice at the top and settle that first.",
    failed_title: "Not recorded", failed_help: "The server refused these. If money was taken, sort it out with a manager before you discard them.",
    failed_open: "Look", op_create: "New order", op_add: "Items added", op_update: "Item changed", op_send: "Sent to the kitchen", op_bill: "Bill requested", op_pay: "Payment", op_discount: "Discount", op_void: "Order voided", op_status: "Item status",
    err_offline: "Cannot reach the server. Check the internet connection, then try again.",
    err_server: "The server has a problem. Try again in a moment.", access_paused: "This business's DELVE service is paused. Contact DELVE to turn it on again. Sales already recorded on this device are kept.",
    no_modules: "This account is for the back office: books, reports and attendance.", need_code: "New here? Your manager gives you the business code, your username and your PIN.",
  },
  sw: {
    menu: "Menyu", language: "Lugha", print: "Chapisha", print_asking: "Inatuma…", print_here: "Chapisha kutoka kifaa hiki", print_silent: "Kifaa cha Android kilicho karibu na printa hakijibu. Hakikisha DELVE imefunguliwa humo. Kikirudi ndani ya dakika 10, bado kitachapisha.", print_nobody: "Hakuna kifaa cha Android kilicho tayari kuchapisha kwa ajili ya kifaa hiki. Kwenye kifaa cha Android kilicho karibu na printa: weka DELVE POS mpya kutoka delve.africa/get-app, ingia, gusa alama ya gia, kisha Printa, na uchague printa ya Risiti.", copied: "Imenakiliwa. Unaweza kuibandika popote.", back_office: "Ofisi ya nyuma", my_work: "Kazi yangu: zamu, malipo na likizo",
    elsewhere: "DELVE POS imefunguliwa kwenye dirisha lingine", elsewhere_body: "Dirisha moja tu linaweza kuuza kwa wakati mmoja kwenye kifaa hiki, ili kitu kisitumwe mara mbili.", use_here: "Tumia hapa",
    install: "Weka kwenye kifaa hiki", err_cmd_storage: "Kifaa hiki hakina nafasi ya kuhifadhi mauzo. Punguza vitu, kisha ujaribu tena.",
    err_cmd_suspended: "Huduma ya DELVE kwa biashara hii imesitishwa.", err_cmd_price_changed: "Bei ilibadilika kifaa hiki kilipokuwa nje ya mtandao. Fanya mauzo tena kwa bei ya leo.", err_cmd_too_many: "Oda moja inabeba mistari 100 kwa wakati mmoja.",
    err_cmd_unresolved: "Seva imekataa badiliko la oda hii. Fungua taarifa iliyo juu na umalize hilo kwanza.",
    failed_title: "Hayajarekodiwa", failed_help: "Seva imekataa haya. Kama pesa ilipokelewa, malizana na meneja kabla ya kuyaondoa.",
    failed_open: "Angalia", op_create: "Oda mpya", op_add: "Bidhaa zimeongezwa", op_update: "Bidhaa imebadilishwa", op_send: "Imetumwa jikoni", op_bill: "Bili imeombwa", op_pay: "Malipo", op_discount: "Punguzo", op_void: "Oda imefutwa", op_status: "Hali ya bidhaa",
    err_offline: "Seva haipatikani. Angalia intaneti, kisha ujaribu tena.",
    err_server: "Seva ina hitilafu. Jaribu tena baada ya muda mfupi.", access_paused: "Huduma ya DELVE kwa biashara hii imesitishwa. Wasiliana na DELVE ili iwashwe tena. Mauzo yaliyorekodiwa kwenye kifaa hiki yamehifadhiwa.",
    no_modules: "Akaunti hii ni ya ofisi ya nyuma: hesabu, ripoti na mahudhurio.", need_code: "Mgeni hapa? Meneja wako anakupa msimbo wa biashara, jina la mtumiaji na PIN.",
  },
};
const ALL: Record<Lang, Record<string, string>> = { en: { ...app.en, ...WEB.en }, sw: { ...app.sw, ...WEB.sw } };

export type T = (key: string, ...args: (string | number)[]) => string;
/** `translator("sw")("table_title", "T1")`. With a plural, the first argument is the number. */
export const translator = (lang: Lang): T => (key, ...args) => {
  const plural = `${key}.${args[0] === 1 ? "one" : "other"}`, all = ALL[lang];
  const s = all[key] ?? all[plural] ?? all[`${key}.other`] ?? ALL.en[key] ?? ALL.en[plural] ?? key;
  return s.replace(/%%|%(\d)\$(0(\d))?[ds]/g, (m, n, _, pad) => (m === "%%" ? "%" : String(args[Number(n) - 1] ?? "").padStart(Number(pad ?? 0), "0")));
};
export const hasText = (key: string) => key in ALL.en;
