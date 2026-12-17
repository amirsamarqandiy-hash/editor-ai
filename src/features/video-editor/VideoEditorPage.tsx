import { useEffect, useRef, useState, type DragEvent } from "react";
import { Badge, Button, EmptyState, Icon, IconButton, Modal, Notice, Select, cx, useToast } from "../../design-system";
import { useI18n } from "../../i18n/i18n-context";
import "./video-editor.css";

/*
 * Video Editor (1-bosqichdagi App.tsx dan ko'chirildi, mantiq saqlangan).
 * Hozircha hammasi faqat brauzer xotirasida ishlaydi: server, AI va eksport ulanmagan.
 * To'liq interfeys 3-bosqichda quriladi.
 */

type MediaItem = {
  id: string;
  name: string;
  url: string;
  file: File;
  type: "video" | "audio";
};

type Clip = {
  id: string;
  mediaId: string;
};

type Track = "video" | "audio";

const RATIOS = ["16:9", "9:16", "1:1"] as const;
type Ratio = (typeof RATIOS)[number];

export function VideoEditorPage() {
  const { t } = useI18n();
  const toast = useToast();

  const [media, setMedia] = useState<MediaItem[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState("");
  const [videoClips, setVideoClips] = useState<Clip[]>([]);
  const [audioClips, setAudioClips] = useState<Clip[]>([]);
  const [ratio, setRatio] = useState<Ratio>("16:9");
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<string[]>([]);
  const [pendingRemoval, setPendingRemoval] = useState<MediaItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const audioToTimelineRef = useRef(false);
  const mediaRef = useRef<MediaItem[]>([]);

  const videos = media.filter((item) => item.type === "video");
  const audios = media.filter((item) => item.type === "audio");
  const selectedVideo = videos.find((item) => item.id === selectedVideoId);

  useEffect(() => {
    mediaRef.current = media;
  }, [media]);

  // Sahifadan chiqilganda brauzer xotirasidagi fayl havolalarini tozalash
  useEffect(() => {
    return () => {
      mediaRef.current.forEach((item) => URL.revokeObjectURL(item.url));
    };
  }, []);

  function openFilePicker() {
    fileInputRef.current?.click();
  }

  /** `toTimeline` — tanlangan audio darhol timeline'ning audio yo'lagiga ham qo'yiladi. */
  function openAudioPicker(toTimeline = false) {
    audioToTimelineRef.current = toTimeline;
    audioInputRef.current?.click();
  }

  /** `audioOnly` — "Audio qo'shish" tugmasi orqali tanlangan fayllar uchun: faqat audio qabul qilinadi. */
  function uploadFiles(files: FileList | null, audioOnly = false) {
    if (!files || files.length === 0) return;

    const all = Array.from(files);
    const accepted = all.filter((file) => file.type.startsWith("audio/") || (!audioOnly && file.type.startsWith("video/")));
    const rejectedCount = all.length - accepted.length;

    if (rejectedCount > 0) {
      toast.show({
        title: t("media.rejected", { n: rejectedCount }),
        description: t(audioOnly ? "media.rejectedAudioDesc" : "media.rejectedDesc"),
        tone: "warning",
      });
    }
    if (accepted.length === 0) return;

    const newItems: MediaItem[] = accepted.map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      url: URL.createObjectURL(file),
      file,
      type: file.type.startsWith("video/") ? "video" : "audio",
    }));

    setMedia((old) => [...old, ...newItems]);
    toast.show({ title: t("media.added", { n: newItems.length }), tone: "success" });

    const firstVideo = newItems.find((item) => item.type === "video");
    if (firstVideo) setSelectedVideoId((current) => current || firstVideo.id);

    if (audioOnly && audioToTimelineRef.current) {
      newItems.forEach(addToTimeline);
    }
    audioToTimelineRef.current = false;
  }

  function addToTimeline(item: MediaItem) {
    const clip: Clip = { id: crypto.randomUUID(), mediaId: item.id };
    if (item.type === "video") setVideoClips((old) => [...old, clip]);
    else setAudioClips((old) => [...old, clip]);
  }

  function confirmRemoval() {
    const item = pendingRemoval;
    if (!item) return;
    setPendingRemoval(null);

    URL.revokeObjectURL(item.url);
    const remaining = media.filter((m) => m.id !== item.id);
    setMedia(remaining);
    if (selectedVideoId === item.id) {
      setSelectedVideoId(remaining.find((m) => m.type === "video")?.id ?? "");
    }
    setVideoClips((old) => old.filter((clip) => clip.mediaId !== item.id));
    setAudioClips((old) => old.filter((clip) => clip.mediaId !== item.id));
  }

  function setterFor(track: Track) {
    return track === "video" ? setVideoClips : setAudioClips;
  }

  function handleMediaDrop(event: DragEvent<HTMLDivElement>, track: Track) {
    event.preventDefault();
    const item = media.find((m) => m.id === event.dataTransfer.getData("mediaId"));
    if (!item || item.type !== track) return;
    addToTimeline(item);
  }

  function reorderClips(event: DragEvent<HTMLDivElement>, targetId: string, track: Track) {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer.getData("clipTrack") !== track) return;
    const draggedId = event.dataTransfer.getData("clipId");
    if (!draggedId || draggedId === targetId) return;

    setterFor(track)((old) => {
      const from = old.findIndex((c) => c.id === draggedId);
      const to = old.findIndex((c) => c.id === targetId);
      if (from < 0 || to < 0) return old;
      const updated = [...old];
      const [moved] = updated.splice(from, 1);
      updated.splice(to, 0, moved);
      return updated;
    });
  }

  function moveClip(clipId: string, track: Track, direction: -1 | 1) {
    setterFor(track)((old) => {
      const index = old.findIndex((c) => c.id === clipId);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= old.length) return old;
      const updated = [...old];
      [updated[index], updated[next]] = [updated[next], updated[index]];
      return updated;
    });
  }

  function removeClip(clipId: string, track: Track) {
    setterFor(track)((old) => old.filter((clip) => clip.id !== clipId));
  }

  function getMediaName(mediaId: string) {
    return media.find((item) => item.id === mediaId)?.name ?? "—";
  }

  function sendPrompt() {
    const text = prompt.trim();
    if (!text) return;
    setMessages((old) => [...old, text]);
    setPrompt("");
  }

  function renderTrack(track: Track, clips: Clip[]) {
    return (
      <div className="ve-track" onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleMediaDrop(event, track)}>
        <div className={cx("ve-track__label", `ve-track__label--${track}`)}>
          <Icon name={track === "video" ? "film" : "music"} size={16} />
          <span>{t(track === "video" ? "timeline.video" : "timeline.audio")}</span>
        </div>
        <div className="ve-track__content">
          {clips.length === 0 ? (
            <div className="ve-track__empty">
              <span>{t(track === "video" ? "timeline.dropVideo" : "timeline.dropAudio")}</span>
              {track === "audio" && (
                <Button size="sm" icon="music" onClick={() => openAudioPicker(true)}>
                  {t("media.addAudio")}
                </Button>
              )}
            </div>
          ) : (
            clips.map((clip, index) => (
              <div
                key={clip.id}
                className={cx("ve-clip", `ve-clip--${track}`)}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData("clipId", clip.id);
                  event.dataTransfer.setData("clipTrack", track);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => reorderClips(event, clip.id, track)}
              >
                <span className="ve-clip__index">{index + 1}</span>
                <span className="ve-clip__name" title={getMediaName(clip.mediaId)}>
                  {getMediaName(clip.mediaId)}
                </span>
                <span className="ve-clip__controls">
                  <IconButton icon="chevronLeft" label={t("timeline.moveLeft")} size="sm" disabled={index === 0} onClick={() => moveClip(clip.id, track, -1)} />
                  <IconButton
                    icon="chevronRight"
                    label={t("timeline.moveRight")}
                    size="sm"
                    disabled={index === clips.length - 1}
                    onClick={() => moveClip(clip.id, track, 1)}
                  />
                  <IconButton icon="close" label={t("timeline.removeClip")} size="sm" onClick={() => removeClip(clip.id, track)} />
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="ve">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*"
        multiple
        hidden
        onChange={(event) => {
          uploadFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        multiple
        hidden
        onChange={(event) => {
          uploadFiles(event.target.files, true);
          event.target.value = "";
        }}
      />

      {/* Sarlavha paneli */}
      <header className="ve-header">
        <div className="ve-header__titles">
          <h1 className="ve-header__title">{t("editor.untitled")}</h1>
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
          <Button
            variant="primary"
            icon="download"
            onClick={() => toast.show({ title: t("editor.exportTitle"), description: t("editor.exportDesc"), tone: "info" })}
          >
            {t("editor.export")}
          </Button>
        </div>
      </header>

      <div className="ve-workspace">
        {/* Media kutubxonasi */}
        <aside className="ve-panel ve-media">
          <div className="ve-panel__head">
            <div>
              <h2 className="ve-panel__title">{t("media.title")}</h2>
              <p className="ve-panel__sub">{t("media.count", { n: media.length })}</p>
            </div>
            <IconButton icon="plus" label={t("media.import")} variant="primary" onClick={openFilePicker} />
          </div>

          <p className="ve-section-label">
            <span>{t("media.videos")}</span>
            <span>{videos.length}</span>
          </p>

          {videos.length === 0 ? (
            <EmptyState compact icon="film" title={t("media.noVideos")} action={<Button size="sm" icon="upload" onClick={openFilePicker}>{t("media.uploadVideos")}</Button>} />
          ) : (
            <div className="ve-media__list">
              {videos.map((item, index) => (
                <div
                  key={item.id}
                  className={cx("ve-media-item", selectedVideoId === item.id && "is-selected")}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData("mediaId", item.id);
                    event.dataTransfer.effectAllowed = "copy";
                  }}
                >
                  <button type="button" className="ve-media-item__select" onClick={() => setSelectedVideoId(item.id)} aria-pressed={selectedVideoId === item.id}>
                    <span className="ve-media-item__thumb">
                      <video src={item.url} muted preload="metadata" />
                      <span className="ve-media-item__index">{index + 1}</span>
                    </span>
                    <span className="ve-media-item__name" title={item.name}>
                      {item.name}
                    </span>
                  </button>
                  <span className="ve-media-item__actions">
                    <IconButton icon="plus" label={t("media.addToTimeline")} size="sm" onClick={() => addToTimeline(item)} />
                    <IconButton icon="trash" label={t("media.remove")} size="sm" onClick={() => setPendingRemoval(item)} />
                  </span>
                </div>
              ))}
            </div>
          )}

          <p className="ve-section-label">
            <span>{t("media.audio")}</span>
            <span>{audios.length}</span>
          </p>

          {audios.length === 0 ? (
            <EmptyState
              compact
              icon="music"
              title={t("media.noAudio")}
              description={t("media.addAudioHint")}
              action={
                <Button size="sm" icon="music" onClick={() => openAudioPicker()}>
                  {t("media.addAudio")}
                </Button>
              }
            />
          ) : (
            <div className="ve-media__list">
              {audios.map((item) => (
                <div key={item.id} className="ve-audio-item">
                  <Icon name="music" size={18} />
                  <span className="ve-media-item__name" title={item.name}>
                    {item.name}
                  </span>
                  <IconButton icon="plus" label={t("media.addToTimeline")} size="sm" onClick={() => addToTimeline(item)} />
                  <IconButton icon="trash" label={t("media.remove")} size="sm" onClick={() => setPendingRemoval(item)} />
                </div>
              ))}
            </div>
          )}

          <div className="ve-media__import">
            <Button icon="upload" fullWidth onClick={openFilePicker}>
              {t("media.uploadVideos")}
            </Button>
            <Button icon="music" fullWidth onClick={() => openAudioPicker()}>
              {t("media.addAudio")}
            </Button>
          </div>
        </aside>

        {/* Markaz: ko'rish va timeline */}
        <div className="ve-center">
          <section className="ve-panel ve-preview">
            <div className="ve-panel__head">
              <h2 className="ve-panel__title">{t("preview.title")}</h2>
              <span className="ve-panel__sub ve-ellipsis">{selectedVideo ? selectedVideo.name : t("preview.none")}</span>
            </div>
            <div
              className={cx(
                "ve-screen",
                !selectedVideo && "ve-screen--empty",
                selectedVideo && ratio === "9:16" && "ve-screen--vertical",
                selectedVideo && ratio === "1:1" && "ve-screen--square",
              )}
            >
              {selectedVideo ? (
                <video key={selectedVideo.id} src={selectedVideo.url} controls playsInline />
              ) : (
                <EmptyState
                  compact
                  icon="play"
                  title={t("preview.emptyTitle")}
                  description={t("preview.emptyText")}
                  action={
                    <Button size="sm" variant="primary" icon="upload" onClick={openFilePicker}>
                      {t("media.uploadVideos")}
                    </Button>
                  }
                />
              )}
            </div>
          </section>

          <section className="ve-panel ve-timeline">
            <div className="ve-panel__head">
              <div>
                <h2 className="ve-panel__title">{t("timeline.title")}</h2>
                <p className="ve-panel__sub">{t("timeline.subtitle")}</p>
              </div>
              <Badge>{t("timeline.count", { v: videoClips.length, a: audioClips.length })}</Badge>
            </div>
            {renderTrack("video", videoClips)}
            {renderTrack("audio", audioClips)}
            <p className="ve-muted ve-timeline__hint">{t("timeline.hint")}</p>
          </section>
        </div>

        {/* AI yordamchi */}
        <aside className="ve-panel ve-ai">
          <div className="ve-panel__head">
            <div>
              <h2 className="ve-panel__title">
                <Icon name="sparkles" size={18} /> {t("ai.title")}
              </h2>
              <p className="ve-panel__sub">{t("ai.subtitle")}</p>
            </div>
            <Badge tone="danger">{t("common.notConnected")}</Badge>
          </div>

          <Notice tone="warning">{t("ai.notConnected")}</Notice>

          <div className="ve-ai__messages">
            {messages.length === 0 ? (
              <div className="ve-ai__welcome">
                <p className="ve-ai__welcome-title">{t("ai.welcomeTitle")}</p>
                <p className="ve-muted">{t("ai.welcomeText")}</p>
                {(["ai.suggestion1", "ai.suggestion2"] as const).map((key) => (
                  <button key={key} type="button" className="ve-ai__suggestion" onClick={() => setPrompt(t(key))}>
                    {t(key)}
                  </button>
                ))}
              </div>
            ) : (
              messages.map((message, index) => (
                <div className="ve-ai__message" key={index}>
                  {message}
                </div>
              ))
            )}
          </div>

          <div className="ve-ai__composer">
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder={t("ai.placeholder")}
              aria-label={t("ai.placeholder")}
              rows={2}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendPrompt();
                }
              }}
            />
            <IconButton icon="send" label={t("ai.send")} variant="primary" onClick={sendPrompt} disabled={!prompt.trim()} />
          </div>
        </aside>
      </div>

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
            <Button variant="danger" icon="trash" onClick={confirmRemoval}>
              {t("common.delete")}
            </Button>
          </>
        }
      />
    </div>
  );
}
