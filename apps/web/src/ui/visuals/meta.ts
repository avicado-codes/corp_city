import { BadgeCheck, BookOpenText, Calculator, Clapperboard, Globe, Headset, Megaphone, Palette, PenLine, Search, Truck, Users, type LucideIcon } from "lucide-react";

/** Icon per deliverable id (DELIVERABLES in packages/shared/src/roles.ts). */
export const DELIVERABLE_ICON: Record<string, LucideIcon> = {
  research: Search,
  pricing: Calculator,
  copy: PenLine,
  website: Globe,
  social: Megaphone,
  brand: Palette,
  ops: Truck,
  support: Headset,
  legal: BadgeCheck,
  onboarding: Users,
  plan_doc: BookOpenText,
  video: Clapperboard,
};
