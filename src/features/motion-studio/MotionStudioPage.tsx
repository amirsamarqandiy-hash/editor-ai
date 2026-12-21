import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hrefFor } from "../../app/useRoute";
import { Button, ErrorState, Icon, LoadingState, cx } from "../../design-system";
import { useI18n } from "../../i18n/i18n-context";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { SaveButton, SaveStatus } from "../projects/SaveBar";
import { useUnsavedWork } from "../projects/unsavedGuard";
import { AiPanel } from "../video-editor/components/AiPanel";
import { useImageAssets } from "./assets/useImageAssets";
import { useVideoAsset } from "./assets/useVideoAsset";
import { MotionAiPanel, type MotionChanges } from "./components/MotionAiPanel";
import { MotionPreview } from "./components/MotionPreview";
import { useAiStatus } from "../../services/aiApi";
import { useBlenderRender, type RenderTarget } from "./render/useBlenderRender";
import { GpuPaymentDialog } from "./components/GpuPaymentDialog";
import { RenderDialog } from "./components/RenderDialog";
import { SettingsPanel } from "./components/SettingsPanel";
import { SourcePanel, type SourceMode } from "./components/SourcePanel";
import type { FrameAssets } from "./preview/drawFrame";
import { useMotionProject, type LoadedMotionProject } from "./project/useMotionProject";
import { getTemplate, initialSettings, switchTemplate } from "./templates";
import type { MotionRatio, MotionSettings, RenderSettings, TemplateId } from "./types";
import "./motion-studio.css";

/*
 * 3D Motion Studio sahifasi (4-bosqich: interfeys).
 * Ko'rinish brauzerda taxminiy chiziladi; "Render" tugmasi haqiqiy Blender renderni ishga tushiradi (9-bosqich).
 * Loyiha shu kompyuterdagi lokal serverga saqlanadi (7-bosqich). AI orqali yaratish 10-bosqichda.
 */

type MobileTab = "source" | "settings" | "ai";

