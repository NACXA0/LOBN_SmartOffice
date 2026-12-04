import type { DraftDevice } from "./types";

function num(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).trim().toLowerCase();
  if (!s || s === "nan" || s === "null" || s === "unavailable") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** 模块上常显过程值（坏值不显示 nan）。 */
export function processValueText(d: DraftDevice): string {
  const st = d.status || {};
  const q = d.quality || st.quality;
  if (q === "bad") return "无读数";
  switch (d.kind) {
    case "climate":
    case "sensor": {
      const t = num(st.temperature ?? st.classroom_temperature);
      const h = num(st.humidity ?? st.classroom_humidity);
      if (t == null && h == null) return "无读数";
      const ts = t == null ? "—" : `${Math.round(t)}°C`;
      const hs = h == null ? "—" : `${Math.round(h)}%`;
      return `${ts} · ${hs}`;
    }
    case "relay":
    case "door":
      return st.door === "open" || st.value === "动作中" ? "动作中" : "就绪";
    case "contact": {
      const door = String(st.door ?? st.value ?? "").toLowerCase();
      if (door === "open") return "开";
      if (door === "closed" || door === "close") return "关";
      return q === "stale" ? "尚未上报" : "无读数";
    }
    case "pir": {
      const v = String(st.value ?? st.state ?? "").toLowerCase();
      if (v === "on" || v === "1" || v === "occupied" || v === "有人") return "有人";
      if (v === "off" || v === "0" || v === "clear" || v === "无人") return "无人";
      return "无读数";
    }
    case "rfid": {
      const tag = String(st.tag_id ?? st.value ?? "").trim();
      return tag && tag !== "无卡" ? `最近 ${tag}` : "无卡";
    }
    case "button": {
      const v = String(st.value ?? st.state ?? "").toLowerCase();
      if (v === "pressed" || v === "on" || v === "1" || v === "按下") return "按下";
      return "松开";
    }
    case "channel": {
      const ch = String((d.config as { channel?: string })?.channel || "");
      const v = st.value;
      if (ch === "preview") return v === "在线" || d.online ? "在线" : "无画面";
      if (ch === "face") return v != null && String(v) ? String(v) : "无";
      if (ch === "presence") {
        const n = num(v);
        return n == null ? "0 人" : `${Math.round(n)} 人`;
      }
      if (ch === "dwell") return String(v || "正常");
      if (ch === "leftover") return String(v || "正常");
      return v != null ? String(v) : "无读数";
    }
    case "camera":
      return d.online ? "在线" : "离线";
    case "esp":
    case "controller":
      return d.online ? "在线" : "尚未上报";
    case "panel":
      return d.online ? "在线" : "离线";
    default:
      return d.online ? "在线" : "—";
  }
}

export function relativeTime(ts?: number | null): string {
  if (!ts) return "尚未上报";
  const sec = Math.max(0, Math.floor(Date.now() / 1000 - ts));
  if (sec < 10) return "刚刚更新";
  if (sec < 60) return `${sec} 秒前`;
  if (sec < 3600) return `${Math.floor(sec / 60)} 分钟前`;
  return new Date(ts * 1000).toLocaleString("zh-CN", { hour12: false });
}
