import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { type ColumnDef } from "@tanstack/react-table";
import { MonitorSmartphone, Plus, RefreshCw } from "lucide-react";
import { api, type SceneDevice, type SceneSummary } from "@/api/client";
import { DataTable } from "@/components/ui/DataTable";
import { Drawer, DrawerSection } from "@/components/ui/Drawer";
import { useToast } from "@/components/ui/Toast";
import { throttle } from "@/lib/debounce";

function fmtTime(ts?: number | null) {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString("zh-CN", { hour12: false });
}

export function ScenesPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [items, setItems] = useState<SceneSummary[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.listScenes();
      setItems(r.items || []);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>场景</h1>
          <p>通用注册表上的透镜 · 教室专有设备在此监控（非 ESPHome）</p>
        </div>
        <button type="button" className="btn ghost" onClick={load} disabled={loading}>
          <RefreshCw size={16} /> 刷新
        </button>
      </div>

      {items.length === 0 ? (
        <p className="muted">{loading ? "加载中…" : "暂无场景 — API 可 POST /api/scenes 绑定空间"}</p>
      ) : (
        <div className="card-list">
          {items.map((sc) => (
            <button
              key={sc.id}
              type="button"
              className="space-card"
              onClick={() => navigate(`/scenes/${sc.id}`)}
            >
              <div className="space-card-body">
                <div className="space-card-title">{sc.name || sc.id}</div>
                <div className="muted">
                  {sc.kind} · {sc.space_ids?.length || 0} 空间 · {sc.enabled ? "启用" : "停用"}
                  {sc.adapter ? ` · 适配器 ${sc.adapter}` : ""}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function SceneDetailPage() {
  const { sceneId = "" } = useParams();
  const toast = useToast();
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [devices, setDevices] = useState<SceneDevice[]>([]);
  const [selected, setSelected] = useState<SceneDevice | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ id: "", name: "", kind: "panel", space_id: "" });

  const load = useCallback(async () => {
    if (!sceneId) return;
    try {
      const [sc, dev] = await Promise.all([
        api.sceneDetail(sceneId),
        api.listDevices({ scene_id: sceneId }),
      ]);
      setDetail(sc);
      setDevices(dev.items || []);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }, [sceneId, toast]);

  useEffect(() => {
    load();
    const tick = throttle(() => {
      void load();
    }, 15000);
    const t = window.setInterval(tick, 15000);
    return () => window.clearInterval(t);
  }, [load]);

  const columns = useMemo<ColumnDef<SceneDevice, unknown>[]>(
    () => [
      {
        id: "name",
        accessorKey: "name",
        header: "设备",
        size: 140,
        cell: ({ row }) => (
          <span className="strong">
            <MonitorSmartphone size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            {row.original.name || row.original.id}
          </span>
        ),
      },
      { id: "kind", accessorKey: "kind", header: "类型", size: 90 },
      {
        id: "online",
        accessorKey: "online",
        header: "在线",
        size: 72,
        cell: ({ row }) => (
          <span className={row.original.online ? "dec grant" : "dec drop"}>
            {row.original.online ? "在线" : "离线"}
          </span>
        ),
      },
      {
        id: "status",
        header: "状态摘要",
        size: 200,
        accessorFn: (d) => JSON.stringify(d.status || {}),
        cell: ({ row }) => {
          const s = row.original.status || {};
          const bits = [s.app, s.version, s.wifi, s.error].filter(Boolean).map(String);
          return <span className="muted mono">{bits.join(" · ") || "—"}</span>;
        },
      },
      {
        id: "last_seen_at",
        accessorKey: "last_seen_at",
        header: "心跳",
        size: 150,
        cell: ({ row }) => <span className="muted">{fmtTime(row.original.last_seen_at)}</span>,
      },
    ],
    [],
  );

  async function registerDevice() {
    if (!form.id.trim()) {
      toast.push("需要设备 ID");
      return;
    }
    try {
      await api.upsertDevice({
        id: form.id.trim(),
        scene_id: sceneId,
        space_id: form.space_id,
        name: form.name.trim() || form.id.trim(),
        kind: form.kind,
        protocol: "mqtt",
      });
      toast.push("已登记");
      setCreating(false);
      setForm({ id: "", name: "", kind: "panel", space_id: "" });
      load();
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }

  const spaces = ((detail?.spaces as { id: string; name?: string }[]) || []);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="crumb">
            <Link to="/scenes" className="linkish">
              场景
            </Link>
            <span className="muted"> / </span>
          </p>
          <h1>{String(detail?.name || sceneId)}</h1>
          <p>
            教室专有智能设备状态（屏/控制器）· MQTT{" "}
            <span className="mono">classroom/{sceneId}/device/&lt;id&gt;/state</span>
          </p>
        </div>
        <button type="button" className="btn primary" onClick={() => setCreating(true)}>
          <Plus size={16} /> 登记设备
        </button>
      </div>

      {spaces.length > 0 ? (
        <div className="chip-row" style={{ marginBottom: 12 }}>
          {spaces.map((s) => (
            <Link key={s.id} className="pill" to={`/spaces/${s.id}`}>
              {s.name || s.id}
            </Link>
          ))}
        </div>
      ) : null}

      <DataTable
        data={devices}
        columns={columns}
        storageKey={`scene-devices-${sceneId}`}
        searchPlaceholder="设备名 / ID"
        getRowId={(d) => d.id}
        onRowClick={setSelected}
        empty="暂无设备 — 消防教室屏等非 ESPHome 设备在此登记并收心跳"
        toolbarRight={
          <button type="button" className="btn ghost" onClick={load}>
            <RefreshCw size={15} /> 刷新
          </button>
        }
      />

      <Drawer
        open={!!selected}
        onOpenChange={(o) => !o && setSelected(null)}
        title={selected?.name || selected?.id || "设备"}
        subtitle={selected ? <span className="mono">{selected.id}</span> : undefined}
        wide
        footer={
          selected ? (
            <button
              type="button"
              className="btn danger"
              onClick={async () => {
                await api.deleteDevice(selected.id);
                setSelected(null);
                load();
              }}
            >
              删除登记
            </button>
          ) : null
        }
      >
        {selected ? (
          <>
            <DrawerSection title="连接">
              <dl className="drawer-kv">
                <dt>在线</dt>
                <dd>{selected.online ? "是" : "否"}</dd>
                <dt>协议</dt>
                <dd className="mono">{selected.protocol}</dd>
                <dt>空间</dt>
                <dd className="mono">{selected.space_id || "—"}</dd>
                <dt>心跳</dt>
                <dd>{fmtTime(selected.last_seen_at)}</dd>
              </dl>
            </DrawerSection>
            <DrawerSection title="状态 JSON">
              <pre className="code-block">{JSON.stringify(selected.status || {}, null, 2)}</pre>
            </DrawerSection>
          </>
        ) : null}
      </Drawer>

      <Drawer
        open={creating}
        onOpenChange={setCreating}
        title="登记教室设备"
        footer={
          <>
            <button type="button" className="btn" onClick={() => setCreating(false)}>
              取消
            </button>
            <button type="button" className="btn primary" onClick={registerDevice}>
              保存
            </button>
          </>
        }
      >
        <DrawerSection title="非 ESPHome">
          <p className="note" style={{ marginTop: 0 }}>
            门控/RFID 仍走 HA·ESPHome；此处只登记教室智能屏等专有设备。
          </p>
          <label className="field">设备 ID</label>
          <input className="input" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} />
          <label className="field">名称</label>
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <label className="field">类型</label>
          <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="panel">智能屏</option>
            <option value="controller">控制器</option>
            <option value="sensor">传感</option>
            <option value="custom">自定义</option>
          </select>
          <label className="field">绑定空间</label>
          <select className="input" value={form.space_id} onChange={(e) => setForm({ ...form, space_id: e.target.value })}>
            <option value="">（场景级）</option>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name || s.id}
              </option>
            ))}
          </select>
        </DrawerSection>
      </Drawer>
    </div>
  );
}
