import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Upload } from "lucide-react";
import { api } from "@/api/client";
import { Drawer, DrawerSection } from "@/components/ui/Drawer";
import { useToast } from "@/components/ui/Toast";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated?: () => void;
};

export function CreatePersonDrawer({ open, onOpenChange, onCreated }: Props) {
  const toast = useToast();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [userId, setUserId] = useState("");
  const [kind, setKind] = useState("staff");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  function reset() {
    setName("");
    setUserId("");
    setKind("staff");
    setPhone("");
    setNotes("");
    setFiles([]);
  }

  async function submit() {
    const display = name.trim();
    if (!display) {
      toast.push("请填写姓名");
      return;
    }
    setBusy(true);
    try {
      const p = await api.createPerson({
        display_name: display,
        user_id: userId.trim() || undefined,
        person_kind: kind,
        phone: phone.trim(),
        notes: notes.trim(),
      });
      if (files.length) {
        const up = await api.uploadPersonPhotos(p.user_id, files);
        toast.push(up.rejected?.length ? `入库 ${up.added}，未通过 ${up.rejected.length}` : `入库 ${up.added}`);
      } else {
        toast.push("已建档");
      }
      reset();
      onOpenChange(false);
      onCreated?.();
      navigate(`/people/${p.user_id}`);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      onOpenChange={(v) => {
        if (!v) reset();
        onOpenChange(v);
      }}
      title="新建人员"
      wide
      footer={
        <>
          <button type="button" className="btn" disabled={busy} onClick={() => onOpenChange(false)}>
            取消
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={submit}>
            {busy ? "…" : "保存"}
          </button>
        </>
      }
    >
      <DrawerSection title="基本">
        <label className="field" htmlFor="cp-name">
          姓名
        </label>
        <input id="cp-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="field" htmlFor="cp-kind">
          身份
        </label>
        <select id="cp-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="staff">员工</option>
          <option value="student">学员</option>
          <option value="visitor">访客</option>
        </select>
        <label className="field" htmlFor="cp-uid">
          ID
        </label>
        <input id="cp-uid" className="input" value={userId} onChange={(e) => setUserId(e.target.value)} />
      </DrawerSection>
      <DrawerSection title="联系">
        <label className="field" htmlFor="cp-phone">
          电话
        </label>
        <input id="cp-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <label className="field" htmlFor="cp-notes">
          备注
        </label>
        <textarea id="cp-notes" className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </DrawerSection>
      <DrawerSection
        title="照片"
        action={
          <button type="button" className="btn icon ghost" title="选择照片" aria-label="选择照片" onClick={() => fileRef.current?.click()}>
            <Upload size={16} />
          </button>
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 12))}
        />
        {files.length > 0 ? (
          <ul className="mini-list">
            {files.map((f) => (
              <li key={f.name + f.size}>
                <span className="note">{f.name}</span>
              </li>
            ))}
          </ul>
        ) : (
          <span className="muted">未选择</span>
        )}
      </DrawerSection>
    </Drawer>
  );
}