export function MotionStudioPage() {
  const { t } = useI18n();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const [settings, setSettings] = useState<MotionSettings>(() => initialSettings(t));
  const [renderSettings, setRenderSettings] = useState<RenderSettings>({ resolution: "1080p", fps: 30, quality: "draft" });
  const [projectName, setProjectName] = useState("");
  const [renderOpen, setRenderOpen] = useState(false);
  const [gpuOpen, setGpuOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("source");
  const images = useImageAssets();
  const video = useVideoAsset();
  const renderer = useBlenderRender();
  const aiConfigured = useAiStatus()?.configured === true;
  const [renderTarget, setRenderTarget] = useState<RenderTarget>("local");
  const [beforeAi, setBeforeAi] = useState<MotionSettings | null>(null);

  // ---------- Saqlash va ochish ----------
  const { setFile: setImageFile } = images;
  const assets = useMemo(() => ({ logo: images.state.logo.asset, product: images.state.product.asset }), [images.state.logo.asset, images.state.product.asset]);
  const projectState = useMemo(() => ({ settings, renderSettings }), [settings, renderSettings]);
  const onProjectLoaded = useCallback(
    (loaded: LoadedMotionProject) => {
      setSettings(loaded.state.settings);
      setRenderSettings(loaded.state.renderSettings);
      setProjectName(loaded.name);
      for (const [slot, file] of Object.entries(loaded.files)) void setImageFile(slot as "logo" | "product", file);
    },
    [setImageFile],
  );
  const project = useMotionProject({
    name: projectName,
    state: projectState,
    assets,
    assetsLoading: images.state.logo.loading || images.state.product.loading,
    onLoaded: onProjectLoaded,
  });
  const rendering = renderer.state.status === "uploading" || renderer.state.status === "preparing" || renderer.state.status === "rendering";
  // Render ketayotganda sahifadan chiqib ketilsa u to'xtaydi: shuning uchun ogohlantiramiz
  useUnsavedWork(project.hasUnsavedWork || rendering);
  const saveRef = useRef(project.save);
  useEffect(() => {
    saveRef.current = project.save;
  }, [project.save]);
  // Ctrl+S — saqlash
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveRef.current();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const template = getTemplate(settings.template);
  const videoAsset = template.usesVideo ? video.state.asset : undefined;
  const frameAssets = useMemo<FrameAssets>(
    () => ({
      logo: template.slots.includes("logo") ? images.state.logo.asset?.image : undefined,
      product: template.slots.includes("product") ? images.state.product.asset?.image : undefined,
      video: videoAsset?.video,
    }),
    [template, images.state.logo.asset, images.state.product.asset, videoAsset],
  );

  // Yangi video: nisbat videoning o'ziga moslanadi, davomiylik videodan oshmaydi
  // Manba: rasm → rasmning o'zi 3D harakatlanadi; video → video ustiga effekt
  const mode: SourceMode = settings.template === "video-fx" ? "video" : "image";
  const selectTemplate = (id: TemplateId) => setSettings((prev) => (prev.template === id ? prev : switchTemplate(prev, id, t)));
  const pickImage = (file: File) => {
    if (!template.usesImage) selectTemplate("story");
    void images.setFile("product", file);
  };
  const pickVideo = async (file: File) => {
    selectTemplate("video-fx");
    const loaded = await video.setFile(file);
    if (!loaded) return;
    const { width, height, duration } = loaded;
    const ratio: MotionRatio = width > height * 1.2 ? "16:9" : height > width * 1.2 ? "9:16" : "1:1";
    const longest = Math.max(1, Math.min(15, Math.floor(duration)));
    setSettings((prev) => (getTemplate(prev.template).usesVideo ? { ...prev, ratio, duration: Math.min(prev.duration, longest) } : prev));
  };

  const update = (patch: Partial<MotionSettings>) => setSettings((prev) => ({ ...prev, ...patch }));

  const source = (
    <SourcePanel
      mode={mode}
      image={images.state.product}
      video={video.state}
      onPickImage={pickImage}
      onPickVideo={(file) => void pickVideo(file)}
      onClearImage={() => images.clear("product")}
      onClearVideo={video.clear}
      onModeChange={(next) => selectTemplate(next === "video" ? "video-fx" : "story")}
    />
  );
  const preview = <MotionPreview settings={settings} assets={frameAssets} />;
  const settingsPanel = (
    <SettingsPanel
      settings={settings}
      onChange={update}
      assets={images.state}
      onPickAsset={images.setFile}
      onClearAsset={images.clear}
      videoDuration={video.state.asset?.duration}
      onTemplate={selectTemplate}
    />
  );
  // AI o'zgartirishi: avvalgi holat saqlanadi, "Qaytarish" bilan tiklanadi
  const applyAi = (changes: MotionChanges) => {
    setBeforeAi((saved) => saved ?? settings);
    setSettings((prev) => {
      const base = changes.template && changes.template !== prev.template ? switchTemplate(prev, changes.template, t) : prev;
      const { colors, template, ...rest } = changes;
      return { ...base, ...rest, template: template ?? base.template, colors: { ...base.colors, ...colors } };
    });
  };
  const ai = aiConfigured ? (
    <MotionAiPanel
      settings={settings}
      assets={{ logo: images.state.logo.asset?.name, product: images.state.product.asset?.name, video: video.state.asset?.name }}
      onApply={applyAi}
      canUndo={beforeAi !== null}
      onUndo={() => {
        if (beforeAi) setSettings(beforeAi);
        setBeforeAi(null);
      }}
    />
  ) : (
    <AiPanel
      suggestions={["motion.ai.suggestion.image3d", "motion.ai.suggestion.imageFloat", "motion.ai.suggestion.videoFx"]}
      subtitleKey="motion.ai.subtitle"
      noticeKey="motion.ai.notConnected"
      replyKey="motion.ai.reply"
    />
  );

  const mobileTabs: Array<{ id: MobileTab; label: string; icon: "upload" | "settings" | "sparkles" }> = [
    { id: "source", label: t("motion.tab.source"), icon: "upload" },
    { id: "settings", label: t("motion.tab.settings"), icon: "settings" },
    { id: "ai", label: t("editor.tab.ai"), icon: "sparkles" },
  ];

  if (project.loading) {
    return (
      <div className="ms">
        <LoadingState title={t("project.loading")} description={t("project.loadingDesc")} />
      </div>
    );
  }
  if (project.loadError) {
    return (
      <div className="ms">
        <ErrorState
          title={t("project.error.title")}
          description={t(project.loadError)}
          action={
            <>
              <Button variant="primary" onClick={project.retryLoad}>
                {t("project.retry")}
              </Button>
              <a className="ds-btn ds-btn--ghost ds-btn--md" href={hrefFor("projects")}>
                {t("project.backToList")}
              </a>
            </>
          }
        />
      </div>
    );
  }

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
          <SaveStatus state={project.saveState} progress={project.progress} />
        </div>
        <div className="ve-header__actions">
          <SaveButton state={project.saveState} onSave={() => void project.save()} disabled={!project.hasUnsavedWork && project.saveState === "new"} />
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
            {mobileTab === "source" && source}
            {mobileTab === "settings" && settingsPanel}
            {mobileTab === "ai" && ai}
          </div>
        </div>
      ) : (
        <div className="ms-workspace">
          <div className="ms-col ms-col--left">{source}</div>
          <div className="ms-col ms-col--center">
            {preview}
            {ai}
          </div>
          <div className="ms-col ms-col--right">{settingsPanel}</div>
        </div>
      )}

      <RenderDialog
        open={renderOpen}
        onClose={() => setRenderOpen(false)}
        motion={settings}
        settings={renderSettings}
        onChange={setRenderSettings}
        renderer={renderer}
        missingProduct={settings.template === "product-spin" && !images.state.product.asset}
        missingImage={Boolean(template.usesImage) && !images.state.product.asset}
        headlineOptional={Boolean(template.usesImage || template.usesVideo)}
        missingVideo={Boolean(template.usesVideo) && !video.state.asset}
        videoTemplate={Boolean(template.usesVideo)}
        target={renderTarget}
        onTargetChange={setRenderTarget}
        onOpenGpu={() => {
          setRenderOpen(false);
          setGpuOpen(true);
        }}
        onStart={() =>
          void renderer.start({
            target: renderTarget,
            motion: settings,
            settings: renderSettings,
            logo: images.state.logo.asset,
            product: images.state.product.asset,
            video: videoAsset?.file,
          })
        }
      />
      <GpuPaymentDialog
        open={gpuOpen}
        onClose={() => {
          setGpuOpen(false);
          renderer.refresh();
          setRenderOpen(true);
        }}
        onSaved={renderer.refresh}
      />
    </div>
  );
}
