import { useState } from "react";
import { Button, IconButton, Select } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { formatEffectId, getEffect } from "../effects/catalog";
import { TEXT_ANIMATIONS, TEXT_COLORS, TEXT_MAX_LENGTH, TEXT_SIZE, TEXT_Y, isTextAnimation, type TextItem } from "../effects/text/textTrack.ts";
import { usePlaybackTime, type PlaybackStore } from "../timeline/playbackStore";
import { formatTime } from "../timeline/timelineMath";
import type { TimelineAction } from "../timeline/timelineReducer";
import { TimeField } from "./ClipInspector";

type Props = {
  item: TextItem;
  store: PlaybackStore;
  dispatch: (action: TimelineAction) => void;
  onDeselect: () => void;
};

/**
 * Tanlangan matn sozlamalari: matnning o'zi, vaqti, animatsiya (401–404), o'lcham, joy va rang.
 * Har o'zgarish tarixga yoziladi (bir elementning ketma-ket o'zgarishlari — bitta Ctrl+Z qadami).
 */
export function TextInspector({ item, store, dispatch, onDeselect }: Props) {
  const { t } = useI18n();
  const time = usePlaybackTime(store);
  // Yozish paytida kursor sakramasligi uchun matn mahalliy holatda ham turadi
  const [draft, setDraft] = useState(item.text);
  const update = (patch: Partial<Omit<TextItem, "id">>) => dispatch({ type: "textUpdate", id: item.id, patch });
  const length = item.end - item.start;

  return (
    <section className="ve-panel ve-inspector" aria-label={t("text.title")}>
      <div className="ve-panel__head">
        <div>
          <h2 className="ve-panel__title">{t("text.title")}</h2>
          <p className="ve-panel__sub">
            {formatTime(item.start)} – {formatTime(item.end)}
          </p>
        </div>
        <IconButton icon="close" label={t("inspector.deselect")} size="sm" onClick={onDeselect} />
      </div>

      <label className="ve-text-field">
        <span className="ve-timefield__label">{t("text.content")}</span>
        <textarea
          className="ds-control ve-text-field__input"
          value={draft}
          maxLength={TEXT_MAX_LENGTH}
          rows={2}
          onChange={(event) => {
            setDraft(event.target.value);
            if (event.target.value.trim()) update({ text: event.target.value });
          }}
          aria-label={t("text.content")}
        />
      </label>

      <Select
        label={t("text.animation")}
        value={String(item.animation)}
        onChange={(event) => {
          const value = Number(event.target.value);
          if (isTextAnimation(value)) update({ animation: value });
        }}
        options={TEXT_ANIMATIONS.map((id) => ({ value: String(id), label: `${formatEffectId(id)} · ${getEffect(id)?.name ?? ""}` }))}
      />

      <div className="ve-inspector__trim">
        <TimeField
          key={`start-${item.id}-${item.start}`}
          label={t("subtitles.start")}
          value={item.start}
          onCommit={(value) => update({ start: Math.max(0, value), end: Math.max(0, value) + length })}
          decreaseLabel={t("inspector.decrease")}
          increaseLabel={t("inspector.increase")}
        />
        <TimeField
          key={`end-${item.id}-${item.end}`}
          label={t("subtitles.end")}
          value={item.end}
          onCommit={(value) => update({ end: value })}
          decreaseLabel={t("inspector.decrease")}
          increaseLabel={t("inspector.increase")}
        />
      </div>
      <Button size="sm" variant="ghost" icon="play" onClick={() => update({ start: time, end: time + length })}>
        {t("text.toPlayhead")}
      </Button>

      <label className="ve-fx__param">
        <span>
          {t("text.size")} <strong>{Math.round(item.size * 100)}</strong>
        </span>
        <input type="range" min={TEXT_SIZE.min} max={TEXT_SIZE.max} step={TEXT_SIZE.step} value={item.size} onChange={(event) => update({ size: Number(event.target.value) })} />
      </label>
      <label className="ve-fx__param">
        <span>
          {t("text.position")} <strong>{Math.round(item.y * 100)}%</strong>
        </span>
        <input type="range" min={TEXT_Y.min} max={TEXT_Y.max} step={TEXT_Y.step} value={item.y} onChange={(event) => update({ y: Number(event.target.value) })} />
      </label>

      <div className="ve-subs__colors" role="group" aria-label={t("subtitles.color")}>
        {TEXT_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className="ve-subs__color"
            style={{ background: color }}
            aria-label={color}
            aria-pressed={item.color === color}
            onClick={() => update({ color })}
          />
        ))}
      </div>

      <div className="ve-inspector__actions">
        <Button
          size="sm"
          variant="danger"
          icon="trash"
          onClick={() => {
            dispatch({ type: "textRemove", id: item.id });
            onDeselect();
          }}
        >
          {t("text.remove")}
        </Button>
      </div>
    </section>
  );
}
