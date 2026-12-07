// The icon names the daemon accepts on a news item (spec 49.5, `POST_ICONS`)
// and the picture the app draws for each. A name this app does not know
// (an older app with a newer daemon) gets the default.

import {
  Banknote,
  Bell,
  BookOpen,
  Calendar,
  ChartColumn,
  CircleCheck,
  Eye,
  FileText,
  Globe,
  HeartPulse,
  House,
  type LucideIcon,
  Mail,
  Package,
  Plane,
  Sparkles,
  Star,
  Target,
  TriangleAlert,
} from "lucide-react";

export const POST_ICON_DEFAULT = "spark";

const ICONS: Record<string, LucideIcon> = {
  spark: Sparkles,
  bell: Bell,
  calendar: Calendar,
  chart: ChartColumn,
  mail: Mail,
  money: Banknote,
  package: Package,
  travel: Plane,
  health: HeartPulse,
  book: BookOpen,
  check: CircleCheck,
  alert: TriangleAlert,
  star: Star,
  home: House,
  globe: Globe,
  file: FileText,
  eye: Eye,
  target: Target,
};

/** Every name the daemon accepts. */
export const POST_ICONS = Object.keys(ICONS);

/** The picture for `name`; the default's when the name is not known. */
export function postIcon(name: string): LucideIcon {
  return (Object.hasOwn(ICONS, name) ? ICONS[name] : undefined) ?? Sparkles;
}
