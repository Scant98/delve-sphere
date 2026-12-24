import catalog from "./delve-hardware.json";

export const categories = [
  { name: "Switching", description: "Managed, PoE and aggregation switches", model: "SG3452P" },
  { name: "Wi-Fi & routing", description: "Access points, mesh Wi-Fi and routers", model: "AP361H" },
  { name: "Cameras & recording", description: "IP cameras, camera kits and recorders", model: "Tapo C615G KIT" },
  { name: "Access & alarms", description: "Entry systems, locks and alarms", model: "DS-KIS605-P(C)" },
  { name: "Cabling & fiber", description: "Copper, fiber and rack infrastructure", model: "EFSB1GM600U22" },
  { name: "IT & POS equipment", description: "Storage, phones, peripherals and tills", model: "SIP-T31P" },
] as const;

export type HardwareProduct = {
  id: string;
  model: string;
  brand: string;
  category: string;
  description: string;
  image?: string;
  ports?: number;
  power?: string;
};

export const hardwareProducts: HardwareProduct[] = catalog;
