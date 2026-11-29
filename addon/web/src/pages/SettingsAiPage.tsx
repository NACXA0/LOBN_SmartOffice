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
      toast.push(s.configured ? "AI 已启用并保存" : "已保存（未配置 base_url 时助理走本地摘要）");
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>AI 设置</h1>
          <p>SmartOffice 智能层：解释画面 / 转写 / 助理 — 不进开门热路径</p>
        </div>
        <button type="button" className="btn primary" disabled={busy} onClick={save}>
          <Save size={16} /> 保存
        </button>
      </div>

      <div className="settings-grid">
        <section className="card soft">
          <h3 className="card-title">
            <Brain size={16} /> 连接
          </h3>
          <p className="note">兼容 OpenAI Chat Completions；密钥只存在店内 `/data`，不回写 HA options。</p>
          <div className="field-row">
            <span>启用</span>
            <Switch.Root
              className="switch"
              checked={form.enabled}
              onCheckedChange={(v) => setForm({ ...form, enabled: v })}
            >
              <Switch.Thumb className="switch-thumb" />
            </Switch.Root>
          </div>
          <label className="field">Base URL</label>
          <input
            className="input"
            value={form.base_url}
            onChange={(e) => setForm({ ...form, base_url: e.target.value })}
            placeholder="https://api.openai.com/v1"
          />
          <label className="field">API Key {st?.has_api_key ? "（已配置，留空不改；填 - 清空）" : ""}</label>
          <input
            className="input"
            type="password"
            value={form.api_key}
            onChange={(e) => setForm({ ...form, api_key: e.target.value })}
            placeholder={st?.has_api_key ? "••••••••" : "sk-…"}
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
          <h3 className="card-title">限流</h3>
          <p className="note">双层令牌桶 + 会话上限，防止刷 VLM / 转写拖垮外网额度。</p>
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
          <dl className="drawer-kv" style={{ marginTop: 16 }}>
            <dt>状态</dt>
            <dd>{st?.configured ? "已就绪" : "未配置 / 已关闭"}</dd>
            <dt>当前模型</dt>
            <dd className="mono">{st?.model || "—"}</dd>
          </dl>
        </section>
      </div>
    </div>
  );
}
