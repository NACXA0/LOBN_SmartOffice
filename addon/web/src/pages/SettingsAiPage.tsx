import { useCallback, useEffect, useState } from "react";
import * as Switch from "@radix-ui/react-switch";
import { Brain, Save } from "lucide-react";
import { api, type AiStatus } from "@/api/client";
import { useToast } from "@/components/ui/Toast";

export function SettingsAiPage() {
  const toast = useToast();
  const [st, setSt] = useState<AiStatus | null>(null);
  const [form, setForm] = useState({
    enabled: true,
    base_url: "",
    api_key: "",
    model: "gpt-4o-mini",
    per_minute: 6,
    per_day: 200,
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await api.aiSettings();
      setSt(s);
      setForm({
        enabled: s.enabled !== false,
        base_url: s.base_url || "",
        api_key: "",
        model: s.model || "gpt-4o-mini",
        per_minute: s.per_minute || 6,
        per_day: s.per_day || 200,
      });
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setBusy(true);
    try {
      // api_key 空=不改；填 "-" 清空（见后端 put_ai_settings）
      const body: Record<string, unknown> = {
        enabled: form.enabled,
        base_url: form.base_url.trim(),
        model: form.model.trim(),
        per_minute: Number(form.per_minute),
        per_day: Number(form.per_day),
      };
      if (form.api_key.trim()) body.api_key = form.api_key.trim();
      const s = await api.putAiSettings(body);
      setSt(s);
      setForm((f) => ({ ...f, api_key: "" }));
      toast.push("已保存");
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>AI</h1>
        <button type="button" className="btn primary" disabled={busy} onClick={save} title="保存">
          <Save size={16} />
          <span className="btn-label">保存</span>
        </button>
      </div>

      <div className="settings-grid">
        <section className="card soft">
          <h3 className="card-title">
            <Brain size={16} /> 连接
            <span className={`status-dot ${st?.configured ? "ok" : ""}`} title={st?.configured ? "就绪" : "未就绪"} />
          </h3>
          <div className="field-row">
            <span>启用</span>
            <Switch.Root
              className="switch"
              checked={form.enabled}
              onCheckedChange={(v) => setForm({ ...form, enabled: v })}
              aria-label="启用 AI"
            >
              <Switch.Thumb className="switch-thumb" />
            </Switch.Root>
          </div>
          <label className="field">地址</label>
          <input
            className="input"
            value={form.base_url}
            onChange={(e) => setForm({ ...form, base_url: e.target.value })}
            placeholder="https://…"
          />
          <label className="field">密钥</label>
          <input
            className="input"
            type="password"
            value={form.api_key}
            onChange={(e) => setForm({ ...form, api_key: e.target.value })}
            placeholder={st?.has_api_key ? "••••••••" : ""}
            autoComplete="off"
          />
          <label className="field">模型</label>
          <input
            className="input"
            value={form.model}
            onChange={(e) => setForm({ ...form, model: e.target.value })}
          />
        </section>

        <section className="card soft">
          <h3 className="card-title">额度</h3>
          <label className="field">每分钟</label>
          <input
            className="input"
            type="number"
            min={0.5}
            max={120}
            step={0.5}
            value={form.per_minute}
            onChange={(e) => setForm({ ...form, per_minute: Number(e.target.value) })}
          />
          <label className="field">每日</label>
          <input
            className="input"
            type="number"
            min={1}
            max={10000}
            value={form.per_day}
            onChange={(e) => setForm({ ...form, per_day: Number(e.target.value) })}
          />
        </section>
      </div>
    </div>
  );
}
