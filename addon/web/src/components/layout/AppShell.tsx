import { useCallback, useState } from "react";
import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { MobileTopBar } from "./MobileTopBar";
import { StatusBar } from "./StatusBar";
import { AssistantDrawer } from "@/components/AssistantDrawer";

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  return (
    <div className="app-shell">
      <MobileTopBar onOpenMenu={openDrawer} />
      <Sidebar mobileOpen={drawerOpen} onMobileClose={closeDrawer} />
      <main className="main">
        <Outlet />
      </main>
      <StatusBar />
      <AssistantDrawer />
    </div>
  );
}
