import { useState } from "react";
import { Button, EmptyState, IconButton } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { usePlaybackTime, type PlaybackStore } from "../timeline/playbackStore";
import { clipDuration, formatTime, layoutTrack, sourceTimeAt } from "../timeline/timelineMath";
import { findClip, type TimelineAction } from "../timeline/timelineReducer";
import { formatEffectId, getEffect } from "../effects/catalog";
import { SpeedCurve } from "../effects/velocity/SpeedCurve";
import { ClipTools } from "./ClipTools";
import { MIN_CLIP_DURATION, type MediaItem, type TimelineTracks } from "../types";

type ClipInspectorProps = {
  tracks: TimelineTracks;
  selectedClipId: string | null;
  mediaById: Map<string, MediaItem>;
  store: PlaybackStore;
  dispatch: (action: TimelineAction) => void;
  onDeselect: () => void;
  importFile: (file: File, onReady?: (item: MediaItem) => void) => void;
};

const STEP = 0.1;

/** Tanlangan klip sozlamalari: aniq qisqartirish, ovoz, bo'lish, nusxa, tartib va o'chirish. Telefonda ham qulay. */
export function ClipInspector({ tracks, selectedClipId, mediaById, store, dispatch, onDeselect, importFile }: ClipInspectorProps) {
  const { t } = useI18n();
  const time = usePlaybackTime(store);
  const found = selectedClipId ? findClip(tracks, selectedClipId) : null;

  if (!found) {
    return (
      <section className="ve-panel ve-inspector" aria-label={t("inspector.title")}>
        <h2 className="ve-panel__title">{t("inspector.title")}</h2>
        <EmptyState compact icon="grip" title={t("inspector.emptyTitle")} description={t("inspector.emptyText")} />
      </section>
    );
  }

  const { clip, track, index } = found;
  const media = mediaById.get(clip.mediaId);
  const maxDuration = media?.duration ?? clip.outPoint;
  const placed = layoutTrack(tracks[track])[index];
  const duration = clipDuration(clip);
  const localAtPlayhead = sourceTimeAt(clip, time - placed.start);
  const canSplit = time > placed.start + MIN_CLIP_DURATION && time < placed.end - MIN_CLIP_DURATION;
  const count = tracks[track].length;

  const trimTo = (inPoint: number, outPoint: number) => dispatch({ type: "trim", clipId: clip.id, inPoint, outPoint, maxDuration });

  return (
    <section className="ve-panel ve-inspector" aria-label={t("inspector.title")}>
      <div className="ve-panel__head">
        <div>
          <h2 className="ve-panel__title">{t("inspector.title")}</h2>
          <p className="ve-panel__sub ve-ellipsis-block" title={media?.name}>
            {media?.name}
          </p>
        </div>
        <IconButton icon="close" label={t("inspector.deselect")} size="sm" onClick={onDeselect} />
      </div>

      <dl className="ve-inspector__facts">
        <div>
          <dt>{t("inspector.position")}</dt>
          <dd>
            {formatTime(placed.start)} – {formatTime(placed.end)}
          </dd>
        </div>
        <div>
          <dt>{t("inspector.duration")}</dt>
          <dd>{formatTime(duration)}</dd>
        </div>
      </dl>

      <div className="ve-inspector__trim">
        <TimeField
          key={`in-${clip.id}-${clip.inPoint}`}
          label={t("inspector.in")}
          value={clip.inPoint}
          onCommit={(value) => trimTo(value, clip.outPoint)}
          decreaseLabel={t("inspector.decrease")}
          increaseLabel={t("inspector.increase")}
        />
        <TimeField
          key={`out-${clip.id}-${clip.outPoint}`}
          label={t("inspector.out")}
          value={clip.outPoint}
          onCommit={(value) => trimTo(clip.inPoint, value)}
          decreaseLabel={t("inspector.decrease")}
          increaseLabel={t("inspector.increase")}
        />
      </div>
      <p className="ve-muted">{t("inspector.sourceLength", { d: formatTime(maxDuration) })}</p>

      {track === "video" && (
        <div className="ve-inspector__speed">
          <div className="ve-inspector__speed-head">
            <span>{t("inspector.speed")}</span>
            <strong>{clip.speed ? `${formatEffectId(clip.speed.id)} · ${getEffect(clip.speed.id)?.name ?? ""}` : t("inspector.speedNone")}</strong>
          </div>
          {clip.speed ? (
            <>
              <SpeedCurve effectId={clip.speed.id} points={clip.speed.points} size={[300, 70]} className="ve-inspector__speed-curve" />
              <Button size="sm" variant="ghost" icon="undo" onClick={() => dispatch({ type: "speed", clipIds: [clip.id], speed: null })}>
                {t("inspector.speedRemove")}
              </Button>
            </>
          ) : (
            <p className="ve-muted">{t("inspector.speedHint")}</p>
          )}
        </div>
      )}

      {track === "video" && index < count - 1 && (
        <div className="ve-inspector__speed">
          <div className="ve-inspector__speed-head">
            <span>{t("inspector.transition")}</span>
            <strong>{clip.transition ? `${formatEffectId(clip.transition.id)} · ${getEffect(clip.transition.id)?.name ?? ""} · ${clip.transition.duration.toFixed(1)} s` : t("inspector.transitionNone")}</strong>
          </div>
          {clip.transition ? (
            <Button size="sm" variant="ghost" icon="trash" onClick={() => dispatch({ type: "transition", clipIds: [clip.id], transition: null })}>
              {t("inspector.transitionRemove")}
            </Button>
          ) : (
            <p className="ve-muted">{t("inspector.transitionHint")}</p>
          )}
        </div>
      )}

      {media?.status === "ready" && <ClipTools key={clip.id} clip={clip} track={track} media={media} dispatch={dispatch} importFile={importFile} />}

      <VolumeField key={`vol-${clip.id}-${clip.volume}`} value={clip.volume} label={t("inspector.volume")} onCommit={(volume) => dispatch({ type: "volume", clipId: clip.id, volume })} />

      <div className="ve-inspector__actions">
        <Button size="sm" icon="scissors" disabled={!canSplit} onClick={() => dispatch({ type: "split", clipId: clip.id, at: localAtPlayhead, newId: crypto.randomUUID() })}>
          {t("inspector.split")}
        </Button>
        <Button size="sm" icon="copy" onClick={() => dispatch({ type: "duplicate", clipId: clip.id, newId: crypto.randomUUID() })}>
          {t("inspector.duplicate")}
        </Button>
        <Button size="sm" icon="chevronLeft" disabled={index === 0} onClick={() => dispatch({ type: "move", clipId: clip.id, direction: -1 })}>
          {t("timeline.moveLeft")}
        </Button>
        <Button size="sm" iconRight="chevronRight" disabled={index === count - 1} onClick={() => dispatch({ type: "move", clipId: clip.id, direction: 1 })}>
          {t("timeline.moveRight")}
        </Button>
        <Button
          size="sm"
          variant="danger"
          icon="trash"
          onClick={() => {
            dispatch({ type: "remove", clipId: clip.id });
            onDeselect();
          }}
        >
          {t("timeline.removeClip")}
        </Button>
      </div>
      {!canSplit && <p className="ve-muted">{t("inspector.splitHint")}</p>}
    </section>
  );
}

