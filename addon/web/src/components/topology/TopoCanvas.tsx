import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type OnNodeDrag,
} from "@xyflow/react";
import { GripVertical, LayoutGrid, Map as MapIcon, MapPinOff, Network } from "lucide-react";
import { processValueText } from "./processValue";
import {
  FABRIC_H,
  FABRIC_ID,
  FABRIC_W,
  HUB_HEADER,
  HUB_MIN_H,
  HUB_MIN_W,
  LEAF_H,
  LEAF_W,
  layoutGraph,
  uplinkLabel,
  uplinkMedium,
  type Pt,
  type UplinkMedium,
} from "./topoLayout";
import {
  KIND_LABEL,
  boardLabel,
  isCamera,
  isChannel,
  isHost,
  isIo,
  pinSummary,
  type DraftDevice,
} from "./types";

import "@xyflow/react/dist/style.css";

type HubData = {
  device: DraftDevice;
  dimmed?: boolean;
  hit?: boolean;
  selected?: boolean;
  childCount: number;
  width: number;
  height: number;
  onSelect: (d: DraftDevice) => void;
};

type LeafData = {
  device: DraftDevice;
  dimmed?: boolean;
  hit?: boolean;
  highlighted?: boolean;
  selected?: boolean;
  flashId?: string | null;
  onSelect: (d: DraftDevice) => void;
};

type FabricData = {
  uplinkCount: number;
};

type PanelNodeData = {
  device: DraftDevice;
  selected?: boolean;
  onSelect: (d: DraftDevice) => void;
};

type HubRfNode = Node<HubData, "hub">;
type LeafRfNode = Node<LeafData, "leaf">;
type FabricRfNode = Node<FabricData, "fabric">;
type PanelRfNode = Node<PanelNodeData, "panel">;
type TopoNode = HubRfNode | LeafRfNode | FabricRfNode | PanelRfNode;

function shortKind(kind: string) {
  return KIND_LABEL[kind] || kind;
}

