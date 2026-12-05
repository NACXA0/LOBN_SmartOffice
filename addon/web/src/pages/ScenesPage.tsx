import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Flame, Plus } from "lucide-react";
import { api, type SceneDevice, type SceneSummary, type Space } from "@/api/client";
import { DeviceTopology, TOPO_POLL_MS } from "@/components/topology/DeviceTopology";
import { Drawer, DrawerSection } from "@/components/ui/Drawer";
import { PagePulse } from "@/components/ui/PagePulse";
import { useToast } from "@/components/ui/Toast";
import { throttle } from "@/lib/debounce";

export function ScenesPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [items, setItems] = useState<SceneSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ id: "", name: "" });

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

  async function createScene() {
    const id = form.id.trim() || form.name.trim();
    if (!id) {
      toast.push("需要场景 ID 或名称");
      return;
    }
    try {
      await api.upsertScene({
        id,
        name: form.name.trim() || id,
        kind: "fire_classroom",
        adapter: "local",
        space_ids: [],
        enabled: true,
      });
      toast.push("已创建场景");
      setCreating(false);
      setForm({ id: "", name: "" });
      navigate(`/scenes/${encodeURIComponent(id)}`);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }

  async function quickSetupFrontGate() {
    const id = "fire_classroom_front";
    try {
      const spaces = await api.listSpaces();
      const gate =
        (spaces.items || []).find((s) => s.id === "front_gate") ||
        (spaces.items || []).find((s) => s.kind === "door") ||
        (spaces.items || [])[0];
      if (!gate) {
        toast.push("请先创建门口空间");
        return;
      }
      await api.upsertScene({
        id,
        name: "消防教室 · 大门",
        kind: "fire_classroom",
        adapter: "local",
        space_ids: [gate.id],
        enabled: true,
      });
      const boot = await api.bootstrapScene(id, { space_id: gate.id });
      toast.push(`已接入 ${boot.devices?.length || 0} 台设备（门控 / DHT11 / 监控）`);
      navigate(`/scenes/${encodeURIComponent(id)}`);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>消防教室</h1>
        <div className="btn-row">
          <button type="button" className="btn" onClick={() => void quickSetupFrontGate()} title="一键接入">
            一键接入大门
          </button>
          <button type="button" className="btn primary" onClick={() => setCreating(true)} title="新建场景">
            <Plus size={16} />
            <span className="btn-label">场景</span>
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="dt-empty page-empty">
          <Flame size={32} strokeWidth={1.5} />
          <span>
            {loading
              ? "加载中…"
              : "暂无场景。可一键接入大门空间，登记门控 ESP、DHT11 与监控摄像头。"}
          </span>
          {!loading ? (
            <div className="btn-row">
              <button type="button" className="btn primary" onClick={() => void quickSetupFrontGate()}>
                一键接入大门
              </button>
              <button type="button" className="btn" onClick={() => setCreating(true)}>
                <Plus size={15} /> 创建场景
              </button>
            </div>
          ) : null}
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

      <Drawer
        open={creating}
        onOpenChange={setCreating}
        title="创建场景"
        footer={
          <>
            <button type="button" className="btn" onClick={() => setCreating(false)}>
              取消
            </button>
            <button type="button" className="btn primary" onClick={() => void createScene()}>
              创建
            </button>
          </>
        }
      >
        <DrawerSection title="基本信息">
          <label className="field">名称</label>
          <input
            className="input"
            value={form.name}
            placeholder="如：一楼消防教室"
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <label className="field">ID（可选，默认用名称）</label>
          <input
            className="input"
            value={form.id}
            placeholder="fire_classroom_1"
            onChange={(e) => setForm({ ...form, id: e.target.value })}
          />
        </DrawerSection>
      </Drawer>
    </div>
  );
}

export function SceneDetailPage() {
  const { sceneId = "" } = useParams();
  const toast = useToast();
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [devices, setDevices] = useState<SceneDevice[]>([]);
  const [allSpaces, setAllSpaces] = useState<Space[]>([]);
  const [binding, setBinding] = useState(false);
  const [bindIds, setBindIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [authBlocked, setAuthBlocked] = useState(false);
  const [loadError, setLoadError] = useState("");
  const authBlockedRef = useRef(false);
  authBlockedRef.current = authBlocked;

  const load = useCallback(
    async (force = false) => {
      if (!sceneId) return;
      if (authBlockedRef.current && !force) return;
      setLoading(true);
      try {
        const [sc, dev, sp] = await Promise.all([
          api.sceneDetail(sceneId),
          api.listDevices({ scene_id: sceneId }),
          api.listSpaces(),
        ]);
        setDetail(sc);
        setDevices(dev.items || []);
        setAllSpaces(sp.items || []);
        setBindIds((sc.space_ids as string[]) || []);
        setLoadError("");
        setAuthBlocked(false);
      } catch (e) {
        const msg = String(e instanceof Error ? e.message : e);
        setLoadError(msg);
        if (/ha_auth|未通过 HA 鉴权|未登录|401|unauthorized/i.test(msg)) {
          setAuthBlocked(true);
        }
        toast.push(msg);
      } finally {
        setLoading(false);
      }
    },
    [sceneId, toast],
  );

  useEffect(() => {
    void load(true);
  }, [load]);

  useEffect(() => {
    if (authBlocked) return;
    const tick = throttle(() => {
      void load();
    }, TOPO_POLL_MS);
    const t = window.setInterval(tick, TOPO_POLL_MS);
    return () => window.clearInterval(t);
  }, [load, authBlocked]);

  const onlineN = devices.filter((d) => d.online).length;
  const offlineN = devices.length - onlineN;

  async function saveSpaceBind() {
    try {
      await api.upsertScene({
        id: sceneId,
        name: String(detail?.name || sceneId),
        kind: String(detail?.kind || "fire_classroom"),
        adapter: String(detail?.adapter || "local"),
        space_ids: bindIds,
        enabled: detail?.enabled !== false,
      });
      toast.push("已绑定空间");
      setBinding(false);
      load();
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }

  const spaces = (detail?.spaces as { id: string; name?: string }[]) || [];
  const spaceIds = spaces.map((s) => s.id);

  return (
    <div className="page page-topo">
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
        <div className="btn-row">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setBindIds((detail?.space_ids as string[]) || []);
              setBinding(true);
            }}
            title="绑定空间"
          >
            绑定空间
          </button>
          <button
            type="button"
            className="btn"
            title="登记门控 ESP / DHT11 / 监控"
            disabled={loading}
            onClick={async () => {
              try {
                const boot = await api.bootstrapScene(sceneId);
                toast.push(`已登记 ${boot.devices?.length || 0} 台现场设备`);
                load();
              } catch (e) {
                toast.push(String(e instanceof Error ? e.message : e));
              }
            }}
          >
            接入 ESP/DHT
          </button>
        </div>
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
        ) : (
          <div className="chip-row">
            <button type="button" className="btn" onClick={() => setBinding(true)}>
              绑定空间以启用拓扑分组
            </button>
          </div>
        )}
      </PagePulse>

      {authBlocked || loadError ? (
        <div className="dt-empty" style={{ minHeight: 160, marginBottom: 12 }}>
          <span>{loadError || "鉴权失败"}</span>
          <div className="btn-row">
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setAuthBlocked(false);
                setLoadError("");
                void load(true);
              }}
            >
              重试加载
            </button>
          </div>
        </div>
      ) : null}

      <DeviceTopology
        sceneId={sceneId}
        sceneName={String(detail?.name || sceneId)}
        devices={devices}
        spaceIds={spaceIds}
        onReload={() => {
          setAuthBlocked(false);
          void load(true);
        }}
        pollMs={TOPO_POLL_MS}
      />

      <Drawer
        open={binding}
        onOpenChange={setBinding}
        title="绑定空间"
        subtitle="勾选后拓扑按空间分组；可随时调整"
        footer={
          <>
            <button type="button" className="btn" onClick={() => setBinding(false)}>
              取消
            </button>
            <button type="button" className="btn primary" onClick={() => void saveSpaceBind()}>
              保存绑定
            </button>
          </>
        }
      >
        <DrawerSection title="空间">
          {allSpaces.length === 0 ? (
            <p className="muted">
              暂无空间。请先到 <Link to="/spaces">空间</Link> 创建。
            </p>
          ) : (
            <div className="choice-chips" style={{ flexWrap: "wrap" }}>
              {allSpaces.map((s) => {
                const on = bindIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`choice-chip${on ? " active" : ""}`}
                    onClick={() =>
                      setBindIds((prev) => (on ? prev.filter((x) => x !== s.id) : [...prev, s.id]))
                    }
                  >
                    {s.name || s.id}
                  </button>
                );
              })}
            </div>
          )}
        </DrawerSection>
      </Drawer>
    </div>
  );
}