type TimeFieldProps = {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  decreaseLabel: string;
  increaseLabel: string;
};

/** Soniyani kiritish maydoni: yozib Enter bosish yoki −/+ tugmalari (0.1 soniya). */
export function TimeField({ label, value, onCommit, decreaseLabel, increaseLabel }: TimeFieldProps) {
  const [text, setText] = useState(value.toFixed(1));

  function commit() {
    const parsed = Number(text.replace(",", "."));
    if (Number.isFinite(parsed) && parsed !== value) onCommit(parsed);
    else setText(value.toFixed(1));
  }

  return (
    <label className="ve-timefield">
      <span className="ve-timefield__label">{label}</span>
      <span className="ve-timefield__row">
        <IconButton icon="minus" label={`${label}: ${decreaseLabel}`} size="sm" variant="secondary" onClick={() => onCommit(Math.max(0, value - STEP))} />
        <input
          className="ds-control ve-timefield__input"
          inputMode="decimal"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
          aria-label={label}
        />
        <IconButton icon="plus" label={`${label}: ${increaseLabel}`} size="sm" variant="secondary" onClick={() => onCommit(value + STEP)} />
      </span>
    </label>
  );
}

/** Ovoz balandligi. O'zgarish faqat qo'yib yuborilganda saqlanadi (tarixni har bir piksel bilan to'ldirmaslik uchun). */
function VolumeField({ value, label, onCommit }: { value: number; label: string; onCommit: (value: number) => void }) {
  const [local, setLocal] = useState(Math.round(value * 100));
  const commit = () => {
    if (local / 100 !== value) onCommit(local / 100);
  };
  return (
    <label className="ve-volume">
      <span className="ve-timefield__label">
        {label} <strong>{local}%</strong>
      </span>
      <input
        className="ve-range"
        type="range"
        min={0}
        max={100}
        step={1}
        value={local}
        onChange={(event) => setLocal(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
    </label>
  );
}
