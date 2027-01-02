// Delve AI: what the browser and the server say to each other.
export interface Answer {
  text: string;
  figures?: { label: string; value: string }[];
  /** First column is the name, the rest are figures, already written out. */
  table?: { head: string[]; rows: string[][] };
  /** Two bars per row: this period and the one before. */
  pairs?: { label: string; now: number; before: number }[];
  bars?: { label: string; value: number; text: string }[];
  /** Where the figures come from, in plain words. */
  source?: string;
  go?: { href: string; label: string };
  /** Written by Claude. `general` = without looking at the business's records. */
  claude?: true; general?: true;
  links?: { url: string; title: string }[];
  /** The question could not be answered: offer some that can. */
  help?: true;
}
/** One line of the answer as it is made: what is being looked up, the words so far, or the finished answer. */
export type Step = { step: "look"; topic: string } | { step: "text"; text: string } | { step: "answer"; answer: Answer };
export interface Turn { role: "user" | "assistant"; text: string; general?: boolean }
/** `offered` = this server has a key for Claude; `on` = the owner allowed it for this business. */
export interface AssistantInfo { offered: boolean; on: boolean }
