import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { type ColumnDef } from "@tanstack/react-table";
import { Flame, MonitorSmartphone, Plus, Trash2 } from "lucide-react";
import { api, type SceneDevice, type SceneSummary } from "@/api/client";
import { DataTable } from "@/components/ui/DataTable";
import { Drawer, DrawerSection } from "@/components/ui/Drawer";
import { PagePulse } from "@/components/ui/PagePulse";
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
        <h1>消防教室</h1>
      </div>

      {items.length === 0 ? (
        <div className="dt-empty page-empty">
          <Flame size={32} strokeWidth={1.5} />
          <span>
            {loading
              ? "加载中…"
              : "暂无消防教室场景。可在配置中绑定场景与空间后在此查看设备拓扑。"}
          </span>
        </div>
      ) : (
        <div className="card-list">
          {items.map((sc) => (
            <button
              key={sc.id}
              type="button"
              className="space-card"
              onClick={() => navigate(`/scenes/${sc.id}`)}
            >
              <div className="space-card-ico">
                <Flame size={20} />
              </div>
              <div className="space-card-body">
                <div className="space-card-title">{sc.name || sc.id}</div>
                <div className="muted">
                  {(sc.space_ids?.length || 0)} 空间
                  {sc.enabled ? "" : " · 停用"}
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
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ id: "", name: "", kind: "panel", space_id: "" });

  const load = useCallback(async () => {
    if (!sceneId) return;
    setLoading(true);
    try {
      const [sc, dev] = await Promise.all([
        api.sceneDetail(sceneId),
        api.listDevices({ scene_id: sceneId }),
      ]);
      setDetail(sc);
      setDevices(dev.items || []);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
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

  const onlineN = devices.filter((d) => d.online).length;
  const offlineN = devices.length - onlineN;

  const columns = useMemo<ColumnDef<SceneDevice, unknown>[]>(
    () => [
      {
        id: "name",
        accessorKey: "name",
        header: "设备",
        size: 160,
        enableSorting: true,
        cell: ({ row }) => (
          <span className="strong">
            <MonitorSmartphone size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            {row.original.name || row.original.id}
          </span>
        ),
      },
      { id: "kind", accessorKey: "kind", header: "类型", size: 100, enableSorting: true },
      {
        id: "online",
        accessorKey: "online",
        header: "状态",
        size: 90,
        enableSorting: true,
        cell: ({ row }) => (
          <span className={row.original.online ? "dec grant" : "dec drop"}>
            {row.original.online ? "在线" : "离线"}
          </span>
        ),
      },
      {
        id: "status",
        header: "摘要",
        size: 200,
        enableSorting: false,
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
        size: 160,
        enableSorting: true,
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

  const spaces = (detail?.spaces as { id: string; name?: string }[]) || [];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="crumb">
            <Link to="/scenes" className="linkish">
              消防教室
            </Link>
            <span className="muted"> / </span>
          </p>
          <h1>{String(detail?.name || sceneId)}</h1>
        </div>
        <button type="button" className="btn primary" onClick={() => setCreating(true)} title="登记设备">
          <Plus size={16} />
          <span className="btn-label">设备</span>
        </button>
      </div>

      <PagePulse
        storageKey={`scene-${sceneId}`}
        metrics={[
          { id: "all", label: "设备", value: devices.length },
          { id: "on", label: "在线", value: onlineN, tone: "ok" },
          {
            id: "off",
            label: "离线",
            value: offlineN,
            tone: offlineN > 0 ? "warn" : "muted",
          },
          { id: "spaces", label: "空间", value: spaces.length },
        ]}
      >
        {spaces.length > 0 ? (
          <div className="chip-row">
            {spaces.map((s) => (
              <Link key={s.id} className="pill" to={`/spaces/${s.id}`}>
                {s.name || s.id}
              </Link>
            ))}
          </div>
        ) : null}
      </PagePulse>

      <section className="topo" aria-label="设备拓扑">
        <div className="topo-head">
          <h2>设备拓扑</h2>
          <span className="muted">
            {onlineN}/{devices.length} 在线 · 点击设备可设置
          </span>
        </div>
        {devices.length === 0 && spaces.length === 0 ? (
          <div className="dt-empty" style={{ minHeight: 120 }}>
            <MonitorSmartphone size={28} strokeWidth={1.5} />
            <span>尚未登记设备。登记后将按空间分组展示拓扑。</span>
          </div>
        ) : (
          <div className="topo-root">
            {(spaces.length > 0
              ? [
                  ...spaces.map((s) => ({
                    key: s.id,
                    title: s.name || s.id,
                    spaceId: s.id,
                    list: devices.filter((d) => d.space_id === s.id),
                  })),
                  {
                    key: "_unassigned",
                    title: "未绑定空间",
                    spaceId: "",
                    list: devices.filter(
                      (d) => !d.space_id || !spaces.some((s) => s.id === d.space_id),
                    ),
                  },
                ].filter((n) => n.key !== "_unassigned" || n.list.length > 0)
              : [
                  {
                    key: "_all",
                    title: "场景设备",
                    spaceId: "",
                    list: devices,
                  },
                ]
            ).map((node) => (
              <div key={node.key} className="topo-node">
                <div className="topo-node-title">
                  <span>{node.title}</span>
                  <span className="muted">{node.list.length}</span>
                </div>
                {node.spaceId ? (
                  <div className="topo-node-meta">
                    <Link className="linkish" to={`/spaces/${node.spaceId}`}>
                      打开空间
                    </Link>
                  </div>
                ) : null}
                <div className="topo-devices">
                  {node.list.length === 0 ? (
                    <span className="muted">暂无设备</span>
                  ) : (
                    node.list.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        className="topo-device"
                        onClick={() => setSelected(d)}
                      >
                        <span className="name">{d.name || d.id}</span>
                        <span className={d.online ? "dec grant" : "dec drop"}>
                          {d.online ? "在线" : "离线"}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <DataTable
        data={devices}
        columns={columns}
        storageKey={`scene-devices-${sceneId}`}
        searchPlaceholder="设备"
        getRowId={(d) => d.id}
        onRowClick={setSelected}
        loading={loading}
        onRefresh={load}
        refreshing={loading}
        empty={
          <>
            暂无设备
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={15} /> 登记设备
            </button>
          </>
        }
        rowActions={(d) => (
          <button
            type="button"
            className="btn icon ghost"
            title="删除"
            aria-label="删除"
            onClick={async () => {
              await api.deleteDevice(d.id);
              load();
            }}
          >
            <Trash2 size={15} />
          </button>
        )}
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
              className="btn icon danger"
              title="删除"
              aria-label="删除"
              onClick={async () => {
                await api.deleteDevice(selected.id);
                setSelected(null);
                load();
              }}
            >
              <Trash2 size={16} />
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
                <dt>心跳</dt>
                <dd>{fmtTime(selected.last_seen_at)}</dd>
              </dl>
            </DrawerSection>
            <DrawerSection title="设置">
              <label className="field">名称</label>
              <input
                className="input"
                value={selected.name}
                onChange={(e) => setSelected({ ...selected, name: e.target.value })}
              />
              <label className="field">类型</label>
              <div className="choice-chips">
                {[
                  { value: "panel", label: "智能屏" },
                  { value: "controller", label: "控制器" },
                  { value: "sensor", label: "传感" },
                  { value: "custom", label: "自定义" },
                ].map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    className={`choice-chip${selected.kind === o.value ? " active" : ""}`}
                    onClick={() => setSelected({ ...selected, kind: o.value })}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <label className="field">空间</label>
              <div className="choice-chips">
                <button
                  type="button"
                  className={`choice-chip${!selected.space_id ? " active" : ""}`}
                  onClick={() => setSelected({ ...selected, space_id: "" })}
                >
                  未绑定
                </button>
                {spaces.slice(0, 7).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`choice-chip${selected.space_id === s.id ? " active" : ""}`}
                    onClick={() => setSelected({ ...selected, space_id: s.id })}
                  >
                    {s.name || s.id}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn primary"
                style={{ marginTop: 12 }}
                onClick={async () => {
                  try {
                    await api.upsertDevice({
                      id: selected.id,
                      scene_id: sceneId,
                      space_id: selected.space_id,
                      name: selected.name,
                      kind: selected.kind,
                      protocol: selected.protocol || "mqtt",
                    });
                    toast.push("已保存设备设置");
                    load();
                  } catch (e) {
                    toast.push(String(e instanceof Error ? e.message : e));
                  }
                }}
              >
                保存设置
              </button>
            </DrawerSection>
            <DrawerSection title="状态">
              <pre className="code-block">{JSON.stringify(selected.status || {}, null, 2)}</pre>
            </DrawerSection>
          </>
        ) : null}
      </Drawer>

      <Drawer
        open={creating}
        onOpenChange={setCreating}
        title="登记设备"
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
        {/* 智能屏等非 ESPHome 设备；门控仍走 HA */}
        <DrawerSection title="设备">
          <label className="field">ID</label>
          <input className="input" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} />
          <label className="field">名称</label>
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <label className="field">类型</label>
          <div className="choice-chips">
            {[
              { value: "panel", label: "智能屏" },
              { value: "controller", label: "控制器" },
              { value: "sensor", label: "传感" },
              { value: "custom", label: "自定义" },
            ].map((o) => (
              <button
                key={o.value}
                type="button"
                className={`choice-chip${form.kind === o.value ? " active" : ""}`}
                onClick={() => setForm({ ...form, kind: o.value })}
              >
                {o.label}
              </button>
            ))}
          </div>
          <label className="field">空间</label>
          {/* ≤7：chip；>7 时仍用短列表按钮，避免原生 select */}
          <div className="choice-chips">
            <button
              type="button"
              className={`choice-chip${!form.space_id ? " active" : ""}`}
              onClick={() => setForm({ ...form, space_id: "" })}
            >
              全部
            </button>
            {spaces.slice(0, 7).map((s) => (
              <button
                key={s.id}
                type="button"
                className={`choice-chip${form.space_id === s.id ? " active" : ""}`}
                onClick={() => setForm({ ...form, space_id: s.id })}
              >
                {s.name || s.id}
              </button>
            ))}
          </div>
        </DrawerSection>
      </Drawer>
    </div>
  );
}
