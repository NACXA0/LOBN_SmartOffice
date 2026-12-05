import { isCamera, isChannel, isHost, isIo, type DraftDevice } from "./types";

export type Pt = { x: number; y: number };

export const LEAF_W = 168;
export const LEAF_H = 90;
export const HUB_PAD = 14;
export const HUB_HEADER = 70;
export const HUB_GAP = 12;
export const HUB_MIN_W = 360;
export const HUB_MIN_H = 220;
export const FABRIC_ID = "fabric:lan";
export const FABRIC_W = 200;
export const FABRIC_H = 96;

export type UplinkMedium = "w5500" | "eth" | "wifi" | "ip";

export function hubMetrics(kidCount: number) {
  const n = Math.max(kidCount, 0);
  const cols = n <= 1 ? 2 : n <= 4 ? 2 : 3;
  const rows = Math.max(1, Math.ceil(Math.max(n, 1) / cols));
  const gridW = cols * LEAF_W + (cols - 1) * HUB_GAP;
  const gridH = rows * LEAF_H + (rows - 1) * HUB_GAP;
  const width = Math.max(HUB_MIN_W, HUB_PAD * 2 + gridW);
  const height = Math.max(HUB_MIN_H, HUB_HEADER + HUB_PAD + gridH + HUB_PAD);
  return { cols, rows, width, height, gridW, gridH };
}

export function childSlot(index: number, cols: number): Pt {
  const col = index % cols;
  const row = Math.floor(index / cols);
  return {
    x: HUB_PAD + col * (LEAF_W + HUB_GAP),
    y: HUB_HEADER + HUB_PAD + row * (LEAF_H + HUB_GAP),
  };
}

/** 主机绝对坐标 + 子节点相对父节点坐标（无挂载边） */
export function layoutGraph(
  hosts: DraftDevice[],
  cameras: DraftDevice[],
  childrenOf: (id: string) => DraftDevice[],
  seed = 0,
): {
  hubPositions: Map<string, Pt>;
  childPositions: Map<string, Pt>;
  hubSizes: Map<string, { width: number; height: number }>;
  fabricPosition: Pt;
} {
  const hubPositions = new Map<string, Pt>();
  const childPositions = new Map<string, Pt>();
  const hubSizes = new Map<string, { width: number; height: number }>();

  const clusters = [
    ...hosts.map((h) => ({ hub: h, kids: childrenOf(h.id).filter((c) => isIo(c.kind)) })),
    ...cameras.map((c) => ({ hub: c, kids: childrenOf(c.id).filter((k) => isChannel(k.kind)) })),
  ];

  const nHub = Math.max(clusters.length, 1);
  const sizes = clusters.map((c) => hubMetrics(c.kids.length));
  const avgW = sizes.reduce((s, x) => s + x.width, 0) / nHub || HUB_MIN_W;
  const hubRing = 120 + nHub * (avgW * 0.42);
  const originX = 80 + avgW;
  const originY = 80 + (sizes[0]?.height || HUB_MIN_H) * 0.55;

  clusters.forEach((cluster, i) => {
    const m = sizes[i] || hubMetrics(0);
    hubSizes.set(cluster.hub.id, { width: m.width, height: m.height });

    let cx: number;
    let cy: number;
    if (nHub === 1) {
      cx = originX;
      cy = originY;
    } else if (nHub === 2) {
      cx = originX + (i === 0 ? 0 : m.width + 80);
      cy = originY + (i === 0 ? 0 : 40);
    } else {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / nHub + seed * 0.17;
      cx = originX + Math.cos(ang) * hubRing;
      cy = originY + Math.sin(ang) * hubRing * 0.75;
    }
    hubPositions.set(cluster.hub.id, { x: cx, y: cy });

    cluster.kids.forEach((kid, ki) => {
      const slot = childSlot(ki, m.cols);
      const wobble = ((ki * 13 + seed * 5) % 5) - 2;
      childPositions.set(kid.id, { x: slot.x + wobble, y: slot.y });
    });
  });

  const hubIds = clusters.map((c) => c.hub.id);
  for (let iter = 0; iter < 36; iter++) {
    for (let a = 0; a < hubIds.length; a++) {
      for (let b = a + 1; b < hubIds.length; b++) {
        const idA = hubIds[a];
        const idB = hubIds[b];
        const pa = hubPositions.get(idA)!;
        const pb = hubPositions.get(idB)!;
        const sa = hubSizes.get(idA)!;
        const sb = hubSizes.get(idB)!;
        const ax = pa.x + sa.width / 2;
        const ay = pa.y + sa.height / 2;
        const bx = pb.x + sb.width / 2;
        const by = pb.y + sb.height / 2;
        const dx = bx - ax;
        const dy = by - ay;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = (sa.width + sb.width) / 2 + 48;
        if (dist < minDist) {
          const push = ((minDist - dist) / dist) * 0.5;
          pa.x -= (dx * push) / 2;
          pa.y -= (dy * push) / 2;
          pb.x += (dx * push) / 2;
          pb.y += (dy * push) / 2;
        }
      }
    }
  }

  let maxX = 0;
  let midY = originY;
  if (hubIds.length) {
    let sumY = 0;
    let n = 0;
    for (const id of hubIds) {
      const p = hubPositions.get(id)!;
      const s = hubSizes.get(id)!;
      maxX = Math.max(maxX, p.x + s.width);
      sumY += p.y + s.height / 2;
      n += 1;
    }
    midY = sumY / n;
  }
  const fabricPosition: Pt = {
    x: maxX + 120,
    y: Math.max(40, midY - FABRIC_H / 2),
  };

  return { hubPositions, childPositions, hubSizes, fabricPosition };
}

export function uplinkMedium(d: DraftDevice): UplinkMedium {
  if (isCamera(d.kind) || d.kind === "panel") return "ip";
  const cfg = (d.config || {}) as { net?: string; board?: string };
  const net = String(cfg.net || "").toLowerCase();
  if (net === "w5500") return "w5500";
  if (net === "eth") return "eth";
  if (net === "wifi") return "wifi";
  const board = String(cfg.board || "").toLowerCase();
  if (board.includes("s3") || board.includes("eth")) return board.includes("eth") && !board.includes("s3") ? "eth" : "w5500";
  return "wifi";
}

export function uplinkLabel(medium: UplinkMedium): string {
  switch (medium) {
    case "w5500":
      return "W5500";
    case "eth":
      return "ETH";
    case "wifi":
      return "Wi-Fi";
    default:
      return "IP";
  }
}

export function isHubDevice(d: DraftDevice) {
  return isHost(d.kind) || isCamera(d.kind);
}
