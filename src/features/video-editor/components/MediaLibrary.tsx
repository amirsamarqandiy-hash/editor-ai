import { Badge, Button, EmptyState, Icon, IconButton, Spinner, cx } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { formatBytes } from "../media/validateFile";
import { clipDuration, formatTime } from "../timeline/timelineMath";
import { AUDIO_TRACKS, type AudioTrack, type MediaItem, type TimelineTracks } from "../types";

type MediaLibraryProps = {
  media: MediaItem[];
  selectedId: string;
  onSelect: (item: MediaItem) => void;
  onAddToTimeline: (item: MediaItem) => void;
  onRemove: (item: MediaItem) => void;
  onOpenImport: () => void;
  onPickVideo: () => void;
  tracks: TimelineTracks;
  onPickAudio: (track: AudioTrack) => void;
  onRemoveClip: (clipId: string) => void;
};

/** Media kutubxonasi: yuklangan video va audio fayllar ro'yxati, holati va amallari. */
export function MediaLibrary({ media, selectedId, onSelect, onAddToTimeline, onRemove, onOpenImport, onPickVideo, tracks, onPickAudio, onRemoveClip }: MediaLibraryProps) {
  const { t } = useI18n();
  const videos = media.filter((item) => item.kind === "video");
  // Yo'laklarda ishlatilmagan audio fayllar alohida ro'yxatda qoladi
  const used = new Set(AUDIO_TRACKS.flatMap((track) => tracks[track].map((clip) => clip.mediaId)));
  const spare = media.filter((item) => item.kind === "audio" && !used.has(item.id));
  const audioCount = AUDIO_TRACKS.reduce((sum, track) => sum + tracks[track].length, 0) + spare.length;

  function renderItem(item: MediaItem, index: number) {
    const ready = item.status === "ready";
    return (
      <div
        key={item.id}
        className={cx("ve-media-item", `is-${item.status}`, selectedId === item.id && "is-selected")}
        draggable={ready}
        onDragStart={(event) => {
          event.dataTransfer.setData("application/x-editora-media", item.id);
          event.dataTransfer.effectAllowed = "copy";
        }}
      >
        <button
          type="button"
          className="ve-media-item__main"
          onClick={() => ready && onSelect(item)}
          disabled={!ready}
          aria-pressed={selectedId === item.id}
          title={item.name}
        >
          <span className={cx("ve-media-item__thumb", item.kind === "audio" && "is-audio")}>
            {item.thumbnail ? <img src={item.thumbnail} alt="" /> : <Icon name={item.kind === "audio" ? "music" : "film"} size={20} />}
            {item.kind === "video" && <span className="ve-media-item__index">{index + 1}</span>}
          </span>
          <span className="ve-media-item__text">
            <span className="ve-media-item__name">{item.name}</span>
            <span className="ve-media-item__meta">
              {item.status === "processing" && (
                <>
                  <Spinner size={12} /> {t("import.checking")}
                </>
              )}
              {item.status === "error" && item.errorKey && (
                <span className="ve-media-item__error" title={t(item.errorKey)}>
                  {t(item.errorKey)}
                </span>
              )}
              {ready && (
                <>
                  {formatTime(item.duration)}
                  {item.width && item.height ? ` · ${item.width}×${item.height}` : ""}
                  {` · ${formatBytes(item.size)}`}
                </>
              )}
            </span>
          </span>
        </button>
        <span className="ve-media-item__actions">
          {ready && <IconButton icon="plus" label={t("media.addToTimeline")} size="sm" onClick={() => onAddToTimeline(item)} />}
          <IconButton
            icon={item.status === "processing" ? "close" : "trash"}
            label={item.status === "processing" ? t("import.cancel") : t("media.remove")}
            size="sm"
            onClick={() => onRemove(item)}
          />
        </span>
      </div>
    );
  }

  return (
    <section className="ve-panel ve-media" aria-label={t("media.title")}>
      <div className="ve-panel__head">
        <div>
          <h2 className="ve-panel__title">{t("media.title")}</h2>
          <p className="ve-panel__sub">{t("media.count", { n: media.length })}</p>
        </div>
        <IconButton icon="plus" label={t("media.import")} variant="primary" onClick={onOpenImport} />
      </div>

      <p className="ve-section-label">
        <span>{t("media.videos")}</span>
        <Badge>{videos.length}</Badge>
      </p>
      {videos.length === 0 ? (
        <EmptyState
          compact
          icon="film"
          title={t("media.noVideos")}
          description={t("import.dropHintShort")}
          action={
            <Button size="sm" icon="upload" onClick={onPickVideo}>
              {t("media.uploadVideos")}
            </Button>
          }
        />
      ) : (
        <div className="ve-media__list">{videos.map(renderItem)}</div>
      )}

      <p className="ve-section-label">
        <span>{t("media.audio")}</span>
        <Badge>{audioCount}</Badge>
      </p>
      <div className="ve-lanes">
        {AUDIO_TRACKS.map((track, index) => (
          <div key={track} className="ve-lane">
            <div className="ve-lane__head">
              <IconButton icon="plus" size="sm" variant="primary" label={t("timeline.addAudioTo", { n: index + 1 })} onClick={() => onPickAudio(track)} />
              <span>{`${t("timeline.audio")} ${index + 1}`}</span>
            </div>
            {tracks[track].map((clip) => {
              const name = media.find((item) => item.id === clip.mediaId)?.name ?? "";
              return (
                <div key={clip.id} className="ve-lane__clip">
                  <Icon name="music" size={14} />
                  <span className="ve-ellipsis" title={name}>
                    {name}
                  </span>
                  <span className="ve-muted">{formatTime(clipDuration(clip), false)}</span>
                  <IconButton icon="trash" size="sm" label={t("timeline.removeAudio", { name })} onClick={() => onRemoveClip(clip.id)} />
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {spare.length > 0 && <div className="ve-media__list">{spare.map(renderItem)}</div>}
    </section>
  );
}
