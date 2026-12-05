import type { SceneDevice } from "@/api/client";

/** graph = 拓扑图（发散画布）；list = 只读列表 */
export type TopoView = "graph" | "list";

export type TopoCategory = "all" | "terminal" | "climate" | "access" | "presence" | "cctv";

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

/** 现场当前可登记：DHT / 门磁 / 人体红外。其余 kind 仍兼容显示与保存。 */
export const PALETTE_GROUPS: { id: TopoCategory; label: string; kinds: string[] }[] = [
  { id: "climate", label: "气候", kinds: ["climate"] },
  { id: "access", label: "门禁", kinds: ["contact"] },
  { id: "presence", label: "存在", kinds: ["pir"] },
];

export const REGISTER_KINDS = ["climate", "contact", "pir"] as const;

export const BOARD_PRESETS = [
  {
    id: "esp32-s3-w5500",
    label: "ESP32-S3 + W5500",
    board: "esp32-s3",
    net: "w5500",
    note: "教室门口现用：SPI 外挂 W5500 以太网",
  },
  {
    id: "esp32-eth",
    label: "ESP32-ETH",
    board: "esp32-eth",
    net: "eth",
    note: "板载以太网 PHY（预留）",
  },
  {
    id: "esp32-c3",
    label: "ESP32-C3",
    board: "esp32-c3",
    net: "wifi",
    note: "Wi-Fi 为主（预留）",
  },
] as const;

export const PRESET_CLASSROOM_S3 = {
  id: "classroom_s3",
  label: "教室 S3：门磁 GPIO5，温湿度 GPIO6，人体红外可手填",
  pins: { contact: "GPIO5", dht: "GPIO6", pir: "GPIO7" },
};

/** ESP 机柜脚位说明（展示用，与 classroom_node 对齐） */
export const ESP_WIRING = {
  gpio: [
    { pin: "GPIO4", role: "relay", label: "门控继电器（可选）", note: "开锁脉冲输出" },
    { pin: "GPIO5", role: "contact", label: "门磁", note: "开/关反馈" },
    { pin: "GPIO6", role: "dht", label: "DHT11 温湿度", note: "单总线数据" },
    { pin: "GPIO7", role: "pir", label: "人体红外", note: "数字电平，可改" },
  ],
  w5500: [
    { pin: "GPIO10", label: "MOSI" },
    { pin: "GPIO11", label: "MISO" },
    { pin: "GPIO12", label: "SCLK" },
    { pin: "GPIO13", label: "CS" },
    { pin: "GPIO14", label: "RST（可选）" },
  ],
  power: [
    { pin: "5V / VIN", label: "供电" },
    { pin: "GND", label: "共地" },
  ],
} as const;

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
  const v = pins.dht || pins.relay || pins.contact || pins.gpio || pins.pir || "";
  return v || "未指定引脚";
}

export function boardLabel(config?: Record<string, unknown>): string {
  const board = String(config?.board || "esp32-s3");
  const net = String(config?.net || (board === "esp32-s3" ? "w5500" : ""));
  const hit = BOARD_PRESETS.find((b) => b.board === board || b.id === `${board}-${net}`);
  if (hit) return hit.label;
  if (net === "w5500") return `${board.toUpperCase()} + W5500`;
  return board.toUpperCase();
}
