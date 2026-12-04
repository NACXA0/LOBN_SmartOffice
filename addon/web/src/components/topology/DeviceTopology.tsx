import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { GripVertical, Plus, Redo2, Save, Undo2 } from "lucide-react";
import { api, type SceneDevice } from "@/api/client";
import { Drawer, DrawerSection } from "@/components/ui/Drawer";
import { useToast } from "@/components/ui/Toast";
import { processValueText, relativeTime } from "./processValue";
import {
  KIND_LABEL,
  PALETTE_GROUPS,
  PRESET_CLASSROOM_S3,
  categoryOf,
  isCamera,
  isChannel,
  isHost,
  isIo,
  pinSummary,
  type DraftDevice,
  type TopoCategory,
  type TopoView,
} from "./types";
import { useTopoDraft } from "./useTopoDraft";

type Props = {
  sceneId: string;
  sceneName: string;
  devices: SceneDevice[];
  spaceIds: string[];
  onReload: () => void;
};

function toDraft(d: SceneDevice): DraftDevice {
  return {
    ...d,
    host_id: (d as DraftDevice).host_id || "",
    config: (d as DraftDevice).config || {},
    quality: (d as DraftDevice).quality,
  };
}

function ModuleRow({
  d,
  dimmed,
  hit,
  highlighted,
  selected,
  onSelect,
}: {
  d: DraftDevice;
  dimmed?: boolean;
  hit?: boolean;
  highlighted?: boolean;
  selected?: boolean;
  onSelect: (d: DraftDevice) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `dev:${d.id}`,
    data: { deviceId: d.id },
    disabled: isHost(d.kind) || isCamera(d.kind) || isChannel(d.kind) || d.kind === "panel",
  });
  const draggable = isIo(d.kind);
  return (
    <div
      ref={setNodeRef}
      className={`topo-mod${dimmed ? " dim" : ""}${hit || highlighted ? " hit" : ""}${selected ? " sel" : ""}${isDragging ? " dragging" : ""}`}
      onClick={() => onSelect(d)}
    >
      {draggable ? (
        <button type="button" className="topo-grip" {...listeners} {...attributes} aria-label="拖动" title="拖动">
          <GripVertical size={14} />
        </button>
      ) : (
        <span className="topo-grip muted" />
      )}
      <span className="topo-kind">{KIND_LABEL[d.kind] || d.kind}</span>
      <span className="topo-mod-name">{d.name || d.id}</span>
      <span className="topo-pv">{processValueText(d)}</span>
      <span className="topo-pin">{pinSummary(d)}</span>
      <span className={`dot ${d.online ? "ok" : "muted"}`} title={d.online ? "在线" : "离线"} />
    </div>
  );
}

function EspRack({
  esp,
  children,
  childrenList,
  dimmed,
  hit,
  selected,
  onSelect,
}: {
  esp: DraftDevice;
  children: React.ReactNode;
  childrenList: DraftDevice[];
  dimmed?: boolean;
  hit?: boolean;
  selected?: boolean;
  onSelect: (d: DraftDevice) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `host:${esp.id}`, data: { hostId: esp.id, kind: esp.kind } });
  const pins = ((esp.config as { pins?: Record<string, string> })?.pins || PRESET_CLASSROOM_S3.pins) as Record<
    string,
    string
  >;
  const preset = String((esp.config as { preset?: string })?.preset || PRESET_CLASSROOM_S3.id);
  return (
    <section
      ref={setNodeRef}
      className={`topo-rack${isOver ? " over" : ""}${dimmed ? " dim" : ""}${hit ? " hit" : ""}${selected ? " sel" : ""}`}
    >
      <header className="topo-rack-head" onClick={() => onSelect(esp)}>
        <span className={`dot ${esp.online ? "ok" : "muted"}`} />
        <strong>{esp.name || esp.id}</strong>
        <span className="muted">ESP32</span>
      </header>
      <div className="topo-rack-meta muted">
        {String((esp.status as { room_id?: string })?.room_id || esp.space_id || "—")} ·{" "}
        {esp.online ? "在线" : "尚未上报"}
      </div>
      <div className="topo-slots">
        {childrenList.length === 0 ? <p className="topo-empty-slot">把左侧器件拖到这里。</p> : children}
      </div>
      <footer className="topo-rack-foot muted">
        {preset === PRESET_CLASSROOM_S3.id
          ? PRESET_CLASSROOM_S3.label
          : `自定义 · 继电器 ${pins.relay || "—"} · 门磁 ${pins.contact || "—"} · 温湿度 ${pins.dht || "—"}`}
        。改引脚后需要重新烧录。
      </footer>
    </section>
  );
}

