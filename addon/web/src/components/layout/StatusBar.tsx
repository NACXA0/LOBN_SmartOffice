import { useEffect, useState } from "react";
import { api, type Health } from "@/api/client";

export function StatusBar() {
  const [h, setH] = useState<Health | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const data = await api.health();
        if (alive) setH(data);
      } catch {
        if (alive) setH(null);
      }
    };
    load();
    const t = window.setInterval(load, 15000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  const ok = !!h?.ok;
  const mqttEnabled = !!h?.mqtt_enabled;
  const mqttConnected = h?.mqtt_connected !== false && mqttEnabled;
  const mqttLabel = !h
    ? "状态未知"
    : !mqttEnabled
      ? "未启用"
      : mqttConnected
        ? h.mqtt_host || "已连接"
        : `重连中 (${h.mqtt_host || "broker"})`;
  return (
    <footer className="statusbar">
      <span className="pill">
        <span className={`dot ${ok ? "ok" : "bad"}`} />
        {h ? (ok ? "服务就绪" : "服务降级") : "无法连接服务"}
      </span>
      <span className="pill">
        <span className={`dot ${mqttConnected ? "ok" : mqttEnabled ? "warn" : "muted"}`} />
        MQTT {mqttLabel}
      </span>
      <span className="pill">
        <span className={`dot ${h?.cloud_configured ? "ok" : "muted"}`} />
        云端 {h?.cloud_configured ? "已配置" : "未配置"}
      </span>
      <span className="pill">
        <span className={`dot ${h?.ai_configured ? "ok" : "muted"}`} />
        AI {h?.ai_configured ? "已配置" : "未配置"}
      </span>
      <span className="pill">模型 {h?.model_version || "—"}</span>
      {h?.disk_full ? (
        <span className="pill">
          <span className="dot warn" />
          磁盘已满
        </span>
      ) : null}
    </footer>
  );
}
