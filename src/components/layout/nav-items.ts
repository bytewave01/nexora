import {
  LayoutGrid,
  Wallet,
  ArrowLeftRight,
  QrCode,
  Sparkles,
  User,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
}

/**
 * Exact 6 primary sections required for NEXORA.
 */
export const NEXORA_NAV_ITEMS: NavItem[] = [
  {
    label: "Home",
    href: "/dashboard",
    icon: LayoutGrid,
    description: "Dashboard, overview & live QMS pulse",
  },
  {
    label: "Wallet",
    href: "/wallet",
    icon: Wallet,
    description: "Balances, send, receive & history",
  },
  {
    label: "DeFi",
    href: "/defi",
    icon: ArrowLeftRight,
    description: "Swap, liquidity & verified protocols",
  },
  {
    label: "Payments",
    href: "/payments",
    icon: QrCode,
    description: "QR pay, links, requests & splits",
  },
  {
    label: "AI Hub",
    href: "/ai-hub",
    icon: Sparkles,
    description: "Assistant, explorer & dev tools",
  },
  {
    label: "Profile",
    href: "/profile",
    icon: User,
    description: "Wallet auth, username & preferences",
  },
];
