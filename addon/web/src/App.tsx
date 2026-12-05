import { lazy, Suspense } from "react";
import { HashRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { ToastProvider } from "@/components/ui/Toast";

const OverviewPage = lazy(() => import("@/pages/OverviewPage").then((m) => ({ default: m.OverviewPage })));
const PeoplePage = lazy(() => import("@/pages/PeoplePage").then((m) => ({ default: m.PeoplePage })));
const PersonDetailPage = lazy(() =>
  import("@/pages/PersonDetailPage").then((m) => ({ default: m.PersonDetailPage })),
);
const CapturePage = lazy(() => import("@/pages/CapturePage").then((m) => ({ default: m.CapturePage })));
const AuditPage = lazy(() => import("@/pages/AuditPage").then((m) => ({ default: m.AuditPage })));
const SpacesPage = lazy(() => import("@/pages/SpacesPage").then((m) => ({ default: m.SpacesPage })));
const SpaceDetailPage = lazy(() =>
  import("@/pages/SpaceDetailPage").then((m) => ({ default: m.SpaceDetailPage })),
);
const AssetsPage = lazy(() => import("@/pages/AssetsPage").then((m) => ({ default: m.AssetsPage })));
const SettingsAiPage = lazy(() =>
  import("@/pages/SettingsAiPage").then((m) => ({ default: m.SettingsAiPage })),
);
const ScenesPage = lazy(() => import("@/pages/ScenesPage").then((m) => ({ default: m.ScenesPage })));
const SceneDetailPage = lazy(() =>
  import("@/pages/ScenesPage").then((m) => ({ default: m.SceneDetailPage })),
);
const AlertsPage = lazy(() => import("@/pages/AlertsPage").then((m) => ({ default: m.AlertsPage })));

function LegacyCaptureRedirect() {
  return <Navigate to="/people" replace />;
}

function LegacyGalleryRedirect() {
  const { userId } = useParams();
  if (userId) return <Navigate to={`/people/${userId}`} replace />;
  return <Navigate to="/people" replace />;
}

function PageFallback() {
  return <div className="page muted" style={{ padding: 24 }}>加载中…</div>;
}

function Workbench() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/overview" replace />} />
          <Route path="/overview" element={<OverviewPage />} />
          <Route path="/spaces" element={<SpacesPage />} />
          <Route path="/spaces/:spaceId" element={<SpaceDetailPage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/people/:userId" element={<PersonDetailPage />} />
          <Route path="/people/:userId/capture" element={<CapturePage />} />
          <Route path="/assets" element={<AssetsPage />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route path="/audit" element={<AuditPage />} />
          <Route path="/scenes" element={<ScenesPage />} />
          <Route path="/scenes/:sceneId" element={<SceneDetailPage />} />
          <Route path="/settings/ai" element={<SettingsAiPage />} />
          <Route path="/gallery" element={<Navigate to="/people" replace />} />
          <Route path="/gallery/:userId" element={<LegacyGalleryRedirect />} />
          <Route path="/capture" element={<LegacyCaptureRedirect />} />
          <Route path="*" element={<Navigate to="/overview" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <HashRouter>
        <Workbench />
      </HashRouter>
    </ToastProvider>
  );
}
