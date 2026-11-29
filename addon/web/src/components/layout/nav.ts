import {
  LayoutDashboard,
  Users,
  Activity,
  MapPinned,
  Package,
  Brain,
  Layers,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type NavId = "overview" | "spaces" | "people" | "assets" | "audit" | "scenes" | "settings-ai";

export type NavItem = {
  id: NavId;
  label: string;
  path: string;
  icon: LucideIcon;
  group: "workbench" | "floor" | "scene";
  /** 移动底栏是否展示 */
  mobile?: boolean;
};

export const NAV_GROUPS: { id: "workbench" | "floor" | "scene"; label: string }[] = [
  { id: "workbench", label: "工作台" },
  { id: "floor", label: "通用" },
  { id: "scene", label: "场景" },
];

/** 总管：通用注册表 + 场景透镜 + AI 设置 */
export const NAV: NavItem[] = [
  { id: "overview", label: "总览", path: "/overview", icon: LayoutDashboard, group: "workbench", mobile: true },
  { id: "spaces", label: "空间", path: "/spaces", icon: MapPinned, group: "floor", mobile: true },
  { id: "people", label: "人员", path: "/people", icon: Users, group: "floor", mobile: true },
  { id: "assets", label: "资产", path: "/assets", icon: Package, group: "floor", mobile: false },
  { id: "audit", label: "记录", path: "/audit", icon: Activity, group: "floor", mobile: true },
  { id: "scenes", label: "教室", path: "/scenes", icon: Layers, group: "scene", mobile: true },
  { id: "settings-ai", label: "AI", path: "/settings/ai", icon: Brain, group: "workbench", mobile: false },
];
