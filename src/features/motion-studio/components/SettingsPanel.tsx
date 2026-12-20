import { useId, useRef } from "react";
import { Button, Icon, IconButton, Input, Spinner, cx } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { TranslationKey } from "../../../i18n/uz";
import { formatBytes } from "../../video-editor/media/validateFile";
import { IMAGE_ACCEPT } from "../assets/useImageAssets";
import { VIDEO_ACCEPT } from "../assets/useVideoAsset";
import { COLOR_PRESETS, getTemplate } from "../templates";
import {
  CAMERA_MOVES,
  DURATION_MAX,
  DURATION_MIN,
  MATERIALS,
  MOTION_RATIOS,
  type AssetSlot,
  type ImageAsset,
  type MotionColors,
  type MotionSettings,
  type VideoAsset,
} from "../types";

type AssetsState = Record<AssetSlot, { asset?: ImageAsset; loading: boolean; errorKey?: TranslationKey }>;
type VideoState = { asset?: VideoAsset; loading: boolean; errorKey?: TranslationKey };

type Props = {
  settings: MotionSettings;
  onChange: (patch: Partial<MotionSettings>) => void;
  assets: AssetsState;
  onPickAsset: (slot: AssetSlot, file: File) => void;
  onClearAsset: (slot: AssetSlot) => void;
  video: VideoState;
  onPickVideo: (file: File) => void;
  onClearVideo: () => void;
};

type SegmentedProps<T extends string> = {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
};

function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  const id = useId();
  return (
    <div className="ms-field">
      <span className="ds-field__label" id={id}>
        {label}
      </span>
      <div className="ms-segmented" role="radiogroup" aria-labelledby={id}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            className={cx(option.value === value && "is-active")}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function AssetField({ slot, state, onPick, onClear }: { slot: AssetSlot; state: AssetsState[AssetSlot]; onPick: (file: File) => void; onClear: () => void }) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const { asset, loading, errorKey } = state;
  const labelKey: TranslationKey = slot === "logo" ? "motion.asset.logo" : "motion.asset.product";
  const hintKey: TranslationKey = slot === "logo" ? "motion.asset.logoHint" : "motion.asset.productHint";

  return (
    <div className="ms-asset">
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPick(file);
          event.target.value = "";
        }}
      />
      <div className={cx("ms-asset__thumb", !asset && "is-empty")}>
        {loading ? <Spinner size={18} /> : asset ? <img src={asset.url} alt="" /> : <Icon name="image" size={20} />}
      </div>
      <div className="ms-asset__text">
        <span className="ms-asset__label">{t(labelKey)}</span>
        {asset ? (
          <span className="ms-asset__meta" title={asset.name}>
            {asset.name} · {asset.width}×{asset.height} · {formatBytes(asset.size)}
          </span>
        ) : (
          <span className="ms-asset__meta">{loading ? t("motion.asset.loading") : t(hintKey)}</span>
        )}
        {errorKey && (
          <span className="ms-asset__error" role="alert">
            {t(errorKey)}
            {asset && ` ${t("motion.asset.keptOld")}`}
          </span>
        )}
      </div>
      <div className="ms-asset__actions">
        <Button size="sm" icon="upload" onClick={() => inputRef.current?.click()} disabled={loading}>
          {asset ? t("motion.asset.replace") : t("motion.asset.upload")}
        </Button>
        {asset && <IconButton icon="trash" size="sm" label={t("motion.asset.remove")} onClick={onClear} />}
      </div>
    </div>
  );
}

function VideoField({ state, onPick, onClear }: { state: VideoState; onPick: (file: File) => void; onClear: () => void }) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const { asset, loading, errorKey } = state;

  return (
    <div className="ms-asset">
      <input
        ref={inputRef}
        type="file"
        accept={VIDEO_ACCEPT}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPick(file);
          event.target.value = "";
        }}
      />
      <div className={cx("ms-asset__thumb", !asset && "is-empty")}>
        {loading ? <Spinner size={18} /> : <Icon name={asset ? "film" : "upload"} size={20} />}
      </div>
      <div className="ms-asset__text">
        <span className="ms-asset__label">{t("motion.asset.video")}</span>
        {asset ? (
          <span className="ms-asset__meta" title={asset.name}>
            {asset.name} · {asset.width}×{asset.height} · {t("motion.seconds", { n: Math.round(asset.duration * 10) / 10 })} · {formatBytes(asset.size)}
          </span>
        ) : (
          <span className="ms-asset__meta">{loading ? t("motion.asset.loading") : t("motion.asset.videoHint")}</span>
        )}
        {errorKey && (
          <span className="ms-asset__error" role="alert">
            {t(errorKey)}
            {asset && ` ${t("motion.asset.keptOldVideo")}`}
          </span>
        )}
      </div>
      <div className="ms-asset__actions">
        <Button size="sm" icon="upload" onClick={() => inputRef.current?.click()} disabled={loading}>
          {asset ? t("motion.asset.replace") : t("motion.asset.upload")}
        </Button>
        {asset && <IconButton icon="trash" size="sm" label={t("motion.asset.removeVideo")} onClick={onClear} />}
      </div>
    </div>
  );
}

