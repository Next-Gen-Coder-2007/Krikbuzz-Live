import {
  LayoutDashboard,
  CalendarDays,
  Radio,
  CircleDot,
  Shield,
  Users,
  UserCog,
  MessageSquareWarning,
  BarChart3,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface AdminNavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { label: "Dashboard", to: "/admin", icon: LayoutDashboard, end: true },
  { label: "Matches", to: "/admin/matches", icon: CalendarDays },
  { label: "Live Match Control", to: "/admin/live-control", icon: Radio },
  { label: "Ball Simulator", to: "/admin/ball-simulator", icon: CircleDot },
  { label: "Teams", to: "/admin/teams", icon: Shield },
  { label: "Players", to: "/admin/players", icon: Users },
  { label: "Users", to: "/admin/users", icon: UserCog },
  { label: "Chat Moderation", to: "/admin/chat-moderation", icon: MessageSquareWarning },
  { label: "Analytics", to: "/admin/analytics", icon: BarChart3 },
  { label: "Settings", to: "/admin/settings", icon: Settings },
];