const HubFlowNode = memo(function HubFlowNode({ data }: NodeProps<HubRfNode>) {
  const d = data.device;
  const droppable = isHost(d.kind);
  const { setNodeRef, isOver } = useDroppable({
    id: `host:${d.id}`,
    data: { hostId: d.id, kind: d.kind },
    disabled: !droppable && !isCamera(d.kind),
  });
  const cam = isCamera(d.kind);
  const title = d.name || d.id;
  return (
    <div
      ref={setNodeRef}
      className={`topo-node hub-frame${cam ? " cam" : ""}${isOver && droppable ? " over" : ""}${isOver && cam ? " reject" : ""}${data.dimmed ? " dim" : ""}${data.hit ? " hit" : ""}${data.selected ? " sel" : ""}${d.online ? " online" : ""}`}
      style={{ width: data.width, height: data.height }}
      title={title}
    >
      <Handle type="source" position={Position.Right} id="uplink" className="topo-handle topo-handle-uplink" />
      <Handle type="target" position={Position.Left} id="peer-in" className="topo-handle topo-handle-peer" />

      <button type="button" className="topo-hub-chrome nodrag" onClick={() => data.onSelect(d)}>
        <span className="topo-hub-chrome-main">
          <span className={`dot ${d.online ? "ok" : "muted"}`} />
          <span className="topo-node-badge">{cam ? "监控" : "ESP"}</span>
          <span className="topo-node-title">{title}</span>
        </span>
        <span className="topo-hub-chrome-meta muted">
          <span>{cam ? "智能监控" : boardLabel(d.config)}</span>
          <span>·</span>
          <span>{d.online ? "在线" : "离线"}</span>
          <span>·</span>
          <span>{data.childCount} 路</span>
        </span>
      </button>

      <div className="topo-hub-body">
        {data.childCount === 0 ? (
          <div className="topo-hub-dropzone">
            <span className="topo-hub-dropzone-title">{cam ? "分析通道挂在此监控下" : "将传感器拖入此框"}</span>
            <span className="muted">{cam ? "人脸 / 在场等通道" : "DHT11 · 门磁 · 人体红外"}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
});

const LeafFlowNode = memo(function LeafFlowNode({ data }: NodeProps<LeafRfNode>) {
  const d = data.device;
  const canRehost = isIo(d.kind);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `dev:${d.id}`,
    data: { deviceId: d.id },
    disabled: !canRehost,
  });
  const flashing = data.flashId === d.id;
  const title = d.name || d.id;
  return (
    <div
      ref={setNodeRef}
      className={`topo-node leaf${data.dimmed ? " dim" : ""}${data.hit || data.highlighted ? " hit" : ""}${data.selected ? " sel" : ""}${isDragging ? " dragging" : ""}${flashing ? " pv-flash" : ""}`}
      style={{ width: LEAF_W, height: LEAF_H }}
      onClick={() => data.onSelect(d)}
      title={`${title}\n${processValueText(d)} · ${pinSummary(d)}`}
    >
      <div className="topo-leaf-top">
        {canRehost ? (
          <button
            type="button"
            className="topo-grip nodrag nopan"
            {...listeners}
            {...attributes}
            aria-label="拖动接线"
            title="拖到其他 ESP 或托盘"
            onClick={(e) => e.stopPropagation()}
          >
            <GripVertical size={14} />
          </button>
        ) : (
          <span className="topo-grip muted" />
        )}
        <span className="topo-kind">{shortKind(d.kind)}</span>
        <span className={`dot ${d.online ? "ok" : "muted"}`} />
      </div>
      <div className="topo-node-body">
        <span className="topo-mod-name">{title}</span>
        <span className="topo-pv">{processValueText(d)}</span>
        <span className="topo-pin">{pinSummary(d)}</span>
      </div>
    </div>
  );
});

const FabricFlowNode = memo(function FabricFlowNode({ data }: NodeProps<FabricRfNode>) {
  return (
    <div className="topo-node fabric-node" style={{ width: FABRIC_W, height: FABRIC_H }} title="局域网 / MQTT">
      <Handle type="target" position={Position.Left} id="in" className="topo-handle topo-handle-uplink" />
      <div className="topo-fabric-icon">
        <Network size={22} />
      </div>
      <div className="topo-fabric-body">
        <strong>局域网 / MQTT</strong>
        <span className="muted">终端上行汇聚 · {data.uplinkCount} 路</span>
      </div>
    </div>
  );
});

const PanelFlowNode = memo(function PanelFlowNode({ data }: NodeProps<PanelRfNode>) {
  const d = data.device;
  return (
    <button
      type="button"
      className={`topo-node panel-node${data.selected ? " sel" : ""}`}
      onClick={() => data.onSelect(d)}
      title={d.name || d.id}
    >
      <Handle type="source" position={Position.Right} id="uplink" className="topo-handle topo-handle-uplink" />
      <span className={`dot ${d.online ? "ok" : "muted"}`} />
      <span className="topo-node-badge">屏</span>
      <span className="topo-mod-name">{d.name || d.id}</span>
    </button>
  );
});

const nodeTypes = {
  hub: HubFlowNode,
  leaf: LeafFlowNode,
  fabric: FabricFlowNode,
  panel: PanelFlowNode,
};

function makeUplinkEdge(sourceId: string, medium: UplinkMedium): Edge {
  return {
    id: `uplink:${sourceId}`,
    source: sourceId,
    target: FABRIC_ID,
    sourceHandle: "uplink",
    targetHandle: "in",
    type: "default",
    className: `topo-uplink topo-uplink-${medium}`,
    label: uplinkLabel(medium),
    animated: medium === "wifi",
  };
}

type CanvasProps = {
  hosts: DraftDevice[];
  cameras: DraftDevice[];
  panels: DraftDevice[];
  childrenOf: (id: string) => DraftDevice[];
  matchIds: Set<string>;
  highlight: Set<string>;
  onlyMatch: boolean;
  q: string;
  cat: string;
  selected: DraftDevice | null;
  onSelect: (d: DraftDevice) => void;
  onChannelNav: (d: DraftDevice) => void;
  flashId?: string | null;
};

function TopoCanvasInner({
  hosts,
  cameras,
  panels,
  childrenOf,
  matchIds,
  highlight,
  onlyMatch,
  q,
  cat,
  selected,
  onSelect,
  onChannelNav,
  flashId,
}: CanvasProps) {
  const { fitView } = useReactFlow();
  const [layoutSeed, setLayoutSeed] = useState(0);
  const [showMap, setShowMap] = useState(true);
  const posCache = useRef(new Map<string, Pt>());
  const prevSeed = useRef(layoutSeed);
  const booted = useRef(false);
  const [nodes, setNodes, onNodesChange] = useNodesState<TopoNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const visibleHosts = useMemo(() => {
    if (!onlyMatch) return hosts;
    return hosts.filter(
      (h) =>
        matchIds.has(h.id) ||
        highlight.has(h.id) ||
        childrenOf(h.id).some((c) => matchIds.has(c.id) || highlight.has(c.id)),
    );
  }, [hosts, onlyMatch, matchIds, highlight, childrenOf]);

  const visibleCams = useMemo(() => {
    if (!onlyMatch) return cameras;
    return cameras.filter(
      (h) =>
        matchIds.has(h.id) ||
        highlight.has(h.id) ||
        childrenOf(h.id).some((c) => matchIds.has(c.id) || highlight.has(c.id)),
    );
  }, [cameras, onlyMatch, matchIds, highlight, childrenOf]);

  const visiblePanels = useMemo(() => {
    if (!onlyMatch) return panels;
    return panels.filter((p) => matchIds.has(p.id) || highlight.has(p.id));
  }, [panels, onlyMatch, matchIds, highlight]);

  const filtering = Boolean(q || cat !== "all");

  const structureKey = useMemo(() => {
    const parts = [...visibleHosts, ...visibleCams].map((h) => {
      const kids = childrenOf(h.id)
        .filter((c) => (isHost(h.kind) ? isIo(c.kind) : isChannel(c.kind)))
        .filter((c) => !onlyMatch || matchIds.has(c.id) || highlight.has(c.id))
        .map((c) => c.id);
      return `${h.id}>${kids.join(",")}`;
    });
    const panelKey = visiblePanels.map((p) => p.id).join(",");
    const netKey = [...visibleHosts, ...visibleCams]
      .map((h) => `${h.id}:${uplinkMedium(h)}`)
      .join(",");
    return `${layoutSeed}::${parts.join("|")}::p:${panelKey}::n:${netKey}`;
  }, [visibleHosts, visibleCams, visiblePanels, childrenOf, onlyMatch, matchIds, highlight, layoutSeed]);

  const rebuild = useCallback(
    (forcePositions: boolean) => {
      const laid = layoutGraph(visibleHosts, visibleCams, childrenOf, layoutSeed);
      const known = new Set<string>([
        ...laid.hubPositions.keys(),
        ...laid.childPositions.keys(),
        FABRIC_ID,
        ...visiblePanels.map((p) => p.id),
      ]);

      if (forcePositions) {
        posCache.current.clear();
        for (const [id, p] of laid.hubPositions) posCache.current.set(id, { ...p });
        for (const [id, p] of laid.childPositions) posCache.current.set(id, { ...p });
        posCache.current.set(FABRIC_ID, { ...laid.fabricPosition });
        visiblePanels.forEach((p, i) => {
          posCache.current.set(p.id, {
            x: laid.fabricPosition.x,
            y: laid.fabricPosition.y + FABRIC_H + 28 + i * 56,
          });
        });
      } else {
        for (const [id, p] of laid.hubPositions) {
          if (!posCache.current.has(id)) posCache.current.set(id, { ...p });
        }
        for (const [id, p] of laid.childPositions) {
          if (!posCache.current.has(id)) posCache.current.set(id, { ...p });
        }
        if (!posCache.current.has(FABRIC_ID)) {
          posCache.current.set(FABRIC_ID, { ...laid.fabricPosition });
        }
        visiblePanels.forEach((p, i) => {
          if (!posCache.current.has(p.id)) {
            const fab = posCache.current.get(FABRIC_ID) || laid.fabricPosition;
            posCache.current.set(p.id, { x: fab.x, y: fab.y + FABRIC_H + 28 + i * 56 });
          }
        });
        for (const id of [...posCache.current.keys()]) {
          if (!known.has(id)) posCache.current.delete(id);
        }
      }

      const next: TopoNode[] = [];
      const uplinkEdges: Edge[] = [];

      const pushHub = (hub: DraftDevice, kids: DraftDevice[]) => {
        const size = laid.hubSizes.get(hub.id) || { width: HUB_MIN_W, height: HUB_MIN_H };
        const pos = posCache.current.get(hub.id) || laid.hubPositions.get(hub.id) || { x: 0, y: 0 };
        const dim =
          filtering &&
          !matchIds.has(hub.id) &&
          !highlight.has(hub.id) &&
          !kids.some((c) => matchIds.has(c.id) || highlight.has(c.id));
        next.push({
          id: hub.id,
          type: "hub",
          position: pos,
          data: {
            device: hub,
            dimmed: dim,
            hit: matchIds.has(hub.id) || highlight.has(hub.id),
            selected: selected?.id === hub.id,
            childCount: kids.length,
            width: size.width,
            height: size.height,
            onSelect,
          },
          style: { width: size.width, height: size.height },
          zIndex: 1,
        });
        uplinkEdges.push(makeUplinkEdge(hub.id, uplinkMedium(hub)));
      };

      const pushLeaf = (c: DraftDevice, parentId: string) => {
        const pos = posCache.current.get(c.id) || laid.childPositions.get(c.id) || { x: 14, y: HUB_HEADER + 14 };
        next.push({
          id: c.id,
          type: "leaf",
          parentId,
          extent: "parent",
          position: pos,
          data: {
            device: c,
            dimmed: filtering && !matchIds.has(c.id) && !highlight.has(c.id),
            hit: matchIds.has(c.id),
            highlighted: highlight.has(c.id),
            selected: selected?.id === c.id,
            flashId,
            onSelect: (dev) => {
              onSelect(dev);
              if (isChannel(dev.kind)) onChannelNav(dev);
            },
          },
          style: { width: LEAF_W, height: LEAF_H },
          zIndex: 2,
        });
      };

      for (const esp of visibleHosts) {
        const kids = childrenOf(esp.id)
          .filter((c) => isIo(c.kind))
          .filter((c) => !onlyMatch || matchIds.has(c.id) || highlight.has(c.id));
        pushHub(esp, kids);
        for (const c of kids) pushLeaf(c, esp.id);
      }
      for (const cam of visibleCams) {
        const kids = childrenOf(cam.id)
          .filter((k) => isChannel(k.kind))
          .filter((c) => !onlyMatch || matchIds.has(c.id) || highlight.has(c.id));
        pushHub(cam, kids);
        for (const c of kids) pushLeaf(c, cam.id);
      }

      for (const p of visiblePanels) {
        const pos = posCache.current.get(p.id) || { x: laid.fabricPosition.x, y: laid.fabricPosition.y + FABRIC_H + 28 };
        next.push({
          id: p.id,
          type: "panel",
          position: pos,
          data: {
            device: p,
            selected: selected?.id === p.id,
            onSelect,
          },
          zIndex: 1,
        });
        uplinkEdges.push(makeUplinkEdge(p.id, "ip"));
      }

      const showFabric = next.some((n) => n.type === "hub" || n.type === "panel");
      if (showFabric) {
        next.push({
          id: FABRIC_ID,
          type: "fabric",
          position: posCache.current.get(FABRIC_ID) || laid.fabricPosition,
          data: { uplinkCount: uplinkEdges.length },
          style: { width: FABRIC_W, height: FABRIC_H },
          draggable: true,
          selectable: false,
          zIndex: 0,
        });
      }

      next.sort((a, b) => {
        const rank = (n: TopoNode) => (n.type === "fabric" ? 0 : n.type === "hub" || n.type === "panel" ? 1 : 2);
        return rank(a) - rank(b);
      });

      setNodes(next);
      setEdges(showFabric ? uplinkEdges : []);
    },
    [
      visibleHosts,
      visibleCams,
      visiblePanels,
      childrenOf,
      layoutSeed,
      filtering,
      matchIds,
      highlight,
      onlyMatch,
      selected?.id,
      flashId,
      onSelect,
      onChannelNav,
      setNodes,
      setEdges,
    ],
  );

  useEffect(() => {
    const seedChanged = prevSeed.current !== layoutSeed;
    prevSeed.current = layoutSeed;
    const forcePos = !booted.current || seedChanged;
    booted.current = true;
    rebuild(forcePos);
    requestAnimationFrame(() => {
      void fitView({ padding: 0.16, duration: seedChanged ? 320 : 220, maxZoom: 1.05, minZoom: 0.35 });
    });
  }, [structureKey, layoutSeed, rebuild, fitView]);

  useEffect(() => {
    setNodes((prev) => {
      if (!prev.length) return prev;
      const byId = new Map<string, DraftDevice>();
      for (const h of [...visibleHosts, ...visibleCams, ...visiblePanels]) {
        byId.set(h.id, h);
        if (isHost(h.kind) || isCamera(h.kind)) {
          for (const c of childrenOf(h.id)) byId.set(c.id, c);
        }
      }
      let changed = false;
      const next = prev.map((n) => {
        if (n.type === "fabric") {
          const uplinkCount = prev.filter((x) => x.type === "hub" || x.type === "panel").length;
          if (n.data.uplinkCount === uplinkCount) return n;
          changed = true;
          return { ...n, data: { uplinkCount } };
        }
        const d = byId.get(n.id);
        if (!d) return n;
        if (n.type === "hub") {
          const kids = childrenOf(d.id).filter((c) =>
            isHost(d.kind) ? isIo(c.kind) : isChannel(c.kind),
          );
          const dim =
            filtering &&
            !matchIds.has(d.id) &&
            !highlight.has(d.id) &&
            !kids.some((c) => matchIds.has(c.id) || highlight.has(c.id));
          const data: HubData = {
            ...n.data,
            device: d,
            dimmed: dim,
            hit: matchIds.has(d.id) || highlight.has(d.id),
            selected: selected?.id === d.id,
            childCount: kids.filter((c) => !onlyMatch || matchIds.has(c.id) || highlight.has(c.id)).length,
            onSelect,
          };
          if (
            n.data.device === d &&
            n.data.dimmed === data.dimmed &&
            n.data.hit === data.hit &&
            n.data.selected === data.selected &&
            n.data.childCount === data.childCount
          ) {
            return n;
          }
          changed = true;
          return { ...n, data };
        }
        if (n.type === "panel") {
          const data: PanelNodeData = {
            device: d,
            selected: selected?.id === d.id,
            onSelect,
          };
          if (n.data.device === d && n.data.selected === data.selected) return n;
          changed = true;
          return { ...n, data };
        }
        if (n.type !== "leaf") return n;
        const data: LeafData = {
          device: d,
          dimmed: filtering && !matchIds.has(d.id) && !highlight.has(d.id),
          hit: matchIds.has(d.id),
          highlighted: highlight.has(d.id),
          selected: selected?.id === d.id,
          flashId,
          onSelect: (dev) => {
            onSelect(dev);
            if (isChannel(dev.kind)) onChannelNav(dev);
          },
        };
        if (
          n.data.device === d &&
          n.data.dimmed === data.dimmed &&
          n.data.hit === data.hit &&
          n.data.highlighted === data.highlighted &&
          n.data.selected === data.selected &&
          n.data.flashId === data.flashId
        ) {
          return n;
        }
        changed = true;
        return { ...n, data };
      });
      return changed ? next : prev;
    });
  }, [
    visibleHosts,
    visibleCams,
    visiblePanels,
    childrenOf,
    filtering,
    matchIds,
    highlight,
    onlyMatch,
    selected?.id,
    flashId,
    onSelect,
    onChannelNav,
    setNodes,
  ]);

  const onNodeDragStop: OnNodeDrag = useCallback((_e, node) => {
    posCache.current.set(node.id, { x: node.position.x, y: node.position.y });
  }, []);

  const organize = () => setLayoutSeed((s) => s + 1);
  const empty = visibleHosts.length === 0 && visibleCams.length === 0 && visiblePanels.length === 0;

  return (
    <div className="topo-canvas topo-canvas-rf">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={onNodeDragStop}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.16, maxZoom: 1.05 }}
        minZoom={0.3}
        maxZoom={1.6}
        nodesConnectable={false}
        edgesFocusable={false}
        elementsSelectable
        panOnScroll
        zoomOnScroll
        panOnDrag={[1, 2]}
        selectionOnDrag={false}
        proOptions={{ hideAttribution: true }}
        defaultEdgeOptions={{ type: "default" }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
        <Controls showInteractive={false} />
        {showMap ? <MiniMap pannable zoomable nodeStrokeWidth={2} /> : null}
        <Panel position="top-left">
          <span className="topo-canvas-hint muted">嵌套=挂载 · 曲线=上网 · 传感器拖入 ESP 大框</span>
        </Panel>
        <Panel position="top-right" className="topo-canvas-toolrow">
          <button
            type="button"
            className="btn"
            onClick={() => setShowMap((v) => !v)}
            title={showMap ? "隐藏小地图" : "显示小地图"}
          >
            {showMap ? <MapPinOff size={14} /> : <MapIcon size={14} />}
            {showMap ? "隐藏地图" : "显示地图"}
          </button>
          <button type="button" className="btn" onClick={organize} title="重新排布并适配视口">
            <LayoutGrid size={14} /> 整理
          </button>
        </Panel>
        {empty ? (
          <Panel position="top-center" className="topo-canvas-empty">
            暂无终端节点。请点「接入 ESP/DHT」或「新增 ESP」。
          </Panel>
        ) : null}
      </ReactFlow>
    </div>
  );
}

export function TopoCanvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <TopoCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