const COLOR_FIELDS: Array<{ key: keyof MotionColors; labelKey: TranslationKey }> = [
  { key: "background", labelKey: "motion.color.background" },
  { key: "primary", labelKey: "motion.color.primary" },
  { key: "accent", labelKey: "motion.color.accent" },
  { key: "text", labelKey: "motion.color.text" },
];

export function SettingsPanel({ settings, onChange, assets, onPickAsset, onClearAsset, video, onPickVideo, onClearVideo }: Props) {
  const { t } = useI18n();
  const template = getTemplate(settings.template);
  // Video ustiga effektda davomiylik videodan uzun bo'lolmaydi
  const durationMax = template.usesVideo && video.asset ? Math.max(1, Math.min(DURATION_MAX, Math.floor(video.asset.duration))) : DURATION_MAX;
  const durationMin = Math.min(DURATION_MIN, durationMax);
  const activePreset = COLOR_PRESETS.find((preset) => COLOR_FIELDS.every(({ key }) => preset.colors[key] === settings.colors[key]));

  return (
    <section className="ms-panel ms-settings" aria-labelledby="ms-settings-title">
      <h2 className="ms-panel__title" id="ms-settings-title">
        <Icon name="settings" size={18} />
        {t("motion.settings")}
      </h2>

      <h3 className="ms-section">{t("motion.section.text")}</h3>
      <Input
        label={t("motion.headline")}
        value={settings.headline}
        maxLength={40}
        onChange={(event) => onChange({ headline: event.target.value })}
        hint={t("motion.charsLeft", { n: 40 - settings.headline.length })}
      />
      <Input
        label={template.id === "product-spin" ? t("motion.badgeText") : t("motion.subtitle")}
        value={settings.subtitle}
        maxLength={template.id === "product-spin" ? 14 : 50}
        onChange={(event) => onChange({ subtitle: event.target.value })}
      />

      {template.usesVideo && (
        <>
          <h3 className="ms-section">{t("motion.section.video")}</h3>
          <VideoField state={video} onPick={onPickVideo} onClear={onClearVideo} />
          <p className="ms-muted">{t("motion.asset.videoNote")}</p>
        </>
      )}

      <h3 className="ms-section">{t("motion.section.images")}</h3>
      {template.slots.map((slot) => (
        <AssetField key={slot} slot={slot} state={assets[slot]} onPick={(file) => onPickAsset(slot, file)} onClear={() => onClearAsset(slot)} />
      ))}
      <p className="ms-muted">{t("motion.asset.localNote")}</p>

      <h3 className="ms-section">{t("motion.section.colors")}</h3>
      <div className="ms-presets" role="radiogroup" aria-label={t("motion.palettes")}>
        {COLOR_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={activePreset?.id === preset.id}
            className={cx("ms-preset", activePreset?.id === preset.id && "is-active")}
            onClick={() => onChange({ colors: preset.colors })}
          >
            <span className="ms-preset__swatch" style={{ background: preset.colors.background }}>
              <span style={{ background: preset.colors.primary }} />
              <span style={{ background: preset.colors.accent }} />
            </span>
            {t(preset.nameKey)}
          </button>
        ))}
      </div>
      <div className="ms-colors">
        {COLOR_FIELDS.map(({ key, labelKey }) => (
          <label key={key} className="ms-color">
            <input type="color" value={settings.colors[key]} onChange={(event) => onChange({ colors: { ...settings.colors, [key]: event.target.value } })} />
            <span>{t(labelKey)}</span>
          </label>
        ))}
      </div>

      <h3 className="ms-section">{t("motion.section.motion")}</h3>
      {/* Video ustiga effektda material va kamera ishlatilmaydi: ko'rsatmaymiz */}
      {!template.usesVideo && (
        <>
          <Segmented
            label={t("motion.material")}
            value={settings.material}
            options={MATERIALS.map((value) => ({ value, label: t(`motion.material.${value}`) }))}
            onChange={(material) => onChange({ material })}
          />
          <Segmented
            label={t("motion.camera")}
            value={settings.camera}
            options={CAMERA_MOVES.map((value) => ({ value, label: t(`motion.camera.${value}`) }))}
            onChange={(camera) => onChange({ camera })}
          />
        </>
      )}
      <Segmented
        label={t("motion.ratio")}
        value={settings.ratio}
        options={MOTION_RATIOS.map((value) => ({ value, label: value }))}
        onChange={(ratio) => onChange({ ratio })}
      />
      <div className="ms-field">
        <label className="ds-field__label ms-field__row" htmlFor="ms-duration">
          <span>{t("motion.duration")}</span>
          <strong>{t("motion.seconds", { n: settings.duration })}</strong>
        </label>
        <input
          id="ms-duration"
          type="range"
          className="ve-range"
          min={durationMin}
          max={durationMax}
          step={1}
          value={settings.duration}
          onChange={(event) => onChange({ duration: Number(event.target.value) })}
        />
      </div>
    </section>
  );
}
