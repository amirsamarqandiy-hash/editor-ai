import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { Badge, Button, Icon, IconButton, cx } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { usePlaybackTime, usePlaying, type PlaybackStore } from "../timeline/playbackStore";
import { clamp, clipDuration, formatTime, layoutTrack, rulerStep } from "../timeline/timelineMath";
import type { TimelineAction } from "../timeline/timelineReducer";
import { MIN_CLIP_DURATION, type Clip, type MediaItem, type TimelineTracks, type Track } from "../types";

const MEDIA_DRAG_TYPE = "application/x-editora-media";
const CLIP_DRAG_TYPE = "application/x-editora-clip";
export const ZOOM_MIN = 8;
export const ZOOM_MAX = 240;

type TimelineProps = {
  tracks: TimelineTracks;
  mediaById: Map<string, MediaItem>;
  total: number;
  store: PlaybackStore;
  zoom: number;
  onZoom: (zoom: number) => void;
  selectedClipId: string | null;
  onSelectClip: (clipId: string | null) => void;
  dispatch: (action: TimelineAction) => void;
  onDropMedia: (mediaId: string, track: Track, beforeClipId?: string) => void;
  onPickAudioToTimeline: () => void;
  canUndo: boolean;
  canRedo: boolean;
};

type TrimDrag = {
  clipId: string;
  edge: "in" | "out";
  startX: number;
  origIn: number;
  origOut: number;
  max: number;
  /** Sudrash paytidagi joriy qiymatlar. */
  inPoint: number;
  outPoint: number;
};

/** Sichqoncha/barmoq element tashqarisiga chiqsa ham harakatni kuzatishda davom etish. */
function capturePointer(event: ReactPointerEvent<Element>) {
  try {
    event.currentTarget.setPointerCapture(event.pointerId);
  } catch {
    // Ba'zi brauzerlarda (yoki sun'iy hodisalarda) ushlab bo'lmaydi — sudrash baribir ishlaydi
  }
}

/**
 * Timeline: vaqt shkalasi, video va audio yo'laklari, playhead, kattalashtirish,
 * kliplarni tanlash, chetlaridan qisqartirish va sudrab tartiblash.
 */
