import { useCallback, useEffect, useMemo, useState } from "react";
import { type ColumnDef } from "@tanstack/react-table";
import { PackagePlus, Radio } from "lucide-react";
import { api, type AssetRow, type Space } from "@/api/client";
import { DataTable } from "@/components/ui/DataTable";
import { Drawer, DrawerSection } from "@/components/ui/Drawer";
import { Segmented } from "@/components/ui/Toolbar";
import { useToast } from "@/components/ui/Toast";
import { debounce } from "@/lib/debounce";

function fmtTime(ts?: number | null) {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString("zh-CN", { hour12: false });
}

export function AssetsPage() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [status, setStatus] = useState("all");
  const [items, setItems] = useState<AssetRow[]>([]);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<AssetRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ tag_id: "", name: "", space_id: "", custodian: "", status: "active" });
  const [publishRoom, setPublishRoom] = useState("");

  useEffect(() => {
    const run = debounce((v: string) => setQDebounced(v), 220);
    run(q);
    return () => run.cancel();
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, s] = await Promise.all([
        api.listAssets({
          q: qDebounced.trim() || undefined,
          status: status === "all" ? undefined : status,
          limit: 500,
        }),
        api.listSpaces(),
      ]);
      setItems(a.items || []);
      setSpaces(s.items || []);
      if (!publishRoom && s.items?.[0]) setPublishRoom(s.items[0].id);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  }, [qDebounced, status, toast, publishRoom]);

  useEffect(() => {
    load();
  }, [load]);

  const columns = useMemo<ColumnDef<AssetRow, unknown>[]>(
    () => [
      { id: "tag_id", accessorKey: "tag_id", header: "标签 ID", size: 140, cell: ({ getValue }) => <span className="mono">{String(getValue())}</span> },
      { id: "name", accessorKey: "name", header: "名称", size: 160 },
      { id: "space_id", accessorKey: "space_id", header: "空间", size: 120, cell: ({ getValue }) => <span className="mono">{String(getValue() || "—")}</span> },
      { id: "custodian", accessorKey: "custodian", header: "保管人", size: 100 },
      {
        id: "status",
        accessorKey: "status",
        header: "状态",
        size: 88,
        cell: ({ getValue }) => <span className="pill">{String(getValue())}</span>,
      },
      {
        id: "updated_at",
        accessorKey: "updated_at",
        header: "更新",
        size: 150,
        cell: ({ row }) => <span className="muted">{fmtTime(row.original.updated_at)}</span>,
      },
    ],
    [],
  );

  async function saveAsset() {
    if (!form.tag_id.trim()) {
      toast.push("需要标签 ID");
      return;
    }
    try {
      await api.upsertAsset({
        tag_id: form.tag_id.trim(),
        name: form.name.trim(),
        space_id: form.space_id,
        custodian: form.custodian.trim(),
        status: form.status,
      });
      toast.push("已保存");
      setCreating(false);
      setForm({ tag_id: "", name: "", space_id: "", custodian: "", status: "active" });
      load();
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>资产</h1>
          <p>RFID 台账 · 白名单发布到教室节点（非财务采购）</p>
        </div>
        <div className="row-gap">
          <button type="button" className="btn primary" onClick={() => setCreating(true)}>
            <PackagePlus size={16} /> 登记
          </button>
        </div>
      </div>

      <DataTable
        data={items}
        columns={columns}
        storageKey="assets-table"
        globalFilter={q}
        onGlobalFilterChange={setQ}
        searchPlaceholder="标签 / 名称 / 保管人"
        getRowId={(r) => r.tag_id}
        onRowClick={setSelected}
        empty={loading ? "加载中…" : "暂无资产标签"}
        toolbarLeft={
          <Segmented
            value={status}
            onChange={setStatus}
            options={[
              { value: "all", label: "全部" },
              { value: "active", label: "在册" },
              { value: "lost", label: "遗失" },
              { value: "retired", label: "退役" },
            ]}
          />
        }
        toolbarRight={
          <div className="row-gap">
            <select className="input dt-page-size" value={publishRoom} onChange={(e) => setPublishRoom(e.target.value)}>
              {spaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name || s.id}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                try {
                  const r = await api.publishAllowlist(publishRoom, false);
                  toast.push(r.ok ? `已发布 rev=${r.rev} · ${r.tags?.length ?? 0} 枚` : r.reason || "失败");
                } catch (e) {
                  toast.push(String(e instanceof Error ? e.message : e));
                }
              }}
            >
              <Radio size={15} /> 发布白名单
            </button>
          </div>
        }
      />

      <Drawer
        open={!!selected}
        onOpenChange={(o) => !o && setSelected(null)}
        title={selected?.name || selected?.tag_id || "资产"}
        subtitle={selected ? <span className="mono">{selected.tag_id}</span> : undefined}
        footer={
          selected ? (
            <>
              <button
                type="button"
                className="btn danger"
                onClick={async () => {
                  await api.deleteAsset(selected.tag_id);
                  setSelected(null);
                  load();
                }}
              >
                删除
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  setForm({
                    tag_id: selected.tag_id,
                    name: selected.name,
                    space_id: selected.space_id,
                    custodian: selected.custodian,
                    status: selected.status,
                  });
                  setSelected(null);
                  setCreating(true);
                }}
              >
                编辑
              </button>
            </>
          ) : null
        }
      >
        {selected ? (
          <DrawerSection title="台账">
            <dl className="drawer-kv">
              <dt>空间</dt>
              <dd className="mono">{selected.space_id || "—"}</dd>
              <dt>保管人</dt>
              <dd>{selected.custodian || "—"}</dd>
              <dt>状态</dt>
              <dd>{selected.status}</dd>
              <dt>更新</dt>
              <dd>{fmtTime(selected.updated_at)}</dd>
            </dl>
          </DrawerSection>
        ) : null}
      </Drawer>

      <Drawer
        open={creating}
        onOpenChange={setCreating}
        title={form.tag_id && items.some((i) => i.tag_id === form.tag_id) ? "编辑资产" : "登记资产"}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setCreating(false)}>
              取消
            </button>
            <button type="button" className="btn primary" onClick={saveAsset}>
              保存
            </button>
          </>
        }
      >
        <DrawerSection title="RFID">
          <label className="field">标签 ID</label>
          <input className="input" value={form.tag_id} onChange={(e) => setForm({ ...form, tag_id: e.target.value })} placeholder="EPC / TID" />
          <label className="field">名称</label>
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <label className="field">空间</label>
          <select className="input" value={form.space_id} onChange={(e) => setForm({ ...form, space_id: e.target.value })}>
            <option value="">（全店）</option>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name || s.id}
              </option>
            ))}
          </select>
          <label className="field">保管人</label>
          <input className="input" value={form.custodian} onChange={(e) => setForm({ ...form, custodian: e.target.value })} />
          <label className="field">状态</label>
          <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            <option value="active">在册</option>
            <option value="lost">遗失</option>
            <option value="retired">退役</option>
          </select>
        </DrawerSection>
      </Drawer>
    </div>
  );
}
