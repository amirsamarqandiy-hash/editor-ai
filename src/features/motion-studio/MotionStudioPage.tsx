import { useMemo, useState } from "react";
import { Badge, Button, Icon, cx } from "../../design-system";
import { useI18n } from "../../i18n/i18n-context";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { AiPanel } from "../video-editor/components/AiPanel";
import { useImageAssets } from "./assets/useImageAssets";
import { MotionPreview } from "./components/MotionPreview";
import { RenderDialog } from "./components/RenderDialog";
import { SettingsPanel } from "./components/SettingsPanel";
import { TemplatePicker } from "./components/TemplatePicker";
import type { FrameAssets } from "./preview/drawFrame";
import { getTemplate, initialSettings, switchTemplate } from "./templates";
import type { MotionSettings, RenderSettings } from "./types";
import "./motion-studio.css";

/*
 * 3D Motion Studio sahifasi (4-bosqich: interfeys).
 * Ko'rinish brauzerda taxminiy chiziladi. Haqiqiy Blender render: sinov 5-bosqichda, ulanish 9-bosqichda.
 * Loyiha saqlanmaydi (7-bosqich). AI orqali yaratish 10-bosqichda.
 */

type MobileTab = "templates" | "settings" | "ai";

export function MotionStudioPage() {
  const { t } = useI18n();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const [settings, setSettings] = useState<MotionSettings>(() => initialSettings(t));
  const [renderSettings, setRenderSettings] = useState<RenderSettings>({ resolution: "1080p", fps: 30, quality: "draft" });
  const [projectName, setProjectName] = useState("");
  const [renderOpen, setRenderOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("templates");
  const images = useImageAssets();

  const template = getTemplate(settings.template);
  const frameAssets = useMemo<FrameAssets>(
    () => ({
      logo: template.slots.includes("logo") ? images.state.logo.asset?.image : undefined,
      product: template.slots.includes("product") ? images.state.product.asset?.image : undefined,
    }),
    [template, images.state.logo.asset, images.state.product.asset],
  );

  const update = (patch: Partial<MotionSettings>) => setSettings((prev) => ({ ...prev, ...patch }));

  const templates = <TemplatePicker value={settings.template} colors={settings.colors} onChange={(id) => setSettings((prev) => switchTemplate(prev, id, t))} />;
  const preview = <MotionPreview settings={settings} assets={frameAssets} />;
  const settingsPanel = (
    <SettingsPanel settings={settings} onChange={update} assets={images.state} onPickAsset={images.setFile} onClearAsset={images.clear} />
  );
  const ai = (
    <AiPanel
      suggestions={["motion.ai.suggestion.logo", "motion.ai.suggestion.product", "motion.ai.suggestion.sale"]}
      subtitleKey="motion.ai.subtitle"
      noticeKey="motion.ai.notConnected"
      replyKey="motion.ai.reply"
    />
  );

  const mobileTabs: Array<{ id: MobileTab; label: string; icon: "template" | "settings" | "sparkles" }> = [
    { id: "templates", label: t("motion.tab.templates"), icon: "template" },
    { id: "settings", label: t("motion.tab.settings"), icon: "settings" },
    { id: "ai", label: t("editor.tab.ai"), icon: "sparkles" },
  ];

  return (
    <div className="ms">
      <header className="ve-header ms-header">
        <div className="ve-header__titles">
          <input
            className="ve-header__name"
            value={projectName}
            placeholder={t("motion.untitled")}
            onChange={(event) => setProjectName(event.target.value)}
            aria-label={t("editor.projectName")}
            maxLength={80}
          />
          <Badge tone="warning" dot>
            {t("editor.localOnly")}
          </Badge>
        </div>
        <div className="ve-header__actions">
          <Button variant="primary" icon="cube" onClick={() => setRenderOpen(true)}>
            {t("motion.render.button")}
          </Button>
        </div>
      </header>

      {isMobile ? (
        <div className="ms-mobile">
          <div className="ms-mobile__preview">{preview}</div>
          <div className="ve-mobile__tabs" role="tablist" aria-label={t("motion.sections")}>
            {mobileTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`ms-tab-${tab.id}`}
                aria-selected={mobileTab === tab.id}
                aria-controls="ms-mobile-panel"
                className={cx("ve-mobile__tab", mobileTab === tab.id && "is-active")}
                onClick={() => setMobileTab(tab.id)}
              >
                <Icon name={tab.icon} size={18} />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
          <div className="ms-mobile__panel" id="ms-mobile-panel" role="tabpanel" aria-labelledby={`ms-tab-${mobileTab}`}>
            {mobileTab === "templates" && templates}
            {mobileTab === "settings" && settingsPanel}
            {mobileTab === "ai" && ai}
          </div>
        </div>
      ) : (
        <div className="ms-workspace">
          <div className="ms-col ms-col--left">{templates}</div>
          <div className="ms-col ms-col--center">
            {preview}
            {ai}
          </div>
          <div className="ms-col ms-col--right">{settingsPanel}</div>
        </div>
      )}

      <RenderDialog open={renderOpen} onClose={() => setRenderOpen(false)} motion={settings} settings={renderSettings} onChange={setRenderSettings} />
    </div>
  );
}
