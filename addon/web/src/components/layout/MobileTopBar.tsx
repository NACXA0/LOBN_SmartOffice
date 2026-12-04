import { Building2, Menu } from "lucide-react";

type Props = {
  onOpenMenu: () => void;
  title?: string;
};

export function MobileTopBar({ onOpenMenu, title = "SmartOffice" }: Props) {
  return (
    <header className="mobile-topbar" aria-label="顶栏">
      <button
        type="button"
        className="mobile-topbar-menu"
        onClick={onOpenMenu}
        aria-label="打开导航"
      >
        <Menu size={22} strokeWidth={2.2} />
      </button>
      <div className="mobile-topbar-brand">
        <Building2 size={18} strokeWidth={2.2} />
        <span>{title}</span>
      </div>
    </header>
  );
}
