import {
  ChartNoAxesCombined,
  History,
  Telescope,
  type LucideIcon,
} from "lucide-react";

export interface NavigationItem {
  label: string;
  title: string;
  to: string;
  icon: LucideIcon;
  barIcon?: LucideIcon;
}

export const PRIMARY_NAV: NavigationItem[] = [
  {
    label: "Observatory",
    title: "Live Observatory",
    to: "/",
    icon: Telescope,
  },
  {
    label: "Benchmarks",
    title: "Benchmarks & Ablations",
    to: "/benchmarks",
    icon: ChartNoAxesCombined,
  },
  {
    label: "History",
    title: "Triage History",
    to: "/history",
    icon: History,
  },
];

export function isActive(to: string, pathname: string): boolean {
  if (to === "/") return pathname === "/";

  return pathname === to || pathname.startsWith(`${to}/`);
}

export function getCurrentView(pathname: string): NavigationItem {
  return (
    PRIMARY_NAV.find((item) => isActive(item.to, pathname)) ??
    PRIMARY_NAV[0]
  );
}