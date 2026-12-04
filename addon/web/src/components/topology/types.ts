import type { SceneDevice } from "@/api/client";

export type TopoView = "rack" | "tree" | "list";

export type TopoCategory =
  | "all"
  | "terminal"
  | "climate"
  | "access"
  | "presence"
  | "identity"
  | "input"
  | "cctv";

export type DraftDevice = SceneDevice & {
  host_id?: string;
  config?: Record<string, unknown>;
  quality?: string;
};

export const KIND_LABEL: Record<string, string> = {
  esp: "ESP32",
  controller: "ESP32",
  climate: "温湿度",
  sensor: "温湿度",
  relay: "门控",
  door: "门控",
  contact: "门磁",
  pir: "人体红外",
  rfid: "读卡",
  button: "按钮",
  camera: "智能监控",
  channel: "通道",
  panel: "智能屏",
  custom: "自定义",
};

export const PALETTE_GROUPS: { id: TopoCategory; label: string; kinds: string[] }[] = [
  { id: "climate", label: "气候", kinds: ["climate"] },
  { id: "access", label: "门禁", kinds: ["relay", "contact"] },
  { id: "presence", label: "存在", kinds: ["pir"] },
  { id: "identity", label: "身份", kinds: ["rfid"] },
  { id: "input", label: "输入", kinds: ["button"] },
];

export const PRESET_CLASSROOM_S3 = {
  id: "classroom_s3",
  label: "教室 S3：继电器 GPIO4，门磁 GPIO5，温湿度 GPIO6",
  pins: { relay: "GPIO4", contact: "GPIO5", dht: "GPIO6" },
};

export function isHost(kind: string) {
  return kind === "esp" || kind === "controller";
}

export function isCamera(kind: string) {
  return kind === "camera";
}

export function isIo(kind: string) {
  return ["climate", "sensor", "relay", "door", "contact", "pir", "rfid", "button", "custom"].includes(kind);
}

export function isChannel(kind: string) {
  return kind === "channel";
}

export function categoryOf(d: DraftDevice): TopoCategory {
  const k = d.kind;
  if (isHost(k) || isCamera(k) || k === "panel") return "terminal";
  if (k === "climate" || k === "sensor") return "climate";
  if (k === "relay" || k === "door" || k === "contact") return "access";
  if (k === "pir") return "presence";
  if (k === "rfid") return "identity";
  if (k === "button") return "input";
  if (k === "channel" || isCamera(k)) return "cctv";
  return "all";
}

export function pinSummary(d: DraftDevice): string {
  if (isChannel(d.kind)) {
    const ch = String((d.config as { channel?: string })?.channel || "通道");
    return ch;
  }
  if (d.kind === "rfid") return "RS485";
  const pins = ((d.config as { pins?: Record<string, string> })?.pins || {}) as Record<string, string>;
  const v = pins.dht || pins.relay || pins.contact || pins.gpio || "";
  return v || "未指定引脚";
}
