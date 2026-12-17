import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type DragEvent } from "react";
import { Badge, Button, Icon, Modal, Select, cx } from "../../design-system";
import { useI18n } from "../../i18n/i18n-context";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { AiPanel } from "./components/AiPanel";
import { ClipInspector } from "./components/ClipInspector";
import { ExportDialog } from "./components/ExportDialog";
import { ImportDialog } from "./components/ImportDialog";
import { MediaLibrary } from "./components/MediaLibrary";
import { PreviewPlayer } from "./components/PreviewPlayer";
import { Timeline } from "./components/Timeline";
import { AUDIO_ACCEPT, VIDEO_ACCEPT } from "./media/validateFile";
import { useMediaLibrary } from "./media/useMediaLibrary";
import { createPlaybackStore } from "./timeline/playbackStore";
import { totalDuration } from "./timeline/timelineMath";
import { findClip, initialHistory, timelineReducer } from "./timeline/timelineReducer";
import { RATIOS, type ExportSettings, type MediaItem, type Ratio, type Track } from "./types";
import "./video-editor.css";

/*
 * Video Editor sahifasi: barcha qismlarni birlashtiradi.
 * Hamma narsa shu brauzerda ishlaydi: fayllar serverga yuborilmaydi, loyiha saqlanmaydi (7-bosqich).
 * AI montaj 8-bosqichda, haqiqiy MP4 eksport 6-bosqichda qo'shiladi.
 */

type MobileTab = "media" | "timeline" | "ai";

