import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import * as Tooltip from "@radix-ui/react-tooltip";
import { Building2, PanelLeftClose, PanelLeft, X } from "lucide-react";
import { NAV, NAV_GROUPS } from "./nav";

const KEY = "smartoffice_sidebar_collapsed";

type Props = {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
};

export function Sidebar({ mobileOpen = false, onMobileClose }: Props) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  });
  const [tablet, setTablet] = useState(false);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const mqTablet = window.matchMedia("(max-width: 900px)");
    const mqMobile = window.matchMedia("(max-width: 760px)");
    const apply = () => {
      setMobile(mqMobile.matches);
      setTablet(mqTablet.matches && !mqMobile.matches);
    };
    apply();
    mqTablet.addEventListener("change", apply);
    mqMobile.addEventListener("change", apply);
    return () => {
      mqTablet.removeEventListener("change", apply);
      mqMobile.removeEventListener("change", apply);
    };
  }, []);

  useEffect(() => {
    if (mobile) {
      document.documentElement.style.setProperty("--sidebar-w", "0px");
      document.documentElement.dataset.sidebar = "drawer";
      return;
    }
    const icon = collapsed || tablet;
    document.documentElement.style.setProperty("--sidebar-w", icon ? "56px" : "200px");
    document.documentElement.dataset.sidebar = icon ? "icon" : "expanded";
  }, [collapsed, tablet, mobile]);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  useEffect(() => {
    if (!mobile || !mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onMobileClose?.();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [mobile, mobileOpen, onMobileClose]);

  const iconMode = !mobile && (collapsed || tablet);
  const drawerOpen = mobile && mobileOpen;

  return (
    <>
      {mobile ? (
        <button
          type="button"
          className={`sidebar-backdrop${drawerOpen ? " open" : ""}`}
          aria-label="关闭导航"
          tabIndex={drawerOpen ? 0 : -1}
          onClick={() => onMobileClose?.()}
        />
      ) : null}

      <aside
        className={[
          "sidebar",
          iconMode ? "icon-mode" : "",
          mobile ? "drawer" : "",
          drawerOpen ? "drawer-open" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        aria-label="主导航"
        aria-hidden={mobile && !drawerOpen ? true : undefined}
      >
        <div className="brand" title="SmartOffice">
          <Building2 size={20} strokeWidth={2.2} />
          {!iconMode ? <span className="brand-text">SmartOffice</span> : null}
          {mobile ? (
            <button
              type="button"
              className="sidebar-close"
              onClick={() => onMobileClose?.()}
              aria-label="关闭"
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          ) : null}
        </div>

        <Tooltip.Provider delayDuration={200}>
          {NAV_GROUPS.map((g) => {
            const items = NAV.filter((n) => n.group === g.id);
            if (!items.length) return null;
            return (
              <div className="nav-group" key={g.id}>
                {!iconMode ? <div className="nav-group-label">{g.label}</div> : null}
                {items.map((item) => {
                  const Icon = item.icon;
                  const link = (
                    <NavLink
                      to={item.path}
                      className={({ isActive }) => `nav-btn${isActive ? " active" : ""}`}
                      aria-label={item.label}
                      onClick={() => {
                        if (mobile) onMobileClose?.();
                      }}
                    >
                      <Icon size={20} strokeWidth={2} />
                      {!iconMode ? <span className="nav-label">{item.label}</span> : null}
                    </NavLink>
                  );
                  if (!iconMode) return <div key={item.id}>{link}</div>;
                  return (
                    <Tooltip.Root key={item.id}>
                      <Tooltip.Trigger asChild>{link}</Tooltip.Trigger>
                      <Tooltip.Portal>
                        <Tooltip.Content className="tooltip" side="right" sideOffset={8}>
                          {item.label}
                          <Tooltip.Arrow style={{ fill: "#0a0e13" }} />
                        </Tooltip.Content>
                      </Tooltip.Portal>
                    </Tooltip.Root>
                  );
                })}
              </div>
            );
          })}
        </Tooltip.Provider>

        <div className="spacer" />
        {!mobile && !tablet ? (
          <button
            type="button"
            className="nav-btn collapse-btn"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
            title={collapsed ? "展开" : "收起"}
          >
            {collapsed ? <PanelLeft size={18} /> : <PanelLeftClose size={18} />}
            {!iconMode ? <span className="nav-label">收起</span> : null}
          </button>
        ) : null}
      </aside>
    </>
  );
}
