import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, IconButton } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { canvasSize, drawFrame, type FrameAssets } from "../preview/drawFrame";
import type { MotionSettings } from "../types";

type Props = { settings: MotionSettings; assets: FrameAssets };

/** Kuchsiz kompyuter uchun: kanvas uzun tomoni 640px dan oshmaydi. */
const LONG_SIDE = 640;

function formatSeconds(value: number): string {
  return `${value.toFixed(1)} s`;
}

/**
 * Brauzerdagi taxminiy ko'rinish. Har kadr shu yerda chiziladi (haqiqiy vaqtda),
 * lekin bu Blender render emas — buni foydalanuvchiga ochiq aytamiz.
 */
export function MotionPreview({ settings, assets }: Props) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const timeRef = useRef(settings.duration * 0.85);
  const [playing, setPlaying] = useState(false);
  // Video elementi ref orqali boshqariladi (props'dagi obyektni to'g'ridan-to'g'ri o'zgartirmaslik uchun)
  const videoRef = useRef<HTMLVideoElement | undefined>(undefined);
  useEffect(() => {
    videoRef.current = assets.video;
  }, [assets.video]);

  const { width, height } = canvasSize(settings.ratio, LONG_SIDE);
  const dpr = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);

  // Joriy kadrni chizish va vaqt ko'rsatkichini yangilash (React qayta chizmasdan)
  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    // Vaqt yangi davomiylikdan oshib ketmasin
    if (timeRef.current > settings.duration) timeRef.current = settings.duration;
    // Video ustiga effekt: video kadri ham shu vaqtga keltiriladi (ijro paytida video o'zi yuradi)
    const video = videoRef.current;
    if (video && video.paused && Math.abs(video.currentTime - timeRef.current) > 0.04) video.currentTime = timeRef.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawFrame(ctx, settings, assets, width, height, timeRef.current);
    if (rangeRef.current) rangeRef.current.value = String(timeRef.current);
    if (labelRef.current) labelRef.current.textContent = `${formatSeconds(timeRef.current)} / ${formatSeconds(settings.duration)}`;
  }, [settings, assets, width, height, dpr]);

  // Sozlama o'zgarsa — darhol qayta chizish
  useEffect(() => {
    paint();
  }, [paint]);

  // Video kadri tayyor bo'lganda (qidiruvdan keyin) qayta chizish
  useEffect(() => {
    const video = assets.video;
    if (!video) return;
    video.addEventListener("seeked", paint);
    video.addEventListener("loadeddata", paint);
    return () => {
      video.removeEventListener("seeked", paint);
      video.removeEventListener("loadeddata", paint);
    };
  }, [assets.video, paint]);

  // Ijro: requestAnimationFrame bilan haqiqiy vaqt bo'yicha
  useEffect(() => {
    if (!playing) return;
    const video = videoRef.current;
    let frame = 0;
    let last = performance.now();
    if (video) {
      video.currentTime = timeRef.current;
      void video.play().catch(() => undefined);
    }
    const tick = (now: number) => {
      const delta = (now - last) / 1000;
      last = now;
      // Video bo'lsa vaqt videoning o'zidan olinadi (kadr va effekt bir-biridan qochmasin)
      timeRef.current = video && !video.paused ? video.currentTime : timeRef.current + delta;
      if (timeRef.current >= settings.duration || (video && video.ended)) {
        timeRef.current = 0; // aylanma ijro
        if (video) {
          video.currentTime = 0;
          void video.play().catch(() => undefined);
        }
      }
      paint();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      video?.pause();
    };
  }, [playing, paint, settings.duration, assets.video]);

  function seek(value: number) {
    timeRef.current = value;
    paint();
  }

  return (
    <section className="ms-panel ms-preview" aria-label={t("motion.preview.title")}>
      <div className="ms-preview__head">
        <h2 className="ms-panel__title">{t("motion.preview.title")}</h2>
        <Badge tone="warning">{t("motion.preview.badge")}</Badge>
      </div>
      <div className={`ms-stage ms-stage--${settings.ratio.replace(":", "x")}`}>
        <canvas
          ref={canvasRef}
          width={Math.round(width * dpr)}
          height={Math.round(height * dpr)}
          className="ms-stage__canvas"
          role="img"
          aria-label={t("motion.preview.canvasLabel", { headline: settings.headline })}
        />
      </div>
      <div className="ms-transport">
        <IconButton icon="skipBack" label={t("preview.toStart")} onClick={() => seek(0)} />
        <IconButton
          icon={playing ? "pause" : "play"}
          label={playing ? t("motion.preview.pause") : t("motion.preview.play")}
          variant="primary"
          size="lg"
          onClick={() => setPlaying((value) => !value)}
        />
        <input
          ref={rangeRef}
          type="range"
          className="ve-range ms-transport__range"
          min={0}
          max={settings.duration}
          step={0.01}
          aria-label={t("motion.preview.position")}
          onInput={(event) => {
            setPlaying(false);
            seek(Number((event.target as HTMLInputElement).value));
          }}
        />
        <span ref={labelRef} className="ms-transport__time" aria-live="off" />
      </div>
      <p className="ms-muted">{t("motion.preview.note")}</p>
    </section>
  );
}