export function VideoEditorPage() {
  const { t } = useI18n();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const library = useMediaLibrary();
  const [history, dispatch] = useReducer(timelineReducer, undefined, initialHistory);
  const [store] = useState(createPlaybackStore);
  const tracks = history.present;

  const [projectName, setProjectName] = useState("");
  const [ratio, setRatio] = useState<Ratio>("16:9");
  const [exportSettings, setExportSettings] = useState<ExportSettings>({ resolution: "1080p", fps: 30, quality: "standard" });
  const [selectedMediaId, setSelectedMediaId] = useState("");
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(40);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<MediaItem | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("media");

  const videoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const audioToTimeline = useRef(false);
  const dragDepth = useRef(0);

  const mediaById = useMemo(() => new Map(library.media.map((item) => [item.id, item])), [library.media]);
  const total = totalDuration(tracks);
  // Tanlangan fayl bo'lmasa (yoki o'chirilgan bo'lsa), birinchi tayyor video ko'rsatiladi
  const chosen = mediaById.get(selectedMediaId);
  const sourceItem = chosen?.status === "ready" ? chosen : library.media.find((item) => item.status === "ready" && item.kind === "video");
  const selectedClipExists = selectedClipId !== null && findClip(tracks, selectedClipId) !== null;
  const activeClipId = selectedClipExists ? selectedClipId : null;

  // ---------- Timeline'ga qo'shish ----------
  const addToTimeline = useCallback((item: MediaItem, beforeClipId?: string) => {
    if (item.status !== "ready") return;
    const clipId = crypto.randomUUID();
    dispatch({
      type: "add",
      track: item.kind,
      beforeClipId,
      clip: { id: clipId, mediaId: item.id, inPoint: 0, outPoint: item.duration, volume: 1 },
    });
    setSelectedClipId(clipId);
  }, []);

  function onDropMedia(mediaId: string, track: Track, beforeClipId?: string) {
    const item = mediaById.get(mediaId);
    if (item && item.kind === track) addToTimeline(item, beforeClipId);
  }

  // ---------- Fayl tanlash ----------
  function pickVideo() {
    videoInputRef.current?.click();
  }
  function pickAudio(toTimeline = false) {
    audioToTimeline.current = toTimeline;
    audioInputRef.current?.click();
  }

  function importFromPicker(files: FileList | null, only: "video" | "audio") {
    if (!files) return;
    const toTimeline = only === "audio" && audioToTimeline.current;
    audioToTimeline.current = false;
    library.importFiles(files, { only, onReady: toTimeline ? (item) => addToTimeline(item) : undefined });
  }

  // ---------- Fayl o'chirish ----------
  function requestRemove(item: MediaItem) {
    if (item.status === "processing" || item.status === "error") {
      library.remove(item.id);
      return;
    }
    setPendingRemoval(item);
  }

  function confirmRemove() {
    const item = pendingRemoval;
    setPendingRemoval(null);
    if (!item) return;
    store.setPlaying(false);
    dispatch({ type: "removeMedia", mediaId: item.id });
    library.remove(item.id);
    if (selectedMediaId === item.id) setSelectedMediaId("");
  }

  // ---------- Kompyuterdan fayllarni sudrab tashlash ----------
  const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer.types).includes("Files");

  function onDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    dragDepth.current += 1;
    setFileDragOver(true);
  }
  function onDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setFileDragOver(false);
  }
  function onDrop(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setFileDragOver(false);
    library.importFiles(event.dataTransfer.files);
  }

  // ---------- Klaviatura ----------
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const typing = target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']");
      if (typing || document.querySelector("[aria-modal='true']")) return;
      const mod = event.ctrlKey || event.metaKey;
      if (event.code === "Space" && total > 0) {
        event.preventDefault();
        if (!store.isPlaying() && store.getTime() >= total - 0.01) store.setTime(0);
        store.setPlaying(!store.isPlaying());
      } else if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        dispatch({ type: event.shiftKey ? "redo" : "undo" });
      } else if (mod && event.key.toLowerCase() === "y") {
        event.preventDefault();
        dispatch({ type: "redo" });
      } else if ((event.key === "Delete" || event.key === "Backspace") && activeClipId) {
        event.preventDefault();
        dispatch({ type: "remove", clipId: activeClipId });
        setSelectedClipId(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeClipId, store, total]);

  // Sahifani yopishdan oldin ogohlantirish: ishlar saqlanmaydi
  useEffect(() => {
    if (library.media.length === 0) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [library.media.length]);

  // Boshqa sahifaga o'tilganda ijroni to'xtatish
  useEffect(() => () => store.setPlaying(false), [store]);

  // ---------- Qismlar ----------
  const mediaPanel = (
    <MediaLibrary
      media={library.media}
      selectedId={sourceItem?.id ?? ""}
      onSelect={(item) => setSelectedMediaId(item.id)}
      onAddToTimeline={(item) => addToTimeline(item)}
      onRemove={requestRemove}
      onOpenImport={() => setImportOpen(true)}
      onPickVideo={pickVideo}
      onPickAudio={() => pickAudio()}
    />
  );

  const preview = (
    <PreviewPlayer tracks={tracks} mediaById={mediaById} total={total} store={store} ratio={ratio} sourceItem={sourceItem} onOpenImport={() => setImportOpen(true)} />
  );

  const timeline = (
    <Timeline
      tracks={tracks}
      mediaById={mediaById}
      total={total}
      store={store}
      zoom={zoom}
      onZoom={setZoom}
      selectedClipId={activeClipId}
      onSelectClip={setSelectedClipId}
      dispatch={dispatch}
      onDropMedia={onDropMedia}
      onPickAudioToTimeline={() => pickAudio(true)}
      canUndo={history.past.length > 0}
      canRedo={history.future.length > 0}
    />
  );

  const inspector = (
    <ClipInspector tracks={tracks} selectedClipId={activeClipId} mediaById={mediaById} store={store} dispatch={dispatch} onDeselect={() => setSelectedClipId(null)} />
  );

  const mobileTabs: Array<{ id: MobileTab; label: string; icon: "folder" | "film" | "sparkles"; count?: number }> = [
    { id: "media", label: t("editor.tab.media"), icon: "folder", count: library.media.length },
    { id: "timeline", label: t("editor.tab.timeline"), icon: "film", count: tracks.video.length + tracks.audio.length },
    { id: "ai", label: t("editor.tab.ai"), icon: "sparkles" },
  ];

  return (
    <div className="ve" onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={(event) => hasFiles(event) && event.preventDefault()} onDrop={onDrop}>
      <input ref={videoInputRef} type="file" accept={VIDEO_ACCEPT} multiple hidden onChange={(event) => {
        importFromPicker(event.target.files, "video");
        event.target.value = "";
      }} />
      <input ref={audioInputRef} type="file" accept={AUDIO_ACCEPT} multiple hidden onChange={(event) => {
        importFromPicker(event.target.files, "audio");
        event.target.value = "";
      }} />

      <header className="ve-header">
        <div className="ve-header__titles">
          <input
            className="ve-header__name"
            value={projectName}
            placeholder={t("editor.untitled")}
            onChange={(event) => setProjectName(event.target.value)}
            aria-label={t("editor.projectName")}
            maxLength={80}
          />
          <Badge tone="warning" dot>
            {t("editor.localOnly")}
          </Badge>
        </div>
        <div className="ve-header__actions">
          <Select
            aria-label={t("editor.ratio")}
            value={ratio}
            onChange={(event) => setRatio(event.target.value as Ratio)}
            options={RATIOS.map((value) => ({ value, label: value }))}
            wrapperClassName="ve-header__ratio"
          />
          <Button icon="upload" onClick={() => setImportOpen(true)} className="ve-header__import">
            {t("media.import")}
          </Button>
          <Button variant="primary" icon="download" onClick={() => setExportOpen(true)}>
            {t("editor.export")}
          </Button>
        </div>
      </header>

      {isMobile ? (
        <div className="ve-mobile">
          <div className="ve-mobile__preview">{preview}</div>
          <div className="ve-mobile__tabs" role="tablist" aria-label={t("editor.sections")}>
            {mobileTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`ve-tab-${tab.id}`}
                aria-selected={mobileTab === tab.id}
                aria-controls="ve-mobile-panel"
                className={cx("ve-mobile__tab", mobileTab === tab.id && "is-active")}
                onClick={() => setMobileTab(tab.id)}
              >
                <Icon name={tab.icon} size={18} />
                <span>{tab.label}</span>
                {tab.count ? <span className="ve-mobile__count">{tab.count}</span> : null}
              </button>
            ))}
          </div>
          <div className="ve-mobile__panel" id="ve-mobile-panel" role="tabpanel" aria-labelledby={`ve-tab-${mobileTab}`}>
            {mobileTab === "media" && mediaPanel}
            {mobileTab === "timeline" && (
              <>
                {timeline}
                {inspector}
              </>
            )}
            {mobileTab === "ai" && <AiPanel />}
          </div>
        </div>
      ) : (
        <div className="ve-workspace">
          <div className="ve-col ve-col--left">{mediaPanel}</div>
          <div className="ve-col ve-col--center">
            {preview}
            {timeline}
          </div>
          <div className="ve-col ve-col--right">
            {inspector}
            <AiPanel />
          </div>
        </div>
      )}

      {fileDragOver && (
        <div className="ve-drop-overlay" aria-hidden="true">
          <Icon name="upload" size={40} />
          <p>{t("import.dropOverlay")}</p>
        </div>
      )}

      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onFiles={(files) => library.importFiles(files)}
        onPickVideo={pickVideo}
        onPickAudio={() => pickAudio()}
      />

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        settings={exportSettings}
        onChange={setExportSettings}
        ratio={ratio}
        onRatioChange={setRatio}
        total={total}
      />

      <Modal
        open={pendingRemoval !== null}
        onClose={() => setPendingRemoval(null)}
        title={t("media.removeTitle")}
        description={pendingRemoval ? t("media.removeText", { name: pendingRemoval.name }) : undefined}
        closeLabel={t("common.close")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingRemoval(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" icon="trash" onClick={confirmRemove}>
              {t("common.delete")}
            </Button>
          </>
        }
      />
    </div>
  );
}
