import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type DragEvent } from "react";
import { hrefFor } from "../../app/useRoute";
import { Button, ErrorState, Icon, LoadingState, Modal, Select, cx } from "../../design-system";
import { useI18n } from "../../i18n/i18n-context";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { SaveButton, SaveStatus } from "../projects/SaveBar";
import { useUnsavedWork } from "../projects/unsavedGuard";
import { EditorAiPanel } from "./components/EditorAiPanel";
import { ClipInspector } from "./components/ClipInspector";
import { TextInspector } from "./components/TextInspector";
import { ExportDialog } from "./components/ExportDialog";
import { ImportDialog } from "./components/ImportDialog";
import { MediaLibrary } from "./components/MediaLibrary";
import { PreviewPlayer } from "./components/PreviewPlayer";
import { SubtitlePanel } from "./components/SubtitlePanel";
import { useAutoSubtitles } from "./subtitles/useAutoSubtitles";
import { getEffect, type ChainItem } from "./effects/catalog";
import { buildSpeed } from "./effects/velocity/speedMath.ts";
import { TRANSITION_DEFAULT } from "./effects/transitions/transitions.ts";
import { isTextAnimation, newTextItem, TEXT_MIN_DURATION, DEFAULT_TEXT_DURATION, type TextAnimation } from "./effects/text/textTrack.ts";
import { AppliedEffects } from "./effects/AppliedEffects";
import { EffectsLibrary } from "./effects/EffectsLibrary";
import { KARAOKE_EFFECT } from "./subtitles/karaoke.ts";
import { Timeline } from "./components/Timeline";
import { useExport } from "./export/useExport";
import { AUDIO_ACCEPT, VIDEO_ACCEPT } from "./media/validateFile";
import { useMediaLibrary } from "./media/useMediaLibrary";
import { useVideoProject, type LoadedVideoProject } from "./project/useVideoProject";
import { createPlaybackStore } from "./timeline/playbackStore";
import { totalDuration } from "./timeline/timelineMath";
import { findClip, initialHistory, timelineReducer } from "./timeline/timelineReducer";
import { AUDIO_TRACKS, RATIOS, type AudioTrack, type ExportSettings, type MediaItem, type Ratio, type SubtitleCue, type SubtitleStyle, type Track, DEFAULT_SUBTITLE_STYLE } from "./types";
import "./video-editor.css";

/*
 * Video Editor sahifasi: barcha qismlarni birlashtiradi.
 * Loyiha shu kompyuterdagi lokal serverga saqlanadi (7-bosqich) va "Loyihalarim"dan qayta ochiladi.
 * Haqiqiy MP4 eksport — 6-bosqich, AI montaj — 8-bosqichda.
 */

type MobileTab = "media" | "timeline" | "ai" | "effects";