function CameraRack({
  cam,
  channels,
  dimmed,
  hit,
  selected,
  onSelect,
  onChannelNav,
}: {
  cam: DraftDevice;
  channels: DraftDevice[];
  dimmed?: boolean;
  hit?: boolean;
  selected?: boolean;
  onSelect: (d: DraftDevice) => void;
  onChannelNav: (d: DraftDevice) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `host:${cam.id}`,
    data: { hostId: cam.id, kind: "camera" },
  });
  return (
    <section
      ref={setNodeRef}
      className={`topo-rack cam${isOver ? " reject" : ""}${dimmed ? " dim" : ""}${hit ? " hit" : ""}${selected ? " sel" : ""}`}
    >
      <header className="topo-rack-head" onClick={() => onSelect(cam)}>
        <span className={`dot ${cam.online ? "ok" : "muted"}`} />
        <strong>{cam.name || cam.id}</strong>
        <span className="muted">智能监控</span>
      </header>
      <div className="topo-rack-meta muted">{cam.online ? "在线" : "离线"} · 分析通道不可拖到 ESP</div>
      <div className="topo-slots">
        {channels.map((ch) => (
          <div
            key={ch.id}
            className={`topo-mod channel${selected && false ? "" : ""}`}
            onClick={() => {
              onSelect(ch);
              onChannelNav(ch);
            }}
          >
            <span className="topo-grip muted" />
            <span className="topo-kind">通道</span>
            <span className="topo-mod-name">{ch.name || ch.id}</span>
            <span className="topo-pv">{processValueText(ch)}</span>
            <span className="topo-pin">{pinSummary(ch)}</span>
            <span className={`dot ${ch.online ? "ok" : "muted"}`} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function DeviceTopology({ sceneId, sceneName, devices, spaceIds, onReload }: Props) {
  const toast = useToast();
  const navigate = useNavigate();
  const initial = useMemo(() => devices.map(toDraft), [devices]);
  const { draft, dirty, canUndo, canRedo, commit, undo, redo, resetFromServer, mergeLive, markSaved } =
    useTopoDraft(initial);
  const [view, setView] = useState<TopoView>("rack");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<TopoCategory>("all");
  const [onlyMatch, setOnlyMatch] = useState(false);
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<DraftDevice | null>(null);
  const [saving, setSaving] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [regKind, setRegKind] = useState("climate");
  const [regName, setRegName] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const trayDrop = useDroppable({ id: "tray:unhosted", data: { hostId: "", kind: "tray" } });
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const saveRef = useRef<() => Promise<void>>(async () => undefined);

  // 服务端列表变化：首次/保存后重置；轮询时只合并实时量
  const bootRef = useMemo(() => ({ keyed: "" }), []);
  useEffect(() => {
    const key = devices
      .map((d) => `${d.id}:${(d as DraftDevice).host_id || ""}:${JSON.stringify((d as DraftDevice).config || {})}`)
      .sort()
      .join("|");
    if (!bootRef.keyed) {
      bootRef.keyed = key;
      resetFromServer(devices.map(toDraft));
      return;
    }
    if (key !== bootRef.keyed && !dirty) {
      bootRef.keyed = key;
      resetFromServer(devices.map(toDraft));
      return;
    }
    mergeLive(devices.map(toDraft));
  }, [devices, dirty, mergeLive, resetFromServer, bootRef]);

  useEffect(() => {
    if (!selected) return;
    const live = draft.find((d) => d.id === selected.id);
    if (live && live !== selected) setSelected(live);
  }, [draft, selected]);

  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "放弃未保存的接线？";
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        e.preventDefault();
        redo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirtyRef.current) void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const matches = useCallback(
    (d: DraftDevice) => {
      if (cat !== "all") {
        if (cat === "cctv") {
          if (!(isCamera(d.kind) || isChannel(d.kind))) return false;
        } else if (cat === "terminal") {
          if (!(isHost(d.kind) || isCamera(d.kind) || d.kind === "panel")) return false;
        } else if (categoryOf(d) !== cat) return false;
      }
      const needle = q.trim().toLowerCase();
      if (!needle) return true;
      const hay = [d.name, d.id, d.kind, KIND_LABEL[d.kind], pinSummary(d), d.space_id, d.host_id]
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    },
    [cat, q],
  );

  const matchIds = useMemo(() => new Set(draft.filter(matches).map((d) => d.id)), [draft, matches]);

  const hosts = useMemo(() => draft.filter((d) => isHost(d.kind)), [draft]);
  const cameras = useMemo(() => draft.filter((d) => isCamera(d.kind)), [draft]);
  const panels = useMemo(() => draft.filter((d) => d.kind === "panel"), [draft]);
  const unhosted = useMemo(
    () => draft.filter((d) => isIo(d.kind) && !d.host_id),
    [draft],
  );

  const childrenOf = useCallback(
    (hostId: string) => draft.filter((d) => d.host_id === hostId && (isIo(d.kind) || isChannel(d.kind))),
    [draft],
  );

  function visibleChild(d: DraftDevice) {
    if (!onlyMatch) return true;
    return matchIds.has(d.id) || highlight.has(d.id);
  }

  function rackVisible(host: DraftDevice) {
    if (!onlyMatch) return true;
    if (matchIds.has(host.id) || highlight.has(host.id)) return true;
    return childrenOf(host.id).some((c) => matchIds.has(c.id) || highlight.has(c.id));
  }

  async function save() {
    setSaving(true);
    try {
      const r = await api.saveDevices({
        scene_id: sceneId,
        devices: draft.map((d) => ({
          id: d.id,
          scene_id: sceneId,
          space_id: d.space_id || "",
          name: d.name,
          kind: d.kind,
          protocol: d.protocol || "mqtt",
          host_id: d.host_id || "",
          config: d.config || {},
        })),
      });
      markSaved((r.items || []).map(toDraft));
      bootRef.keyed = (r.items || [])
        .map((d) => `${d.id}:${(d as DraftDevice).host_id || ""}:${JSON.stringify((d as DraftDevice).config || {})}`)
        .sort()
        .join("|");
      toast.push("接线已保存");
      onReload();
    } catch (e) {
      const msg = String(e instanceof Error ? e.message : e);
      if (msg.includes("gpio_conflict")) {
        toast.push("同一 ESP 上两路器件占用同一 GPIO，请检查引脚后保存");
      } else if (msg.includes("io_requires_esp") || msg.includes("host_cannot_nest")) {
        toast.push("挂载不合法：传感器只能挂在 ESP 上");
      } else {
        toast.push(msg);
      }
    } finally {
      setSaving(false);
    }
  }
  saveRef.current = save;

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const deviceId = String(e.active.data.current?.deviceId || "").replace(/^dev:/, "");
    if (!deviceId) return;
    const overId = e.over?.id ? String(e.over.id) : "";
    const overKind = String(e.over?.data.current?.kind || "");
    if (overId === "tray:unhosted") {
      commit((prev) => prev.map((d) => (d.id === deviceId ? { ...d, host_id: "" } : d)));
      return;
    }
    if (overId.startsWith("host:")) {
      const hostId = overId.slice(5);
      if (overKind === "camera") {
        toast.push("监控不接在引脚上");
        return;
      }
      const host = draft.find((d) => d.id === hostId);
      if (!host || !isHost(host.kind)) {
        toast.push("只能挂到 ESP 机架");
        return;
      }
      const moving = draft.find((d) => d.id === deviceId);
      if (!moving || !isIo(moving.kind)) {
        toast.push("ESP 不能放入另一块 ESP");
        return;
      }
      commit((prev) => prev.map((d) => (d.id === deviceId ? { ...d, host_id: hostId } : d)));
    }
  }

  async function addEsp() {
    try {
      const row = await api.addSceneEsp(sceneId, { space_id: spaceIds[0] || "", name: "" });
      commit((prev) => [...prev, toDraft(row)]);
      toast.push("已新增 ESP（未保存到草稿外：请点保存）");
      // API 已写入；同步 saved 侧避免冲突——仍要求用户感知：重新拉取
      onReload();
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }

  function registerDevice() {
    const id = `dev-${regKind}-${Date.now().toString(36)}`;
    const name = regName.trim() || KIND_LABEL[regKind] || regKind;
    const pins =
      regKind === "climate"
        ? { dht: PRESET_CLASSROOM_S3.pins.dht }
        : regKind === "relay"
          ? { relay: PRESET_CLASSROOM_S3.pins.relay }
          : regKind === "contact"
            ? { contact: PRESET_CLASSROOM_S3.pins.contact }
            : {};
    commit((prev) => [
      ...prev,
      {
        id,
        scene_id: sceneId,
        space_id: spaceIds[0] || "",
        name,
        kind: regKind,
        protocol: "mqtt",
        host_id: "",
        config: { pins, preset: PRESET_CLASSROOM_S3.id, point: {} },
        status: {},
        online: false,
        updated_at: Date.now() / 1000,
      },
    ]);
    setRegisterOpen(false);
    setRegName("");
    toast.push("已加入未接线，拖到 ESP 后保存");
  }

  function updateSelected(patch: Partial<DraftDevice>) {
    if (!selected) return;
    commit((prev) => prev.map((d) => (d.id === selected.id ? { ...d, ...patch } : d)));
    setSelected((s) => (s ? { ...s, ...patch } : s));
  }

  function channelNav(ch: DraftDevice) {
    const channel = String((ch.config as { channel?: string })?.channel || "");
    const space = ch.space_id;
    if (channel === "preview" && space) {
      navigate(`/spaces/${encodeURIComponent(space)}`);
      return;
    }
    if (channel === "face") {
      const uid = String(ch.status?.user_id || "");
      if (uid && String(ch.status?.value) !== "陌生人") {
        navigate(`/people/${encodeURIComponent(uid)}`);
      } else {
        navigate(`/alerts?kind=stranger`);
      }
      return;
    }
    if (channel === "presence" && space) {
      navigate(`/spaces/${encodeURIComponent(space)}`);
      return;
    }
    if (channel === "dwell" || channel === "leftover") {
      const qs = new URLSearchParams({ kind: channel });
      if (space) qs.set("space_id", space);
      navigate(`/alerts?${qs.toString()}`);
    }
  }

  const activeDev = activeId ? draft.find((d) => `dev:${d.id}` === activeId) : null;

  return (
    <div className="topo-editor">
      <div className="topo-toolbar">
        <div className="topo-toolbar-left">
          <span className="muted">消防教室 / {sceneName}</span>
          <div className="choice-chips">
            {(
              [
                ["rack", "机架"],
                ["tree", "树形"],
                ["list", "列表"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`choice-chip${view === id ? " active" : ""}`}
                onClick={() => setView(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="topo-toolbar-mid">
          <input
            className="input"
            style={{ minWidth: 160, maxWidth: 220 }}
            placeholder="名称、类型、引脚、房间"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="choice-chips">
            {(
              [
                ["all", "全部"],
                ["terminal", "终端"],
                ["climate", "气候"],
                ["access", "门禁"],
                ["presence", "存在"],
                ["identity", "身份"],
                ["input", "输入"],
                ["cctv", "智能监控"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`choice-chip${cat === id ? " active" : ""}`}
                onClick={() => setCat(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className={`choice-chip${onlyMatch ? " active" : ""}`} onClick={() => setOnlyMatch((v) => !v)}>
            只看匹配
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setHighlight(new Set(matchIds))}
            disabled={matchIds.size === 0}
          >
            突出 {matchIds.size || ""}
          </button>
          {highlight.size > 0 ? (
            <button type="button" className="btn" onClick={() => setHighlight(new Set())}>
              清除突出
            </button>
          ) : null}
        </div>
        <div className="topo-toolbar-right btn-row">
          <button type="button" className="btn icon" title="撤销" disabled={!canUndo} onClick={() => undo()}>
            <Undo2 size={16} />
          </button>
          <button type="button" className="btn icon" title="重做" disabled={!canRedo} onClick={() => redo()}>
            <Redo2 size={16} />
          </button>
          {dirty ? <span className="pill">未保存</span> : null}
          <button type="button" className="btn" onClick={() => void addEsp()}>
            <Plus size={14} /> 新增 ESP
          </button>
          <button type="button" className="btn" onClick={() => setRegisterOpen(true)}>
            登记器件
          </button>
          <button type="button" className="btn primary" disabled={!dirty || saving} onClick={() => void save()}>
            <Save size={14} /> 保存
          </button>
        </div>
      </div>

      <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <div className="topo-body">
          <aside className="topo-palette" ref={trayDrop.setNodeRef}>
            <h3>器件托盘</h3>
            {PALETTE_GROUPS.map((g) => (
              <div key={g.id} className="topo-pal-group">
                <div className="topo-pal-label">{g.label}</div>
                {g.kinds.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className="topo-pal-type"
                    onClick={() => {
                      setRegKind(k);
                      setRegisterOpen(true);
                    }}
                  >
                    {KIND_LABEL[k]}
                  </button>
                ))}
              </div>
            ))}
            <div className={`topo-pal-unhosted${trayDrop.isOver ? " over" : ""}`}>
              <div className="topo-pal-label">未接线</div>
              {unhosted.filter((d) => !onlyMatch || matchIds.has(d.id)).map((d) => (
                <ModuleRow
                  key={d.id}
                  d={d}
                  dimmed={Boolean(q || cat !== "all") && !matchIds.has(d.id) && !highlight.has(d.id)}
                  hit={matchIds.has(d.id)}
                  highlighted={highlight.has(d.id)}
                  selected={selected?.id === d.id}
                  onSelect={setSelected}
                />
              ))}
              {unhosted.length === 0 ? <p className="muted">拖到右侧 ESP 机架完成接线。</p> : null}
            </div>
          </aside>

          <main className="topo-work">
            {view === "rack" ? (
              <>
                {hosts.filter(rackVisible).map((esp) => {
                  const kids = childrenOf(esp.id).filter(visibleChild);
                  const dim =
                    Boolean(q || cat !== "all") &&
                    !matchIds.has(esp.id) &&
                    !highlight.has(esp.id) &&
                    !kids.some((c) => matchIds.has(c.id) || highlight.has(c.id));
                  return (
                    <EspRack
                      key={esp.id}
                      esp={esp}
                      childrenList={kids}
                      dimmed={dim}
                      hit={matchIds.has(esp.id) || highlight.has(esp.id)}
                      selected={selected?.id === esp.id}
                      onSelect={setSelected}
                    >
                      {kids.map((c) => (
                        <ModuleRow
                          key={c.id}
                          d={c}
                          dimmed={Boolean(q || cat !== "all") && !matchIds.has(c.id) && !highlight.has(c.id)}
                          hit={matchIds.has(c.id)}
                          highlighted={highlight.has(c.id)}
                          selected={selected?.id === c.id}
                          onSelect={setSelected}
                        />
                      ))}
                    </EspRack>
                  );
                })}
                {cameras.filter(rackVisible).map((cam) => {
                  const chans = childrenOf(cam.id).filter((c) => isChannel(c.kind)).filter(visibleChild);
                  return (
                    <CameraRack
                      key={cam.id}
                      cam={cam}
                      channels={chans}
                      dimmed={Boolean(q || cat !== "all") && !matchIds.has(cam.id) && !highlight.has(cam.id)}
                      hit={matchIds.has(cam.id) || highlight.has(cam.id)}
                      selected={selected?.id === cam.id}
                      onSelect={setSelected}
                      onChannelNav={channelNav}
                    />
                  );
                })}
                {panels.length > 0 ? (
                  <section className="topo-terminals">
                    <h3>其他终端</h3>
                    {panels.map((p) => (
                      <div key={p.id} className="topo-terminal" onClick={() => setSelected(p)}>
                        <span className={`dot ${p.online ? "ok" : "muted"}`} />
                        <span>{p.name || p.id}</span>
                        <span className="muted">{p.online ? "在线" : "离线"}</span>
                      </div>
                    ))}
                  </section>
                ) : null}
                {hosts.length === 0 && cameras.length === 0 ? (
                  <div className="dt-empty">
                    <span>暂无 ESP。可新增 ESP，或使用「一键接入」登记大门设备。</span>
                  </div>
                ) : null}
                {onlyMatch && matchIds.size === 0 ? <p className="muted">没有符合的器件。</p> : null}
              </>
            ) : null}

            {view === "tree" ? (
              <table className="topo-tree">
                <thead>
                  <tr>
                    <th>名称</th>
                    <th>级别</th>
                    <th>类型</th>
                    <th>接线</th>
                    <th>引脚</th>
                    <th>过程值</th>
                    <th>在线</th>
                  </tr>
                </thead>
                <tbody>
                  {hosts.map((esp) => (
                    <HostTreeRows
                      key={esp.id}
                      host={esp}
                      kids={childrenOf(esp.id)}
                      matchIds={matchIds}
                      highlight={highlight}
                      onlyMatch={onlyMatch}
                      onSelect={setSelected}
                      levelLabel="终端"
                      droppable
                    />
                  ))}
                  {cameras.map((cam) => (
                    <HostTreeRows
                      key={cam.id}
                      host={cam}
                      kids={childrenOf(cam.id)}
                      matchIds={matchIds}
                      highlight={highlight}
                      onlyMatch={onlyMatch}
                      onSelect={setSelected}
                      levelLabel="终端"
                      droppable={false}
                    />
                  ))}
                  {unhosted.map((d) => (
                    <TreeIoRow
                      key={d.id}
                      d={d}
                      hostName="未接线"
                      hit={matchIds.has(d.id) || highlight.has(d.id)}
                      onSelect={setSelected}
                    />
                  ))}
                </tbody>
              </table>
            ) : null}

            {view === "list" ? (
              <table className="topo-tree">
                <thead>
                  <tr>
                    <th>名称</th>
                    <th>类型</th>
                    <th>挂载</th>
                    <th>过程值</th>
                    <th>在线</th>
                  </tr>
                </thead>
                <tbody>
                  {draft
                    .filter((d) => !onlyMatch || matchIds.has(d.id))
                    .map((d) => (
                      <tr key={d.id} onClick={() => setSelected(d)}>
                        <td>{d.name}</td>
                        <td>{KIND_LABEL[d.kind]}</td>
                        <td>{d.host_id || "—"}</td>
                        <td>{processValueText(d)}</td>
                        <td>{d.online ? "在线" : "离线"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : null}
          </main>
        </div>
        <DragOverlay>
          {activeDev ? (
            <div className="topo-mod overlay">
              <span className="topo-kind">{KIND_LABEL[activeDev.kind]}</span>
              <span>{activeDev.name}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <Drawer
        open={!!selected}
        onOpenChange={(o) => !o && setSelected(null)}
        title={selected?.name || "器件"}
        subtitle={selected ? <span className="mono">{selected.id}</span> : undefined}
        wide
        footer={
          <button type="button" className="btn primary" onClick={() => setSelected(null)}>
            完成
          </button>
        }
      >
        {selected ? (
          <>
            <DrawerSection title="过程值">
              <dl className="drawer-kv">
                <dt>读数</dt>
                <dd>{processValueText(selected)}</dd>
                <dt>质量</dt>
                <dd>{String(selected.quality || selected.status?.quality || "—")}</dd>
                <dt>更新</dt>
                <dd>{relativeTime(selected.last_seen_at)}</dd>
              </dl>
            </DrawerSection>
            <DrawerSection title="接线">
              <label className="field">名称</label>
              <input
                className="input"
                value={selected.name}
                onChange={(e) => updateSelected({ name: e.target.value })}
              />
              {isIo(selected.kind) ? (
                <>
                  <label className="field">所属 ESP</label>
                  <div className="choice-chips">
                    <button
                      type="button"
                      className={`choice-chip${!selected.host_id ? " active" : ""}`}
                      onClick={() => updateSelected({ host_id: "" })}
                    >
                      未接线
                    </button>
                    {hosts.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        className={`choice-chip${selected.host_id === h.id ? " active" : ""}`}
                        onClick={() => updateSelected({ host_id: h.id })}
                      >
                        {h.name || h.id}
                      </button>
                    ))}
                  </div>
                  <label className="field">引脚预设</label>
                  <div className="choice-chips">
                    <button
                      type="button"
                      className={`choice-chip${(selected.config as { preset?: string })?.preset === PRESET_CLASSROOM_S3.id ? " active" : ""}`}
                      onClick={() => {
                        const pins =
                          selected.kind === "climate" || selected.kind === "sensor"
                            ? { dht: PRESET_CLASSROOM_S3.pins.dht }
                            : selected.kind === "relay" || selected.kind === "door"
                              ? { relay: PRESET_CLASSROOM_S3.pins.relay }
                              : selected.kind === "contact"
                                ? { contact: PRESET_CLASSROOM_S3.pins.contact }
                                : {};
                        updateSelected({
                          config: { ...(selected.config || {}), preset: PRESET_CLASSROOM_S3.id, pins },
                        });
                      }}
                    >
                      教室 S3
                    </button>
                    <button
                      type="button"
                      className={`choice-chip${(selected.config as { preset?: string })?.preset === "custom" ? " active" : ""}`}
                      onClick={() =>
                        updateSelected({
                          config: { ...(selected.config || {}), preset: "custom" },
                        })
                      }
                    >
                      自定义
                    </button>
                  </div>
                  {(selected.config as { preset?: string })?.preset === "custom" ||
                  selected.kind === "pir" ||
                  selected.kind === "button" ? (
                    <>
                      <label className="field">GPIO</label>
                      <input
                        className="input"
                        value={String(
                          ((selected.config as { pins?: Record<string, string> })?.pins || {}).gpio ||
                            ((selected.config as { pins?: Record<string, string> })?.pins || {}).dht ||
                            ((selected.config as { pins?: Record<string, string> })?.pins || {}).relay ||
                            ((selected.config as { pins?: Record<string, string> })?.pins || {}).contact ||
                            "",
                        )}
                        onChange={(e) => {
                          const v = e.target.value;
                          const key =
                            selected.kind === "climate" || selected.kind === "sensor"
                              ? "dht"
                              : selected.kind === "relay" || selected.kind === "door"
                                ? "relay"
                                : selected.kind === "contact"
                                  ? "contact"
                                  : "gpio";
                          updateSelected({
                            config: {
                              ...(selected.config || {}),
                              preset: "custom",
                              pins: { ...((selected.config as { pins?: object })?.pins || {}), [key]: v },
                            },
                          });
                        }}
                      />
                    </>
                  ) : null}
                  <p className="muted">改引脚后需要重新烧录，保存不会改写固件。</p>
                </>
              ) : null}
            </DrawerSection>
            {isIo(selected.kind) || selected.kind === "climate" ? (
              <DrawerSection title="判定">
                <PointFields
                  device={selected}
                  onChange={(point) =>
                    updateSelected({
                      config: { ...(selected.config || {}), point },
                    })
                  }
                />
              </DrawerSection>
            ) : null}
          </>
        ) : null}
      </Drawer>

      <Drawer
        open={registerOpen}
        onOpenChange={setRegisterOpen}
        title="登记器件"
        footer={
          <>
            <button type="button" className="btn" onClick={() => setRegisterOpen(false)}>
              取消
            </button>
            <button type="button" className="btn primary" onClick={registerDevice}>
              加入托盘
            </button>
          </>
        }
      >
        <DrawerSection title="类型">
          <div className="choice-chips">
            {["climate", "relay", "contact", "pir", "rfid", "button"].map((k) => (
              <button
                key={k}
                type="button"
                className={`choice-chip${regKind === k ? " active" : ""}`}
                onClick={() => setRegKind(k)}
              >
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
          <label className="field">名称</label>
          <input className="input" value={regName} onChange={(e) => setRegName(e.target.value)} />
        </DrawerSection>
      </Drawer>
    </div>
  );
}

function PointFields({
  device,
  onChange,
}: {
  device: DraftDevice;
  onChange: (point: Record<string, unknown>) => void;
}) {
  const analog = device.kind === "climate" || device.kind === "sensor";
  const point = {
    report_sec: analog ? 30 : 1,
    deadband: 1,
    high: null as number | null,
    low: null as number | null,
    hysteresis: 1,
    on_delay_sec: 0,
    off_delay_sec: 0,
    ...((device.config as { point?: Record<string, unknown> })?.point || {}),
  };
  const set = (k: string, v: unknown) => onChange({ ...point, [k]: v });
  return (
    <div className="topo-point">
      <label className="field">采集周期（秒）</label>
      <input
        className="input"
        type="number"
        min={analog ? 30 : 1}
        value={Number(point.report_sec) || (analog ? 30 : 1)}
        onChange={(e) => set("report_sec", Number(e.target.value))}
      />
      {analog ? (
        <>
          <label className="field">死区（°C）</label>
          <input
            className="input"
            type="number"
            value={Number(point.deadband) || 0}
            onChange={(e) => set("deadband", Number(e.target.value))}
          />
          <label className="field">高限（空=关闭）</label>
          <input
            className="input"
            type="number"
            value={point.high == null ? "" : Number(point.high)}
            onChange={(e) => set("high", e.target.value === "" ? null : Number(e.target.value))}
          />
          <label className="field">低限（空=关闭）</label>
          <input
            className="input"
            type="number"
            value={point.low == null ? "" : Number(point.low)}
            onChange={(e) => set("low", e.target.value === "" ? null : Number(e.target.value))}
          />
          <label className="field">回差</label>
          <input
            className="input"
            type="number"
            value={Number(point.hysteresis) || 0}
            onChange={(e) => set("hysteresis", Number(e.target.value))}
          />
        </>
      ) : (
        <>
          <label className="field">开延时（秒）</label>
          <input
            className="input"
            type="number"
            min={0}
            max={30}
            value={Number(point.on_delay_sec) || 0}
            onChange={(e) => set("on_delay_sec", Number(e.target.value))}
          />
          <label className="field">关延时（秒）</label>
          <input
            className="input"
            type="number"
            min={0}
            max={30}
            value={Number(point.off_delay_sec) || 0}
            onChange={(e) => set("off_delay_sec", Number(e.target.value))}
          />
        </>
      )}
      <p className="muted">越限只告警，不改开门。保存不会改写固件采集周期。</p>
    </div>
  );
}

function TreeIoRow({
  d,
  hostName,
  hit,
  onSelect,
}: {
  d: DraftDevice;
  hostName: string;
  hit?: boolean;
  onSelect: (d: DraftDevice) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `dev:${d.id}`,
    data: { deviceId: d.id },
    disabled: !isIo(d.kind),
  });
  return (
    <tr
      ref={setNodeRef}
      className={`${hit ? "hit" : ""}${isDragging ? " dragging" : ""}`}
      onClick={() => onSelect(d)}
    >
      <td style={{ paddingLeft: hostName === "未接线" ? 8 : 28 }}>
        {isIo(d.kind) ? (
          <button type="button" className="topo-grip" {...listeners} {...attributes} aria-label="拖动">
            <GripVertical size={12} />
          </button>
        ) : null}{" "}
        {d.name}
      </td>
      <td>器件</td>
      <td>{KIND_LABEL[d.kind]}</td>
      <td>{hostName}</td>
      <td>{pinSummary(d)}</td>
      <td>{processValueText(d)}</td>
      <td>{d.online ? "在线" : "离线"}</td>
    </tr>
  );
}

function HostTreeRows({
  host,
  kids,
  matchIds,
  highlight,
  onlyMatch,
  onSelect,
  levelLabel,
  droppable,
}: {
  host: DraftDevice;
  kids: DraftDevice[];
  matchIds: Set<string>;
  highlight: Set<string>;
  onlyMatch: boolean;
  onSelect: (d: DraftDevice) => void;
  levelLabel: string;
  droppable: boolean;
}) {
  const [open, setOpen] = useState(true);
  const { setNodeRef, isOver } = useDroppable({
    id: `host:${host.id}`,
    data: { hostId: host.id, kind: host.kind },
    disabled: !droppable,
  });
  if (onlyMatch && !matchIds.has(host.id) && !kids.some((k) => matchIds.has(k.id))) return null;
  return (
    <>
      <tr
        ref={setNodeRef}
        className={`${matchIds.has(host.id) || highlight.has(host.id) ? "hit" : ""}${isOver ? " over" : ""}`}
        onClick={() => onSelect(host)}
      >
        <td>
          <button
            type="button"
            className="linkish"
            onClick={(e) => {
              e.stopPropagation();
              setOpen((v) => !v);
            }}
          >
            {open ? "▾" : "▸"}
          </button>{" "}
          {host.name}
        </td>
        <td>{levelLabel}</td>
        <td>{KIND_LABEL[host.kind]}</td>
        <td>—</td>
        <td>{pinSummary(host)}</td>
        <td>{processValueText(host)}</td>
        <td>{host.online ? "在线" : "离线"}</td>
      </tr>
      {open
        ? kids
            .filter((k) => !onlyMatch || matchIds.has(k.id) || highlight.has(k.id))
            .map((k) => (
              <TreeIoRow
                key={k.id}
                d={k}
                hostName={host.name || host.id}
                hit={matchIds.has(k.id) || highlight.has(k.id)}
                onSelect={onSelect}
              />
            ))
        : null}
    </>
  );
}
