// Category look: a Tabler outline icon on a soft tint from one curated palette.
// v1 (Flutter) icon keys are kept, so migrated categories get their icons at once.
import type { ComponentType } from "react";
import {
  IconBabyCarriage, IconBarbell, IconBeach, IconBike, IconBolt, IconBook, IconBriefcase, IconBuildingBank, IconBus, IconCar,
  IconCash, IconCategory, IconChartLine, IconCoffee, IconDeviceMobile, IconDeviceTv, IconDots, IconFirstAidKit, IconGasStation,
  IconGift, IconHeart, IconHome, IconMovie, IconPaw, IconPigMoney, IconPizza, IconPlane, IconReceipt, IconRepeat, IconSchool,
  IconShield, IconShirt, IconShoppingBag, IconShoppingCart, IconSwimming, IconTool, IconToolsKitchen2, IconUser, IconUsers,
  IconWallet, IconWifi, type IconProps,
} from "@tabler/icons-react";

type Ico = ComponentType<IconProps>;

/** Keys match the Flutter app's category_icons.dart, plus a few new ones. */
export const CATEGORY_ICONS: Record<string, Ico> = {
  category: IconCategory, home: IconHome, groceries: IconShoppingCart, restaurant: IconToolsKitchen2, directions_bus: IconBus,
  directions_car: IconCar, local_hospital: IconFirstAidKit, family: IconUsers, school: IconSchool, pets: IconPaw, person: IconUser,
  shopping_bag: IconShoppingBag, movie: IconMovie, phone: IconDeviceMobile, flight: IconPlane, card_giftcard: IconGift,
  handyman: IconTool, more: IconDots, account_balance: IconBuildingBank, savings: IconPigMoney, subscriptions: IconRepeat,
  shield: IconShield, fitness: IconBarbell, coffee: IconCoffee, wifi: IconWifi, bolt: IconBolt, work: IconBriefcase,
  child_care: IconBabyCarriage,
  // new in the web app
  fuel: IconGasStation, health: IconHeart, vacation: IconBeach, clothes: IconShirt, bills: IconReceipt, bike: IconBike,
  swimming: IconSwimming, tv: IconDeviceTv, books: IconBook, wallet: IconWallet, investments: IconChartLine, cash: IconCash, food: IconPizza,
};

export const iconFor = (key?: string): Ico => (key && CATEGORY_ICONS[key]) || IconCategory;

/** 8 calm tints: soft background, dark icon of the same hue, mid tone for charts. */
export const TINTS = [
  { id: "sage", bg: "#e4efe8", fg: "#2c5a46", solid: "#5f9c7f" },
  { id: "teal", bg: "#dff2ee", fg: "#0f6e56", solid: "#3fae93" },
  { id: "blue", bg: "#e6f1fb", fg: "#185fa5", solid: "#5b9bd8" },
  { id: "violet", bg: "#eeedfe", fg: "#534ab7", solid: "#8d86e0" },
  { id: "pink", bg: "#fbeaf0", fg: "#993556", solid: "#d97a9c" },
  { id: "coral", bg: "#faece7", fg: "#993c1d", solid: "#e0845f" },
  { id: "amber", bg: "#faeeda", fg: "#854f0b", solid: "#d9a14a" },
  { id: "stone", bg: "#efece6", fg: "#5a5246", solid: "#a69c8c" },
] as const;
export type Tint = (typeof TINTS)[number];

const hexToRgb = (h: string) => { const n = parseInt(h.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const; };
function hue(hex: string): { h: number; s: number } {
  const [r, g, b] = hexToRgb(hex).map((x) => x / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return { h: 0, s: 0 };
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(max + min - 1)) };
}

/** Stored colour → palette tint. Exact palette colours map to themselves; old pastels to the nearest hue. */
export function tintFor(color?: string): Tint {
  if (!color) return TINTS[7];
  const c = color.toLowerCase();
  const exact = TINTS.find((t) => t.solid === c || t.fg === c || t.bg === c);
  if (exact) return exact;
  const { h, s } = hue(c);
  if (s < 0.15) return TINTS[7];
  const hues: [Tint, number][] = [[TINTS[0], 150], [TINTS[1], 170], [TINTS[2], 210], [TINTS[3], 275], [TINTS[4], 330], [TINTS[5], 15], [TINTS[6], 38]];
  let best = hues[0]!;
  for (const x of hues) {
    const dist = Math.min(Math.abs(h - x[1]), 360 - Math.abs(h - x[1]));
    const bestDist = Math.min(Math.abs(h - best[1]), 360 - Math.abs(h - best[1]));
    if (dist < bestDist) best = x;
  }
  // Light greens (#a5d6a7, #81c784, #c5e1a5) read as sage rather than teal.
  if (best[0].id === "teal" && h < 140) return TINTS[0];
  return best[0];
}

export function CategoryIcon({ icon, color, size = 36, className = "" }: { icon?: string; color?: string; size?: number; className?: string }) {
  const I = iconFor(icon);
  const t = tintFor(color);
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center ${className}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), background: t.bg, color: t.fg }}>
      <I size={Math.round(size * 0.55)} stroke={1.8} />
    </span>
  );
}
