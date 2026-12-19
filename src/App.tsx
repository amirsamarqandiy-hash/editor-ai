import { ToastProvider } from "./design-system";
import { I18nProvider } from "./i18n/I18nProvider";
import { useI18n } from "./i18n/i18n-context";
import { AppShell } from "./app/AppShell";
import { useRoute } from "./app/useRoute";
import type { RouteId } from "./app/routes";
import { HomePage } from "./pages/HomePage";
import { ComingSoonPage } from "./pages/ComingSoonPage";
import { SettingsPage } from "./pages/SettingsPage";
import { DesignSystemPage } from "./pages/DesignSystemPage";
import { VideoEditorPage } from "./features/video-editor/VideoEditorPage";
import { MotionStudioPage } from "./features/motion-studio/MotionStudioPage";
import { Motion2dPage } from "./features/motion2d/Motion2dPage";
import { NavigationGuard } from "./features/projects/NavigationGuard";
import { ProjectsPage } from "./features/projects/ProjectsPage";
import "./pages/pages.css";

function CurrentPage({ route }: { route: RouteId }) {
  switch (route) {
    case "home":
      return <HomePage />;
    case "editor":
      return <VideoEditorPage />;
    case "motion":
      return <MotionStudioPage />;
    case "motion2d":
      return <Motion2dPage />;
    case "projects":
      return <ProjectsPage />;
    case "templates":
      return <ComingSoonPage titleKey="nav.templates" descriptionKey="templates.desc" icon="template" stage={12} />;
    case "billing":
      return <ComingSoonPage titleKey="nav.billing" descriptionKey="billing.desc" icon="coins" stage={11} noticeKey="billing.notice" />;
    case "account":
      return <ComingSoonPage titleKey="nav.account" descriptionKey="account.desc" icon="user" stage={11} />;
    case "settings":
      return <SettingsPage />;
    case "design":
      return <DesignSystemPage />;
  }
}

function Root() {
  const { t } = useI18n();
  const route = useRoute();
  return (
    <ToastProvider closeLabel={t("common.close")}>
      <AppShell current={route}>
        <CurrentPage route={route} />
      </AppShell>
      <NavigationGuard />
    </ToastProvider>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <Root />
    </I18nProvider>
  );
}
