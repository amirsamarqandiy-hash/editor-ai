import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState, Icon, IconButton, cx } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { usePlaybackTime, usePlaying, type PlaybackStore } from "../timeline/playbackStore";
import { findAt, formatTime, layoutTrack, type PlacedClip, sourceTimeAt, clipTransitionParts } from "../timeline/timelineMath";
import { rateAt } from "../effects/velocity/speedMath.ts";
import { subtitleAnchor } from "../subtitles/placement";
import { TextOverlay } from "../effects/text/TextOverlay";
import { KaraokeLine } from "../subtitles/KaraokeLine";
import type { TextItem } from "../effects/text/textTrack.ts";
import type { ChainItem } from "../effects/catalog";
import { FxLayer } from "../effects/FxLayer";
import { chainFor, type EffectInstance } from "../effects/types";
import { AUDIO_TRACKS, type MediaItem, type Ratio, type SubtitleCue, type SubtitleStyle, type TimelineTracks } from "../types";

type PreviewPlayerProps = {
  tracks: TimelineTracks;
  mediaById: Map<string, MediaItem>;
  total: number;
  store: PlaybackStore;
  ratio: Ratio;
  /** Timeline bo'sh bo'lsa, kutubxonada tanlangan fayl ko'rsatiladi. */
  sourceItem?: MediaItem;
  onOpenImport: () => void;
  subtitles: SubtitleCue[];
  subtitleStyle: SubtitleStyle;
  effects: readonly EffectInstance[];
  /** "Videomda sinash": hali qo'llanmagan, faqat ko'rinishda butun videoga qo'yiladigan effekt. */
  trial?: ChainItem | null;
  /** Matn yo'lagi (401–404). */
  texts: readonly TextItem[];
};

/**
 * Timeline'ni haqiqiy ijro etadi: kliplar ketma-ket, kesilgan joylari bilan, ovoz balandligi bilan.
 * Bitta "soat" (vaqt) bor, video va audio elementlari unga moslashtiriladi.
 * Video hali yuklanmagan bo'lsa, soat kutib turadi — sakrab ketmaydi.
 */