export function Timeline({
  tracks,
  mediaById,
  total,
  store,
  zoom,
  onZoom,
  selectedClipId,
  onSelectClip,
  dispatch,
  onDropMedia,
  onPickAudioToTimeline,
  canUndo,
  canRedo,
}: TimelineProps) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [trim, setTrim] = useState<{ clipId: string; inPoint: number; outPoint: number } | null>(null);
  const trimDrag = useRef<TrimDrag | null>(null);
  const scrubbing = useRef(false);

  // Qisqartirish paytida klipni vaqtincha yangi o'lchamda ko'rsatish
  const viewTracks = useMemo<TimelineTracks>(() => {
    if (!trim) return tracks;
    const patchClip = (clip: Clip) => (clip.id === trim.clipId ? { ...clip, inPoint: trim.inPoint, outPoint: trim.outPoint } : clip);
    return { video: tracks.video.map(patchClip), audio: tracks.audio.map(patchClip) };
  }, [tracks, trim]);

  const contentDuration = Math.max(total, 10);
  const width = Math.ceil((contentDuration + 5) * zoom);
  const step = rulerStep(zoom);
  const ticks = useMemo(() => {
    const list: number[] = [];
    for (let s = 0; s <= contentDuration + 5; s += step) list.push(s);
    return list;
  }, [contentDuration, step]);

  function timeFromPointer(clientX: number): number {
    const el = scrollRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return clamp((clientX - rect.left + el.scrollLeft - LABEL_WIDTH) / zoom, 0, total);
  }

  // ---------- Playhead'ni surish (vaqt shkalasi) ----------
  function onRulerPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    scrubbing.current = true;
    capturePointer(event);
    store.setPlaying(false);
    store.setTime(timeFromPointer(event.clientX));
  }
  function onRulerPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (scrubbing.current) store.setTime(timeFromPointer(event.clientX));
  }
  function onRulerPointerUp() {
    scrubbing.current = false;
  }

  // ---------- Klip chetini sudrab qisqartirish ----------
  function onTrimStart(event: ReactPointerEvent<HTMLSpanElement>, clip: Clip, edge: "in" | "out") {
    event.stopPropagation();
    event.preventDefault();
    const media = mediaById.get(clip.mediaId);
    if (!media) return;
    capturePointer(event);
    trimDrag.current = { clipId: clip.id, edge, startX: event.clientX, origIn: clip.inPoint, origOut: clip.outPoint, max: media.duration, inPoint: clip.inPoint, outPoint: clip.outPoint };
    setTrim({ clipId: clip.id, inPoint: clip.inPoint, outPoint: clip.outPoint });
    onSelectClip(clip.id);
  }
  function onTrimMove(event: ReactPointerEvent<HTMLSpanElement>) {
    const drag = trimDrag.current;
    if (!drag) return;
    const delta = (event.clientX - drag.startX) / zoom;
    if (drag.edge === "in") {
      drag.inPoint = clamp(drag.origIn + delta, 0, drag.origOut - MIN_CLIP_DURATION);
    } else {
      drag.outPoint = clamp(drag.origOut + delta, drag.origIn + MIN_CLIP_DURATION, drag.max);
    }
    setTrim({ clipId: drag.clipId, inPoint: drag.inPoint, outPoint: drag.outPoint });
  }
  function onTrimEnd() {
    const drag = trimDrag.current;
    trimDrag.current = null;
    if (drag) dispatch({ type: "trim", clipId: drag.clipId, inPoint: drag.inPoint, outPoint: drag.outPoint, maxDuration: drag.max });
    setTrim(null);
  }

  // ---------- Sudrab tashlash (kompyuter) ----------
  function onTrackDrop(event: DragEvent<HTMLDivElement>, track: Track, beforeClipId?: string) {
    event.preventDefault();
    event.stopPropagation();
    const mediaId = event.dataTransfer.getData(MEDIA_DRAG_TYPE);
    if (mediaId) {
      onDropMedia(mediaId, track, beforeClipId);
      return;
    }
    const clipData = event.dataTransfer.getData(CLIP_DRAG_TYPE);
    if (clipData) {
      const [clipTrack, clipId] = clipData.split(":");
      if (clipTrack === track) dispatch({ type: "reorder", clipId, beforeClipId: beforeClipId ?? null });
    }
  }

  function renderTrack(track: Track) {
    const placed = layoutTrack(viewTracks[track]);
    return (
      <div className={cx("ve-tl-track", `ve-tl-track--${track}`)}>
        <div className="ve-tl-track__label">
          <Icon name={track === "video" ? "film" : "music"} size={16} />
          <span>{t(track === "video" ? "timeline.video" : "timeline.audio")}</span>
        </div>
        <div className="ve-tl-track__lane" onDragOver={(event) => event.preventDefault()} onDrop={(event) => onTrackDrop(event, track)}>
          {placed.length === 0 && (
            <div className="ve-tl-track__empty">
              <span>{t(track === "video" ? "timeline.dropVideo" : "timeline.dropAudio")}</span>
              {track === "audio" && (
                <Button size="sm" icon="music" onClick={onPickAudioToTimeline}>
                  {t("media.addAudio")}
                </Button>
              )}
            </div>
          )}
          {placed.map(({ clip, start }) => {
            const media = mediaById.get(clip.mediaId);
            const duration = clipDuration(clip);
            const clipWidth = Math.max(duration * zoom, 6);
            const selected = selectedClipId === clip.id;
            return (
              <div
                key={clip.id}
                className={cx("ve-tl-clip", `ve-tl-clip--${track}`, selected && "is-selected", trim?.clipId === clip.id && "is-trimming")}
                style={{
                  left: start * zoom,
                  width: clipWidth,
                  backgroundImage: media?.thumbnail ? `url(${media.thumbnail})` : undefined,
                }}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(CLIP_DRAG_TYPE, `${track}:${clip.id}`);
                  event.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => onTrackDrop(event, track, clip.id)}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectClip(clip.id);
                }}
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                aria-label={`${media?.name ?? ""}, ${formatTime(duration)}`}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectClip(clip.id);
                  }
                }}
              >
                <span
                  className="ve-tl-clip__handle ve-tl-clip__handle--in"
                  onPointerDown={(event) => onTrimStart(event, clip, "in")}
                  onPointerMove={onTrimMove}
                  onPointerUp={onTrimEnd}
                  onPointerCancel={onTrimEnd}
                  aria-hidden="true"
                />
                <span className="ve-tl-clip__body">
                  <span className="ve-tl-clip__name">{media?.name}</span>
                  <span className="ve-tl-clip__dur">{formatTime(duration)}</span>
                </span>
                <span
                  className="ve-tl-clip__handle ve-tl-clip__handle--out"
                  onPointerDown={(event) => onTrimStart(event, clip, "out")}
                  onPointerMove={onTrimMove}
                  onPointerUp={onTrimEnd}
                  onPointerCancel={onTrimEnd}
                  aria-hidden="true"
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <section className="ve-panel ve-timeline" aria-label={t("timeline.title")}>
      <div className="ve-panel__head ve-timeline__head">
        <div>
          <h2 className="ve-panel__title">{t("timeline.title")}</h2>
          <p className="ve-panel__sub">{t("timeline.count", { v: tracks.video.length, a: tracks.audio.length })}</p>
        </div>
        <div className="ve-timeline__tools">
          <IconButton icon="undo" label={t("timeline.undo")} size="sm" disabled={!canUndo} onClick={() => dispatch({ type: "undo" })} />
          <IconButton icon="redo" label={t("timeline.redo")} size="sm" disabled={!canRedo} onClick={() => dispatch({ type: "redo" })} />
          <span className="ve-timeline__divider" />
          <IconButton icon="zoomOut" label={t("timeline.zoomOut")} size="sm" disabled={zoom <= ZOOM_MIN} onClick={() => onZoom(Math.max(ZOOM_MIN, zoom / 1.5))} />
          <input
            className="ve-range ve-timeline__zoom"
            type="range"
            min={Math.log(ZOOM_MIN)}
            max={Math.log(ZOOM_MAX)}
            step={0.01}
            value={Math.log(zoom)}
            onChange={(event) => onZoom(Math.exp(Number(event.target.value)))}
            aria-label={t("timeline.zoom")}
          />
          <IconButton icon="zoomIn" label={t("timeline.zoomIn")} size="sm" disabled={zoom >= ZOOM_MAX} onClick={() => onZoom(Math.min(ZOOM_MAX, zoom * 1.5))} />
          <Badge>{formatTime(total)}</Badge>
        </div>
      </div>

      <div className="ve-tl-scroll" ref={scrollRef} onClick={() => onSelectClip(null)}>
        <div className="ve-tl-inner" style={{ width: width + LABEL_WIDTH }}>
          <div
            className="ve-tl-ruler"
            onPointerDown={onRulerPointerDown}
            onPointerMove={onRulerPointerMove}
            onPointerUp={onRulerPointerUp}
            onPointerCancel={onRulerPointerUp}
            onClick={(event) => event.stopPropagation()}
          >
            <span className="ve-tl-ruler__corner" />
            <div className="ve-tl-ruler__ticks">
              {ticks.map((s) => (
                <span key={s} className="ve-tl-ruler__tick" style={{ left: s * zoom }}>
                  {formatTime(s, step < 1)}
                </span>
              ))}
            </div>
          </div>
          {renderTrack("video")}
          {renderTrack("audio")}
          <Playhead store={store} zoom={zoom} scrollRef={scrollRef} visible={total > 0} />
        </div>
      </div>
      <p className="ve-muted ve-timeline__hint">{t("timeline.hint")}</p>
    </section>
  );
}

export const LABEL_WIDTH = 84;

function Playhead({ store, zoom, scrollRef, visible }: { store: PlaybackStore; zoom: number; scrollRef: RefObject<HTMLDivElement | null>; visible: boolean }) {
  const time = usePlaybackTime(store);
  const playing = usePlaying(store);
  const x = LABEL_WIDTH + time * zoom;

  // Ijro paytida playhead ko'rinadigan joydan chiqsa, timeline'ni surish
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !playing) return;
    const right = el.scrollLeft + el.clientWidth;
    if (x > right - 40 || x < el.scrollLeft + LABEL_WIDTH) el.scrollLeft = x - LABEL_WIDTH - 40;
  }, [playing, scrollRef, x]);

  if (!visible) return null;
  return <span className="ve-tl-playhead" style={{ transform: `translateX(${x}px)` }} aria-hidden="true" />;
}
