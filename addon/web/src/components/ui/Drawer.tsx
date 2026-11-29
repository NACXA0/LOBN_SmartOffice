import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

export function Drawer({
  open,
  onOpenChange,
  title,
  subtitle,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** 稍宽抽屉，适合档案预览 */
  wide?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className={`drawer-content panel${wide ? " drawer-wide" : ""}`}
          aria-describedby={undefined}
        >
          <Dialog.Description className="sr-only">{title}</Dialog.Description>
          <div className="drawer-head">
            <div className="drawer-head-text">
              <Dialog.Title asChild>
                <h2>{title}</h2>
              </Dialog.Title>
              {subtitle ? <div className="drawer-sub">{subtitle}</div> : null}
            </div>
            <Dialog.Close asChild>
              <button type="button" className="btn icon ghost" aria-label="关闭">
                <X size={18} />
              </button>
            </Dialog.Close>
          </div>
          <div className="drawer-body">{children}</div>
          {footer ? <div className="drawer-footer">{footer}</div> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Drawer 内分区：标题 + 内容，避免一坨扁平字段 */
export function DrawerSection({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="drawer-section">
      <div className="drawer-section-head">
        <h3>{title}</h3>
        {action}
      </div>
      <div className="drawer-section-body">{children}</div>
    </section>
  );
}