export function PreviewPlayer({ tracks, mediaById, total, store, ratio, sourceItem, onOpenImport, subtitles, subtitleStyle, effects, trial, texts }: PreviewPlayerProps) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRefs = useRef<(HTMLAudioElement | null)[]>([]);
  const playing = usePlaying(store);
  const time = usePlaybackTime(store);

  const videoLayout = useMemo(() => layoutTrack(tracks.video), [tracks.video]);
  const audioLayouts = useMemo(() => AUDIO_TRACKS.map((track) => layoutTrack(tracks[track])), [tracks]);
  const hasTimeline = total > 0;
  const activeVideo = hasTimeline ? findAt(videoLayout, Math.min(time, total - 0.001)) : null;

  const activeMedia = activeVideo ? mediaById.get(activeVideo.clip.mediaId) : undefined;
  // Shu paytdagi klip uchun effektlar zanjiri (FxLayer uni har kadrda ref orqali o'qiydi)
  const baseChain = activeVideo ? chainFor(effects, activeVideo.clip.id) : [];
  const fxChain = activeVideo && trial ? [...baseChain, trial] : baseChain;
  const [fxBroken, setFxBroken] = useState(false);
  const onFxUnavailable = useCallback(() => setFxBroken(true), []);
  const fxParts = activeVideo ? clipTransitionParts(tracks.video, activeVideo.index) : [];
  const showFx = (fxChain.length > 0 || fxParts.length > 0) && !fxBroken;
  const cue = subtitles.find((item) => time >= item.start && time < item.end && item.text.trim());

  /** Bitta media elementni berilgan vaqtga moslaydi. Qaysi klip o'ynayotganini qaytaradi. */
  const syncElement = useCallback(
    (el: HTMLMediaElement | null, layout: PlacedClip[], at: number, isPlaying: boolean) => {
      if (!el) return null;
      const hit = findAt(layout, at);
      if (!hit) {
        if (!el.paused) el.pause();
        return null;
      }
      const media = mediaById.get(hit.clip.mediaId);
      if (!media) return null;
      if (el.dataset.mediaId !== media.id) {
        el.dataset.mediaId = media.id;
        el.src = media.url;
      }
      // Tezlik effekti: timeline vaqti manba vaqtiga aylantiriladi, ijro tezligi egri chiziq bo'yicha
      const local = sourceTimeAt(hit.clip, at - hit.start);
      const rate = rateAt(hit.clip.speed, at - hit.start, hit.end - hit.start);
      if (Math.abs(el.playbackRate - rate) > 0.01) el.playbackRate = Math.min(16, Math.max(0.0625, rate));
      if (el.readyState >= 1 && Math.abs(el.currentTime - local) > (isPlaying ? 0.3 * Math.max(1, rate) : 0.03)) {
        el.currentTime = local;
      }
      el.volume = hit.clip.volume;
      if (isPlaying && el.paused && el.readyState >= 2) el.play().catch(() => undefined);
      if (!isPlaying && !el.paused) el.pause();
      return hit;
    },
    [mediaById],
  );

  const syncAll = useCallback(
    (at: number, isPlaying: boolean) => {
      syncElement(videoRef.current, videoLayout, at, isPlaying);
      audioLayouts.forEach((layout, index) => syncElement(audioRefs.current[index], layout, at, isPlaying));
    },
    [audioLayouts, syncElement, videoLayout],
  );

  // Ijro sikli: soat oldinga yuradi, elementlar moslanadi
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = (now - last) / 1000;
      last = now;
      const current = store.getTime();
      const videoHit = findAt(videoLayout, current);
      const el = videoRef.current;
      const waiting = videoHit !== null && el !== null && (el.readyState < 2 || el.seeking);
      const next = waiting ? current : current + delta;
      if (next >= total) {
        store.setTime(total);
        store.setPlaying(false);
        return;
      }
      store.setTime(next);
      syncAll(next, true);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, store, syncAll, total, videoLayout]);

  // To'xtab turganda: vaqt o'zgarsa (playhead suriladi), kadrni ko'rsatish
  useEffect(() => {
    if (!playing) syncAll(Math.min(time, Math.max(0, total - 0.001)), false);
  }, [playing, syncAll, time, total]);

  // Yangi fayl yuklanganda kadrni qayta moslash
  useEffect(() => {
    const els = [videoRef.current, ...audioRefs.current].filter(Boolean) as HTMLMediaElement[];
    const resync = () => syncAll(store.getTime(), store.isPlaying());
    els.forEach((el) => el.addEventListener("loadeddata", resync));
    return () => els.forEach((el) => el.removeEventListener("loadeddata", resync));
  }, [hasTimeline, store, syncAll]);

  // Timeline o'zgarib qisqarsa, vaqt chegaradan chiqmasin
  useEffect(() => {
    if (store.getTime() > total) store.setTime(total);
  }, [store, total]);

  function togglePlay() {
    if (!hasTimeline) return;
    if (!playing && store.getTime() >= total - 0.01) store.setTime(0);
    store.setPlaying(!playing);
  }

  const screenClass = cx("ve-screen", `ve-screen--${ratio.replace(":", "x")}`);

  if (!hasTimeline) {
    return (
      <section className="ve-panel ve-preview">
        <div className="ve-panel__head">
          <h2 className="ve-panel__title">{t("preview.title")}</h2>
          <span className="ve-panel__sub ve-ellipsis">{sourceItem ? t("preview.source", { name: sourceItem.name }) : t("preview.none")}</span>
        </div>
        {sourceItem ? (
          <div className={screenClass}>
            {sourceItem.kind === "video" ? (
              <video key={sourceItem.id} src={sourceItem.url} controls playsInline />
            ) : (
              <div className="ve-screen__audio">
                <Icon name="music" size={36} />
                <audio key={sourceItem.id} src={sourceItem.url} controls />
              </div>
            )}
          </div>
        ) : (
          <div className={cx("ve-screen ve-screen--empty", `ve-screen--${ratio.replace(":", "x")}`)}>
            <EmptyState compact icon="play" title={t("preview.emptyTitle")} description={t("preview.emptyText")} action={
              <button type="button" className="ds-btn ds-btn--primary ds-btn--sm" onClick={onOpenImport}>
                <Icon name="upload" size={16} />
                {t("media.import")}
              </button>
            } />
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="ve-panel ve-preview">
      <div className="ve-panel__head">
        <h2 className="ve-panel__title">{t("preview.title")}</h2>
        <span className="ve-panel__sub ve-ellipsis">{t("preview.timeline")}</span>
      </div>
      <div className={screenClass} onClick={togglePlay}>
        <video ref={videoRef} playsInline preload="auto" className={cx(!activeVideo && "is-hidden", showFx && "is-under-fx")} />
        {showFx && activeVideo && <FxLayer video={videoRef} chain={fxChain} parts={fxParts} localTime={Math.max(0, time - activeVideo.start)} onUnavailable={onFxUnavailable} />}
        {!activeVideo && <span className="ve-screen__blank">{t("preview.noVideoHere")}</span>}
        {texts.map((item) => (
          <TextOverlay key={item.id} item={item} time={time} />
        ))}
        {cue && (
          <span
            key={cue.id} // har yangi qatorda animatsiya qaytadan boshlanadi
            className={cx("ve-screen__subtitle", `ve-screen__subtitle--${subtitleStyle.preset}`)}
            style={{ top: `${subtitleAnchor(ratio, activeMedia?.width, activeMedia?.height) * 100}%`, ["--sub-color" as string]: subtitleStyle.color }}
          >
            {subtitleStyle.preset === "karaoke" ? <KaraokeLine text={cue.text} start={cue.start} end={cue.end} time={time} /> : cue.text}
          </span>
        )}
      </div>
      {AUDIO_TRACKS.map((track, index) => (
        <audio key={track} ref={(el) => void (audioRefs.current[index] = el)} preload="auto" />
      ))}
      <div className="ve-transport">
        <IconButton
          icon="chevronLeft"
          label={t("preview.toStart")}
          onClick={() => {
            store.setPlaying(false);
            store.setTime(0);
          }}
        />
        <IconButton icon={playing ? "pause" : "play"} label={playing ? t("preview.pause") : t("preview.play")} variant="primary" size="lg" onClick={togglePlay} />
        <span className="ve-transport__time" aria-live="off">
          <strong>{formatTime(time)}</strong> / {formatTime(total)}
        </span>
      </div>
    </section>
  );
}