export function VideoEditorPage() {
  const { t } = useI18n();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const library = useMediaLibrary();
  const [history, dispatch] = useReducer(timelineReducer, undefined, initialHistory);
  const [store] = useState(createPlaybackStore);
  const tracks = history.present.tracks;
  const effects = history.present.effects;
  const texts = history.present.texts;
  const exporter = useExport();
  const [subtitlesOn, setSubtitlesOn] = useState(false);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>(DEFAULT_SUBTITLE_STYLE);
  const activeCues = subtitlesOn ? cues : [];
  const autoSubs = useAutoSubtitles(library.media, tracks);
  const [trialFx, setTrialFx] = useState<ChainItem | null>(null);
  const [leftTab, setLeftTab] = useState<"media" | "effects">("media");

  const [projectName, setProjectName] = useState("");
  const [ratio, setRatio] = useState<Ratio>("16:9");
  const [exportSettings, setExportSettings] = useState<ExportSettings>({ resolution: "1080p", fps: 30, quality: "standard" });
  const [selectedMediaId, setSelectedMediaId] = useState("");
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(40);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<MediaItem | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("media");

  // ---------- Saqlash va ochish ----------
  const { restore } = library;
  const projectState = useMemo(() => ({ ratio, exportSettings, subtitlesOn, subtitleStyle, cues, tracks, effects, texts }), [ratio, exportSettings, subtitlesOn, subtitleStyle, cues, tracks, effects, texts]);
  const onProjectLoaded = useCallback(
    (loaded: LoadedVideoProject) => {
      restore(loaded.media);
      dispatch({ type: "load", tracks: loaded.state.tracks, effects: loaded.state.effects, texts: loaded.state.texts });
      setProjectName(loaded.name);
      setRatio(loaded.state.ratio);
      setExportSettings(loaded.state.exportSettings);
      setSubtitlesOn(loaded.state.subtitlesOn);
      setSubtitleStyle(loaded.state.subtitleStyle);
      setCues(loaded.state.cues);
      setSelectedMediaId("");
      setSelectedClipId(null);
      setSelectedTextId(null);
    },
    [restore],
  );
  const project = useVideoProject({ name: projectName, state: projectState, media: library.media, onLoaded: onProjectLoaded });
  useUnsavedWork(project.hasUnsavedWork);
  const saveRef = useRef(project.save);
  useEffect(() => {
    saveRef.current = project.save;
  }, [project.save]);

  const videoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const audioTarget = useRef<AudioTrack>("audio1");
  const dragDepth = useRef(0);

  const mediaById = useMemo(() => new Map(library.media.map((item) => [item.id, item])), [library.media]);
  const total = totalDuration(tracks);
  // Tanlangan fayl bo'lmasa (yoki o'chirilgan bo'lsa), birinchi tayyor video ko'rsatiladi
  const chosen = mediaById.get(selectedMediaId);
  const sourceItem = chosen?.status === "ready" ? chosen : library.media.find((item) => item.status === "ready" && item.kind === "video");
  const selectedClipExists = selectedClipId !== null && findClip(tracks, selectedClipId) !== null;
  const activeClipId = selectedClipExists ? selectedClipId : null;
  const selectedText = selectedTextId ? texts.find((item) => item.id === selectedTextId) : undefined;

  /** Klip tanlansa, matn tanlovi olib tashlanadi (va aksincha): inspektor bittasini ko'rsatadi. */
  const selectClip = useCallback((clipId: string | null) => {
    setSelectedClipId(clipId);
    setSelectedTextId(null);
  }, []);
  const selectText = useCallback((id: string | null) => {
    setSelectedTextId(id);
    if (id) setSelectedClipId(null);
  }, []);

  /** 405 (effektlar kutubxonasi yoki AI): karaoke yoqiladi yoki oddiy uslubga qaytadi. Rang o'zgarmaydi. */
  const setKaraoke = useCallback((on: boolean) => {
    if (on) setSubtitlesOn(true);
    setSubtitleStyle((style) => (on ? { ...style, preset: "karaoke" } : style.preset === "karaoke" ? { ...style, preset: "plain" } : style));
  }, []);

  // ---------- Matn yo'lagi ----------
  /** Kursor turgan joyga yangi matn (video tugasa — oxiriga sig'diriladi). */
  function addText(animation: TextAnimation = 403) {
    const room = Math.max(0, total - TEXT_MIN_DURATION);
    const start = total > 0 ? Math.min(store.getTime(), room) : 0;
    const end = total > 0 ? Math.max(start + TEXT_MIN_DURATION, Math.min(start + DEFAULT_TEXT_DURATION, total)) : DEFAULT_TEXT_DURATION;
    const item = newTextItem(crypto.randomUUID(), t("text.default"), start, animation, end);
    store.setPlaying(false);
    dispatch({ type: "textAdd", item });
    selectText(item.id);
  }

  // ---------- Timeline'ga qo'shish ----------
  const addToTimeline = useCallback((item: MediaItem, track: Track, beforeClipId?: string) => {
    if (item.status !== "ready") return;
    const clipId = crypto.randomUUID();
    dispatch({
      type: "add",
      track,
      beforeClipId,
      clip: { id: clipId, mediaId: item.id, inPoint: 0, outPoint: item.duration, volume: 1 },
    });
    setSelectedClipId(clipId);
    setSelectedTextId(null);
  }, []);

  function onDropMedia(mediaId: string, track: Track, beforeClipId?: string) {
    const item = mediaById.get(mediaId);
    // Audio yo'lagiga video ham tashlash mumkin: faqat ovozi ishlatiladi
    if (item && (track !== "video" || item.kind === "video")) addToTimeline(item, track, beforeClipId);
  }

  /** Kutubxonadagi + tugmasi: audio birinchi bo'sh yo'lakka tushadi. */
  function addFromLibrary(item: MediaItem) {
    addToTimeline(item, item.kind === "video" ? "video" : (AUDIO_TRACKS.find((track) => tracks[track].length === 0) ?? "audio1"));
  }

  /** Yuklangan video tekshiruvdan o'tishi bilan timeline'ga o'zi tushadi. */
  function importMedia(files: FileList | File[]) {
    library.importFiles(files, {
      onReady: (item) => {
        if (item.kind === "video") addToTimeline(item, "video");
      },
    });
  }

  // ---------- Fayl tanlash ----------
  function pickVideo() {
    videoInputRef.current?.click();
  }
  function pickAudio(track: AudioTrack) {
    audioTarget.current = track;
    audioInputRef.current?.click();
  }

  function importFromPicker(files: FileList | null, only: "video" | "audio") {
    if (!files) return;
    const track: Track = only === "audio" ? audioTarget.current : "video";
    library.importFiles(files, { only, onReady: (item) => addToTimeline(item, track) });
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
    importMedia(event.dataTransfer.files);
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
      } else if ((event.key === "Delete" || event.key === "Backspace") && selectedTextId) {
        event.preventDefault();
        dispatch({ type: "textRemove", id: selectedTextId });
        setSelectedTextId(null);
      } else if ((event.key === "Delete" || event.key === "Backspace") && activeClipId) {
        event.preventDefault();
        dispatch({ type: "remove", clipId: activeClipId });
        setSelectedClipId(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeClipId, selectedTextId, store, total]);

  // Ctrl+S — saqlash (matn yozayotganda ham ishlaydi)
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

  // Boshqa sahifaga o'tilganda ijroni to'xtatish
  useEffect(() => () => store.setPlaying(false), [store]);

  // ---------- Qismlar ----------
  const mediaPanel = (
    <MediaLibrary
      media={library.media}
      selectedId={sourceItem?.id ?? ""}
      onSelect={(item) => setSelectedMediaId(item.id)}
      onAddToTimeline={addFromLibrary}
      onRemove={requestRemove}
      onOpenImport={() => setImportOpen(true)}
      onPickVideo={pickVideo}
      tracks={tracks}
      onPickAudio={pickAudio}
      onRemoveClip={(clipId) => dispatch({ type: "remove", clipId })}
    />
  );

  const preview = (
    <PreviewPlayer tracks={tracks} mediaById={mediaById} total={total} store={store} ratio={ratio} sourceItem={sourceItem} onOpenImport={() => setImportOpen(true)} subtitles={activeCues} subtitleStyle={subtitleStyle} effects={effects} trial={trialFx} texts={texts} />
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
      onSelectClip={selectClip}
      texts={texts}
      selectedTextId={selectedText ? selectedText.id : null}
      onSelectText={selectText}
      onAddText={() => addText()}
      dispatch={dispatch}
      onDropMedia={onDropMedia}
      onPickAudioToTimeline={pickAudio}
      canUndo={history.past.length > 0}
      canRedo={history.future.length > 0}
      subtitles={subtitlesOn ? cues : undefined}
    />
  );

  const inspector = selectedText ? (
    <TextInspector key={selectedText.id} item={selectedText} store={store} dispatch={dispatch} onDeselect={() => setSelectedTextId(null)} />
  ) : (
    <ClipInspector tracks={tracks} selectedClipId={activeClipId} mediaById={mediaById} store={store} dispatch={dispatch}
      onDeselect={() => setSelectedClipId(null)}
      importFile={(file, onReady) => library.importFiles([file], { onReady })}
    />
  );

  const aiPanel = <EditorAiPanel media={library.media} tracks={tracks} effects={effects} texts={texts} dispatch={dispatch} onSubtitles={setSubtitlesOn} onKaraoke={setKaraoke} onBeforeEdit={() => store.setPlaying(false)} />;

  const selectedVideoIndex = activeClipId ? tracks.video.findIndex((clip) => clip.id === activeClipId) : -1;
  const effectsPanel = (
    <EffectsLibrary
      selectedClipId={selectedVideoIndex >= 0 ? activeClipId : null}
      selectedClipLabel={selectedVideoIndex >= 0 ? t("fx.clipN", { n: selectedVideoIndex + 1 }) : undefined}
      selectedClipIsLast={selectedVideoIndex >= 0 && selectedVideoIndex === tracks.video.length - 1}
      hasTimeline={tracks.video.length > 0}
      trial={trialFx}
      onTrial={setTrialFx}
      onApply={(effectId, params, scope) => {
        if (effectId === KARAOKE_EFFECT) {
          setKaraoke(true);
          return;
        }
        if (isTextAnimation(effectId)) {
          // Matn effekti: kursor turgan joyga shu animatsiyali yangi matn
          addText(effectId);
          return;
        }
        if (getEffect(effectId)?.category === "transition") {
          // O'tish klip oxiriga; "hammasi" — oxirgisidan boshqa barcha video kliplar (bitta Undo qadami)
          const clipIds = scope.kind === "clip" ? [scope.clipId] : tracks.video.slice(0, -1).map((clip) => clip.id);
          dispatch({ type: "transition", clipIds, transition: { id: effectId, duration: params.duration ?? TRANSITION_DEFAULT } });
          return;
        }
        if (getEffect(effectId)?.category === "velocity") {
          // Tezlik klipning o'ziga yoziladi; "butun video" — barcha video kliplar, bitta Undo qadami
          const speed = buildSpeed(effectId, params);
          const clipIds = scope.kind === "clip" ? [scope.clipId] : tracks.video.map((clip) => clip.id);
          if (speed) dispatch({ type: "speed", clipIds, speed });
          return;
        }
        dispatch({ type: "effectAdd", effect: { id: crypto.randomUUID(), effectId, params, scope, enabled: true } });
      }}
    />
  );
  const appliedPanel = <AppliedEffects effects={effects} videoClips={tracks.video} dispatch={dispatch} />;

  const subtitlePanel = <SubtitlePanel enabled={subtitlesOn} onEnabled={setSubtitlesOn} cues={cues} onCues={setCues} store={store} auto={autoSubs} subtitleStyle={subtitleStyle} onSubtitleStyle={setSubtitleStyle} />;

  const mobileTabs: Array<{ id: MobileTab; label: string; icon: "folder" | "film" | "sparkles" | "palette"; count?: number }> = [
    { id: "media", label: t("editor.tab.media"), icon: "folder", count: library.media.length },
    { id: "timeline", label: t("editor.tab.timeline"), icon: "film", count: Object.values(tracks).reduce((sum, clips) => sum + clips.length, 0) },
    { id: "effects", label: t("fx.tab"), icon: "palette", count: effects.length },
    { id: "ai", label: t("editor.tab.ai"), icon: "sparkles" },
  ];

  if (project.loading) {
    return (
      <div className="ve">
        <LoadingState title={t("project.loading")} description={t("project.loadingDesc")} />
      </div>
    );
  }
  if (project.loadError) {
    return (
      <div className="ve">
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
          <SaveStatus state={project.saveState} progress={project.progress} />
        </div>
        <div className="ve-header__actions">
          <SaveButton state={project.saveState} onSave={() => void project.save()} disabled={!project.hasUnsavedWork && project.saveState === "new"} />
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
          {/* Ko'rish oynasi va bo'lim tablari birga tepada turadi: tablar oyna ostiga kirib yashirinmaydi */}
          <div className={cx("ve-mobile__top", mobileTab === "ai" && "is-compact")}>
          {/* Media bo'limida ko'rish oynasi kerak emas: u faqat fayllar ro'yxati */}
          {mobileTab !== "media" && <div className="ve-mobile__preview">{preview}</div>}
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
          </div>
          <div className="ve-mobile__panel" id="ve-mobile-panel" role="tabpanel" aria-labelledby={`ve-tab-${mobileTab}`}>
            {mobileTab === "media" && mediaPanel}
            {mobileTab === "timeline" && (
              <>
                {timeline}
                {inspector}
                {subtitlePanel}
              </>
            )}
            {mobileTab === "effects" && (
              <>
                {appliedPanel}
                {effectsPanel}
              </>
            )}
            {mobileTab === "ai" && aiPanel}
          </div>
        </div>
      ) : (
        <div className="ve-workspace">
          <div className="ve-col ve-col--left">
            <div className="segmented ve-left-tabs" role="group" aria-label={t("editor.sections")}>
              <button type="button" aria-pressed={leftTab === "media"} onClick={() => setLeftTab("media")}>
                {t("editor.tab.media")}
              </button>
              <button type="button" aria-pressed={leftTab === "effects"} onClick={() => setLeftTab("effects")}>
                {t("fx.tab")}
              </button>
            </div>
            {leftTab === "media" ? mediaPanel : effectsPanel}
          </div>
          <div className="ve-col ve-col--center">
            {preview}
            {timeline}
          </div>
          <div className="ve-col ve-col--right">
            {inspector}
            {appliedPanel}
            {subtitlePanel}
            {aiPanel}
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
        onFiles={importMedia}
        onPickVideo={pickVideo}
      />

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        settings={exportSettings}
        onChange={setExportSettings}
        ratio={ratio}
        onRatioChange={setRatio}
        total={total}
        exporter={exporter}
        onStart={() => {
          store.setPlaying(false);
          void exporter.start({ tracks, mediaById, ratio, settings: exportSettings, subtitles: activeCues, subtitleStyle, effects, texts });
        }}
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
