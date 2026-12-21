import { useRef } from "react";
import { Button, Icon, IconButton, Spinner, cx } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { TranslationKey } from "../../../i18n/uz";
import { formatBytes } from "../../video-editor/media/validateFile";
import { IMAGE_ACCEPT } from "../assets/useImageAssets";
import { VIDEO_ACCEPT } from "../assets/useVideoAsset";
import type { ImageAsset, VideoAsset } from "../types";

/*
 * Motion Studio manbasi: shablon o'rniga foydalanuvchi o'z rasmini yoki videosini yuklaydi.
 * Rasm → rasmning o'zi 3D harakatlanadi ("image-3d"). Video → video ustiga 3D effekt ("video-fx").
 */

export type SourceMode = "image" | "video";

type FileState<T> = { asset?: T; loading: boolean; errorKey?: TranslationKey };

type Props = {
  mode: SourceMode;
  image: FileState<ImageAsset>;
  video: FileState<VideoAsset>;
  onPickImage: (file: File) => void;
  onPickVideo: (file: File) => void;
  onClearImage: () => void;
  onClearVideo: () => void;
  onModeChange: (mode: SourceMode) => void;
};

type CardProps = {
  active: boolean;
  icon: "image" | "film";
  titleKey: TranslationKey;
  hintKey: TranslationKey;
  accept: string;
  loading: boolean;
  errorKey?: TranslationKey;
  thumb?: string;
  meta?: string;
  onPick: (file: File) => void;
  onClear: () => void;
  onSelect: () => void;
  clearKey: TranslationKey;
};

function SourceCard({ active, icon, titleKey, hintKey, accept, loading, errorKey, thumb, meta, onPick, onClear, onSelect, clearKey }: CardProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const hasFile = Boolean(meta);
  return (
    <div className={cx("ms-source", active && hasFile && "is-active")}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPick(file);
          event.target.value = "";
        }}
      />
      <button
        type="button"
        className="ms-source__main"
        aria-pressed={active && hasFile}
        onClick={() => (hasFile ? onSelect() : inputRef.current?.click())}
        disabled={loading}
      >
        <span className={cx("ms-asset__thumb", !thumb && "is-empty")}>
          {loading ? <Spinner size={18} /> : thumb ? <img src={thumb} alt="" /> : <Icon name={icon} size={22} />}
        </span>
        <span className="ms-asset__text">
          <span className="ms-asset__label">
            {t(titleKey)}
            {active && hasFile && <Icon name="check" size={16} />}
          </span>
          <span className="ms-asset__meta" title={meta}>
            {loading ? t("motion.asset.loading") : (meta ?? t(hintKey))}
          </span>
          {errorKey && (
            <span className="ms-asset__error" role="alert">
              {t(errorKey)}
            </span>
          )}
        </span>
      </button>
      <div className="ms-asset__actions">
        <Button size="sm" icon="upload" onClick={() => inputRef.current?.click()} disabled={loading}>
          {hasFile ? t("motion.asset.replace") : t("motion.asset.upload")}
        </Button>
        {hasFile && <IconButton icon="trash" size="sm" label={t(clearKey)} onClick={onClear} />}
      </div>
    </div>
  );
}

export function SourcePanel({ mode, image, video, onPickImage, onPickVideo, onClearImage, onClearVideo, onModeChange }: Props) {
  const { t } = useI18n();
  const img = image.asset;
  const vid = video.asset;
  return (
    <section className="ms-panel" aria-labelledby="ms-source-title">
      <h2 className="ms-panel__title" id="ms-source-title">
        <Icon name="upload" size={18} />
        {t("motion.source.title")}
      </h2>
      <p className="ms-panel__sub">{t("motion.source.hint")}</p>
      <div className="ms-sources">
        <SourceCard
          active={mode === "image"}
          icon="image"
          titleKey="motion.source.image"
          hintKey="motion.source.imageHint"
          accept={IMAGE_ACCEPT}
          loading={image.loading}
          errorKey={image.errorKey}
          thumb={img?.url}
          meta={img ? `${img.name} · ${img.width}×${img.height} · ${formatBytes(img.size)}` : undefined}
          onPick={onPickImage}
          onClear={onClearImage}
          onSelect={() => onModeChange("image")}
          clearKey="motion.asset.remove"
        />
        <SourceCard
          active={mode === "video"}
          icon="film"
          titleKey="motion.source.video"
          hintKey="motion.source.videoHint"
          accept={VIDEO_ACCEPT}
          loading={video.loading}
          errorKey={video.errorKey}
          meta={vid ? `${vid.name} · ${vid.width}×${vid.height} · ${t("motion.seconds", { n: Math.round(vid.duration * 10) / 10 })} · ${formatBytes(vid.size)}` : undefined}
          onPick={onPickVideo}
          onClear={onClearVideo}
          onSelect={() => onModeChange("video")}
          clearKey="motion.asset.removeVideo"
        />
      </div>
      <p className="ms-muted">{t("motion.source.note")}</p>
    </section>
  );
}
