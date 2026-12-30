// Texts of the web POS in English and Swahili. app-text.json is the Android app's (scripts/pos-text.mjs); the few below exist only here.
import app from "./app-text.json" with { type: "json" };

export type Lang = "en" | "sw";
const WEB: Record<Lang, Record<string, string>> = {
  en: {
    menu: "Menu", language: "Language", print: "Print", copied: "Copied. You can paste it anywhere.", back_office: "Back office", my_work: "My work: shifts, pay and leave",
    elsewhere: "DELVE POS is open in another window", elsewhere_body: "Only one window at a time can sell on this device, so nothing is sent twice.", use_here: "Use it here",
    install: "Install on this device", err_cmd_storage: "This device has no space left to save the sale. Free some space, then try again.",
    err_cmd_suspended: "The DELVE service for this business is paused.", err_cmd_price_changed: "The price changed while this device was offline. Make the sale again at today's price.", err_cmd_too_many: "One order can hold 100 lines at a time.",
    err_cmd_unresolved: "The server refused a change to this order. Open the notice at the top and settle that first.",
    err_cmd_earlier: "Not sent, because an earlier change to this order was refused.", failed_title: "Not recorded", failed_help: "The server refused these. If money was taken, sort it out with a manager before you discard them.",
    failed_open: "Look", op_create: "New order", op_add: "Items added", op_update: "Item changed", op_send: "Sent to the kitchen", op_bill: "Bill requested", op_pay: "Payment", op_discount: "Discount", op_void: "Order voided", op_status: "Item status",
    err_offline: "Cannot reach the server. Check the internet connection, then try again.",
    err_server: "The server has a problem. Try again in a moment.", access_paused: "This business's DELVE service is paused. Contact DELVE to turn it on again. Sales already recorded on this device are kept.",
    no_modules: "This account is for the back office: books, reports and attendance.", need_code: "New here? Your manager gives you the business code, your username and your PIN.",
    // Menu (/menu)
    mn_title: "Menu", "mn_sub.one": "%1$d dish or product", "mn_sub.other": "%1$d dishes and products", "mn_groups.one": "%1$d category", "mn_groups.other": "%1$d categories", mn_add_cat: "Add category", mn_add: "Add product",
    mn_cats: "Categories", mn_all: "All", mn_search: "Search the menu", mn_clear: "Clear search", mn_show: "Show", mn_any: "All", mn_on: "On sale", mn_off: "Not available", mn_kitchen: "Kitchen", mn_direct: "No kitchen",
    mn_none: "No categories yet. Add a category first, then products.", mn_none_view: "The menu is empty.", mn_cat_empty: "Nothing in this category yet.", mn_no_match: "Nothing matches.", mn_reset: "Show everything",
    mn_rename: "Rename", mn_delete: "Delete", mn_edit: "Edit", mn_close: "Close", mn_available: "On sale", mn_available_hint: "When off, no till can add it to an order.", mn_needs: "Needs the kitchen",
    mn_needs_hint: "Off for drinks and packaged goods", mn_vat: "VAT included", mn_view_only: "Only owners and managers can change the menu.", mn_new_product: "New product", mn_edit_product: "Edit product", mn_name: "Name",
    mn_category: "Category", mn_price: "Price (TZS, VAT included)", mn_err_name: "Write a name.", mn_err_price: "Whole TZS amount, for example 8000", mn_new_cat: "New category", mn_rename_cat: "Rename category",
    mn_del_product: "Delete product", mn_del_product_text: "Remove \"%1$s\" from the menu? Past orders keep their history.", mn_del_cat: "Delete category", mn_del_cat_empty: "Remove the category \"%1$s\"?",
    mn_del_cat_text: "Remove the category \"%1$s\" and the %2$s products in it from the menu? Past orders keep their history.", mn_is_off: "%1$s is no longer on sale.", mn_is_on: "%1$s is on sale again.",
    mn_photo: "Photo",
    mn_photo_add: "Add photo",
    mn_photo_change: "Change photo",
    mn_photo_remove: "Remove photo",
    mn_photo_hint: "JPG, PNG or WebP. The middle square is shown.",
    mn_photo_saved: "The photo is saved.",
    mn_photo_removed: "Your photo is removed.",
    mn_photo_bad: "This file is not a photo we can read. Use a JPG, PNG or WebP.",
    mn_photo_small: "This photo is too small or damaged. Use one of at least 240 by 240 pixels.",
    mn_photo_failed: "The photo was not saved. Check your connection and try again.",
    mn_photo_after: "The product is saved, but its photo is not. Press Save to try again.",
    // Floor plan (/tables)
    fp_title: "Tables", "fp_count.one": "%1$d table", "fp_count.other": "%1$d tables", fp_plan: "Floor plan", fp_list: "List", fp_view: "View", fp_edit: "Edit layout", fp_remove_now: "Remove table %1$s now? Past orders keep their history.", fp_retail: "Tables are not used in a retail business.",
    fp_none: "No tables yet.", fp_none_edit: "No tables yet. Add the first one.", fp_none_zone: "No tables here yet.", fp_areas: "Areas", fp_status: "Status", fp_free: "Free", fp_occupied: "Occupied", fp_billing: "Bill asked",
    fp_ready: "Ready to serve", fp_open_value: "Open bills", fp_auto: "Tables without a saved place are set out in rows. Choose Edit layout to match your room.", fp_zoom_in: "Zoom in", fp_zoom_out: "Zoom out",
    fp_fit: "Fit to view", fp_plan_label: "Floor plan, %1$s", fp_close: "Close", fp_details: "Table %1$s", fp_start: "Start order", fp_open_order: "Open order", fp_take_payment: "Take payment", fp_add_check: "Add another check",
    fp_view_only: "You can look at tables here. Orders are taken by the owner, managers and waiters.", "fp_items.one": "%1$d item", "fp_items.other": "%1$d items", fp_no_checks: "No open orders at this table.",
    fp_editing: "Editing layout", fp_saved_all: "No changes yet", "fp_unsaved.one": "%1$d unsaved change", "fp_unsaved.other": "%1$d unsaved changes", fp_auto_unsaved: "Automatic places not saved yet", fp_save: "Save layout",
    fp_saving: "Saving…", fp_saved: "Layout saved.", fp_save_failed: "Not saved. Your changes are still here.", fp_leave_title: "Discard your changes?", fp_leave_text: "The layout changes you made have not been saved.",
    fp_discard: "Discard changes", fp_keep: "Keep editing", fp_add: "Add table", fp_pick: "Choose a table to change it, or drag it to where it stands.", fp_name: "Table name", fp_seats: "Seats", fp_area: "Area",
    fp_area_hint: "For example Ndani or Nje. A new name makes a new area.", fp_shape: "Shape", fp_shape_auto: "By seats", fp_round: "Round", fp_square: "Square", fp_rect: "Long", fp_rotate: "Turn", fp_remove: "Remove table",
    fp_remove_text: "Table %1$s leaves the floor plan when you save. Past orders keep their history.", fp_locked: "In use", fp_locked_text: "Table %1$s has an open order, so it cannot be changed. Close the order first.",
    fp_overlap: "Another table is there.", fp_no_art: "There is no picture for this shape with this many seats, so a plain table is shown.", fp_name_missing: "Write a name.", fp_name_used: "Another table has this name.",
    fp_seats_bad: "Seats must be 1 to 200.", fp_fix_first: "Fix the tables marked in red first.", fp_no_room: "Move the tables that overlap first.", fp_move_help: "Arrow keys move the table. R turns it.", fp_col_name: "Name",
    fp_col_status: "Status", fp_col_actions: "Actions", fp_change: "Edit", fp_hidden: "Show only: %1$s", link_unsent: "There is an order here that was not sent. Finish or discard it first, then open the table again.",
  },
  sw: {
    menu: "Menyu", language: "Lugha", print: "Chapisha", copied: "Imenakiliwa. Unaweza kuibandika popote.", back_office: "Ofisi ya nyuma", my_work: "Kazi yangu: zamu, malipo na likizo",
    elsewhere: "DELVE POS imefunguliwa kwenye dirisha lingine", elsewhere_body: "Dirisha moja tu linaweza kuuza kwa wakati mmoja kwenye kifaa hiki, ili kitu kisitumwe mara mbili.", use_here: "Tumia hapa",
    install: "Weka kwenye kifaa hiki", err_cmd_storage: "Kifaa hiki hakina nafasi ya kuhifadhi mauzo. Punguza vitu, kisha ujaribu tena.",
    err_cmd_suspended: "Huduma ya DELVE kwa biashara hii imesitishwa.", err_cmd_price_changed: "Bei ilibadilika kifaa hiki kilipokuwa nje ya mtandao. Fanya mauzo tena kwa bei ya leo.", err_cmd_too_many: "Oda moja inabeba mistari 100 kwa wakati mmoja.",
    err_cmd_unresolved: "Seva imekataa badiliko la oda hii. Fungua taarifa iliyo juu na umalize hilo kwanza.",
    err_cmd_earlier: "Haijatumwa, kwa sababu badiliko la awali la oda hii lilikataliwa.", failed_title: "Hayajarekodiwa", failed_help: "Seva imekataa haya. Kama pesa ilipokelewa, malizana na meneja kabla ya kuyaondoa.",
    failed_open: "Angalia", op_create: "Oda mpya", op_add: "Bidhaa zimeongezwa", op_update: "Bidhaa imebadilishwa", op_send: "Imetumwa jikoni", op_bill: "Bili imeombwa", op_pay: "Malipo", op_discount: "Punguzo", op_void: "Oda imefutwa", op_status: "Hali ya bidhaa",
    err_offline: "Seva haipatikani. Angalia intaneti, kisha ujaribu tena.",
    err_server: "Seva ina hitilafu. Jaribu tena baada ya muda mfupi.", access_paused: "Huduma ya DELVE kwa biashara hii imesitishwa. Wasiliana na DELVE ili iwashwe tena. Mauzo yaliyorekodiwa kwenye kifaa hiki yamehifadhiwa.",
    no_modules: "Akaunti hii ni ya ofisi ya nyuma: hesabu, ripoti na mahudhurio.", need_code: "Mgeni hapa? Meneja wako anakupa msimbo wa biashara, jina la mtumiaji na PIN.",
    // Menu (/menu)
    mn_title: "Menyu", "mn_sub.one": "Chakula au bidhaa %1$d", "mn_sub.other": "Vyakula na bidhaa %1$d", "mn_groups.one": "aina %1$d", "mn_groups.other": "aina %1$d", mn_add_cat: "Ongeza aina", mn_add: "Ongeza bidhaa",
    mn_cats: "Aina", mn_all: "Zote", mn_search: "Tafuta menyu", mn_clear: "Futa utafutaji", mn_show: "Onyesha", mn_any: "Zote", mn_on: "Zinauzwa", mn_off: "Hazipatikani", mn_kitchen: "Jikoni", mn_direct: "Bila jikoni",
    mn_none: "Hakuna aina bado. Ongeza aina kwanza, kisha bidhaa.", mn_none_view: "Menyu ni tupu.", mn_cat_empty: "Hakuna kitu kwenye aina hii bado.", mn_no_match: "Hakuna kinacholingana.", mn_reset: "Onyesha zote",
    mn_rename: "Badili jina", mn_delete: "Futa", mn_edit: "Hariri", mn_close: "Funga", mn_available: "Inauzwa", mn_available_hint: "Ukizima, hakuna mashine inayoweza kuiongeza kwenye oda.", mn_needs: "Inahitaji jikoni",
    mn_needs_hint: "Zima kwa vinywaji na bidhaa za pakiti", mn_vat: "Pamoja na VAT", mn_view_only: "Mmiliki na mameneja tu ndio wanaoweza kubadili menyu.", mn_new_product: "Bidhaa mpya", mn_edit_product: "Hariri bidhaa",
    mn_name: "Jina", mn_category: "Aina ya chakula", mn_price: "Bei (TZS, pamoja na VAT)", mn_err_name: "Andika jina.", mn_err_price: "Kiasi kamili cha TZS, kwa mfano 8000", mn_new_cat: "Aina mpya",
    mn_rename_cat: "Badili jina la aina", mn_del_product: "Futa bidhaa", mn_del_product_text: "Uondoe \"%1$s\" kwenye menyu? Oda za zamani zitabaki na historia yake.", mn_del_cat: "Futa aina",
    mn_del_cat_empty: "Uondoe aina \"%1$s\"?", mn_del_cat_text: "Uondoe aina \"%1$s\" pamoja na bidhaa zake %2$s kwenye menyu? Oda za zamani zitabaki na historia yake.", mn_is_off: "%1$s haiuzwi tena.",
    mn_is_on: "%1$s inauzwa tena.",
    mn_photo: "Picha",
    mn_photo_add: "Ongeza picha",
    mn_photo_change: "Badili picha",
    mn_photo_remove: "Ondoa picha",
    mn_photo_hint: "JPG, PNG au WebP. Sehemu ya katikati ndiyo inayoonekana.",
    mn_photo_saved: "Picha imehifadhiwa.",
    mn_photo_removed: "Picha yako imeondolewa.",
    mn_photo_bad: "Faili hili si picha tunayoweza kuisoma. Tumia JPG, PNG au WebP.",
    mn_photo_small: "Picha hii ni ndogo sana au imeharibika. Tumia yenye angalau pikseli 240 kwa 240.",
    mn_photo_failed: "Picha haijahifadhiwa. Angalia mtandao kisha ujaribu tena.",
    mn_photo_after: "Bidhaa imehifadhiwa, lakini picha bado. Bonyeza Hifadhi kujaribu tena.",
    // Floor plan (/tables)
    fp_title: "Meza", "fp_count.one": "Meza %1$d", "fp_count.other": "Meza %1$d", fp_plan: "Ramani ya meza", fp_list: "Orodha", fp_view: "Mwonekano", fp_edit: "Badili mpangilio",
    fp_remove_now: "Uondoe meza %1$s sasa? Oda za zamani zitabaki na historia yake.", fp_retail: "Meza hazitumiki kwenye biashara ya rejareja.", fp_none: "Hakuna meza bado.", fp_none_edit: "Hakuna meza bado. Ongeza ya kwanza.", fp_none_zone: "Hakuna meza hapa bado.", fp_areas: "Maeneo", fp_status: "Hali",
    fp_free: "Wazi", fp_occupied: "Ina wateja", fp_billing: "Bili imeombwa", fp_ready: "Tayari kuhudumiwa", fp_open_value: "Bili zilizo wazi",
    fp_auto: "Meza ambazo hazijahifadhiwa mahali zimepangwa kwa mistari. Chagua Badili mpangilio ili zifanane na chumba chako.", fp_zoom_in: "Kuza", fp_zoom_out: "Punguza", fp_fit: "Onyesha zote",
    fp_plan_label: "Ramani ya meza, %1$s", fp_close: "Funga", fp_details: "Meza %1$s", fp_start: "Anza oda", fp_open_order: "Fungua oda", fp_take_payment: "Pokea malipo", fp_add_check: "Ongeza bili nyingine",
    fp_view_only: "Hapa unaweza kuangalia meza tu. Oda huchukuliwa na mmiliki, mameneja na wahudumu.", "fp_items.one": "Bidhaa %1$d", "fp_items.other": "Bidhaa %1$d", fp_no_checks: "Hakuna oda iliyo wazi kwenye meza hii.",
    fp_editing: "Unabadili mpangilio", fp_saved_all: "Hakuna mabadiliko bado", "fp_unsaved.one": "Badiliko %1$d halijahifadhiwa", "fp_unsaved.other": "Mabadiliko %1$d hayajahifadhiwa",
    fp_auto_unsaved: "Mpangilio wa moja kwa moja haujahifadhiwa", fp_save: "Hifadhi mpangilio", fp_saving: "Inahifadhi…", fp_saved: "Mpangilio umehifadhiwa.", fp_save_failed: "Haikuhifadhiwa. Mabadiliko yako bado yapo.",
    fp_leave_title: "Uache mabadiliko yako?", fp_leave_text: "Mabadiliko ya mpangilio uliyofanya hayajahifadhiwa.", fp_discard: "Acha mabadiliko", fp_keep: "Endelea kubadili", fp_add: "Ongeza meza",
    fp_pick: "Chagua meza kuibadili, au iburute hadi mahali ilipo.", fp_name: "Jina la meza", fp_seats: "Viti", fp_area: "Eneo", fp_area_hint: "Kwa mfano Ndani au Nje. Jina jipya huanzisha eneo jipya.", fp_shape: "Umbo",
    fp_shape_auto: "Kulingana na viti", fp_round: "Duara", fp_square: "Mraba", fp_rect: "Ndefu", fp_rotate: "Zungusha", fp_remove: "Ondoa meza",
    fp_remove_text: "Meza %1$s itaondoka kwenye ramani ukihifadhi. Oda za zamani zitabaki na historia yake.", fp_locked: "Inatumika", fp_locked_text: "Meza %1$s ina oda iliyo wazi, hivyo haiwezi kubadilishwa. Funga oda kwanza.",
    fp_overlap: "Kuna meza nyingine hapo.", fp_no_art: "Hakuna picha ya umbo hili lenye idadi hii ya viti, hivyo inaonyeshwa meza ya kawaida.", fp_name_missing: "Andika jina.", fp_name_used: "Meza nyingine ina jina hili.",
    fp_seats_bad: "Viti viwe 1 hadi 200.", fp_fix_first: "Rekebisha kwanza meza zenye alama nyekundu.", fp_no_room: "Sogeza kwanza meza zinazopandana.", fp_move_help: "Vitufe vya mishale husogeza meza. R huizungusha.",
    fp_col_name: "Jina", fp_col_status: "Hali", fp_col_actions: "Vitendo", fp_change: "Badili", fp_hidden: "Onyesha tu: %1$s", link_unsent: "Kuna oda hapa ambayo haijatumwa. Imalize au uiache kwanza, kisha ufungue meza tena.",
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
