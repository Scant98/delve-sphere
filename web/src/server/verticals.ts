import type { Module, OrderType, Role, Vertical } from "../lib/types.ts";

export interface VerticalPreset { modules: Module[]; tables: boolean; orderTypes: OrderType[] }

// New customer type = new preset here, not new code paths elsewhere.
export const VERTICALS: Record<Vertical, VerticalPreset> = {
  restaurant: { modules: ["waiter", "counter", "kitchen"], tables: true, orderTypes: ["dine_in", "takeaway", "counter"] },
  retail: { modules: ["counter"], tables: false, orderTypes: ["counter"] },
};

/** A waiter/kitchen account only makes sense where the vertical has that module. */
export const roleAllowed = (vertical: Vertical, role: Role) =>
  role === "waiter" || role === "kitchen" ? VERTICALS[vertical].modules.includes(role) : true;

interface SampleProduct { name: string; price: number; needsPrep?: boolean }
export interface Sample { categories: { name: string; products: SampleProduct[] }[]; tables: { name: string; seats: number; zone?: string }[] }

export const SAMPLE: Record<Vertical, Sample> = {
  restaurant: {
    categories: [
      { name: "Vyakula", products: [
        { name: "Chips Kuku", price: 8000 }, { name: "Ugali Nyama", price: 7000 }, { name: "Wali Maharage", price: 4500 },
        { name: "Pilau", price: 6000 }, { name: "Samaki Choma", price: 15000 }, { name: "Mishkaki", price: 5000 } ] },
      { name: "Vinywaji", products: [
        { name: "Soda", price: 1500, needsPrep: false }, { name: "Maji", price: 1000, needsPrep: false },
        { name: "Kilimanjaro Lager", price: 3000, needsPrep: false }, { name: "Serengeti", price: 3000, needsPrep: false },
        { name: "Juisi ya Embe", price: 3500, needsPrep: false } ] },
      { name: "Kahawa/Chai", products: [{ name: "Chai ya Maziwa", price: 1500, needsPrep: true }] },
    ],
    tables: [
      ...[1, 2, 3, 4, 5, 6].map((n) => ({ name: `T${n}`, seats: n <= 2 ? 2 : 4, zone: "Ndani" })),
      { name: "V1", seats: 4, zone: "Nje" }, { name: "V2", seats: 6, zone: "Nje" },
    ],
  },
  retail: {
    categories: [{ name: "Bidhaa", products: [
      { name: "Sukari 1kg", price: 3000, needsPrep: false }, { name: "Mchele 1kg", price: 2800, needsPrep: false },
      { name: "Unga wa Ngano 2kg", price: 4500, needsPrep: false }, { name: "Mafuta ya Kupikia 1L", price: 5500, needsPrep: false },
      { name: "Sabuni ya Kipande", price: 1200, needsPrep: false } ] }],
    tables: [],
  },
};
