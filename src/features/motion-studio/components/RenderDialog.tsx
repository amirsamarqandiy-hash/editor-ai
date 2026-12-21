import { useState } from "react";
import { Button, Modal, Notice, Select } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { formatBytes } from "../../video-editor/media/validateFile";
import type { BlenderRenderController, RenderTarget } from "../render/useBlenderRender";
import { RENDER_FPS, RENDER_RESOLUTIONS, type MotionSettings, type RenderFps, type RenderQuality, type RenderResolution, type RenderSettings } from "../types";

type Props = {
  open: boolean;
  onClose: () => void;
  motion: MotionSettings;
  settings: RenderSettings;
  onChange: (settings: RenderSettings) => void;
  renderer: BlenderRenderController;
  /** Tanlangan shablon uchun mahsulot rasmi kerak, lekin yuklanmagan. */
  missingProduct: boolean;
  /** "Videoga effekt" shabloni tanlangan, lekin video yuklanmagan. */
  missingVideo: boolean;
  /** Rasm rejimi tanlangan, lekin rasm yuklanmagan. */
  missingImage: boolean;
  /** Rasm va video rejimida sarlavha shart emas. */
  headlineOptional: boolean;
  /** Video ustiga effekt faqat shu kompyuterda (GPU serverga video yuborilmaydi). */
  videoTemplate: boolean;
  target: RenderTarget;
  onTargetChange: (target: RenderTarget) => void;
  onOpenGpu: () => void;
  onStart: () => void;
};

const SHORT_SIDE = { "360p": 360, "720p": 720, "1080p": 1080, "2160p": 2160 } as const;

/** Chiqish o'lchami: Blender skripti bilan bir xil hisob (qisqa tomon + nisbat). */
function sizeOf(resolution: keyof typeof SHORT_SIDE, ratio: MotionSettings["ratio"]) {
  const short = SHORT_SIDE[resolution];
  if (ratio === "1:1") return { width: short, height: short };
  const long = Math.round((short * 16) / 9 / 2) * 2;
  return ratio === "16:9" ? { width: long, height: short } : { width: short, height: long };
}

/**
 * Render sozlamalari va haqiqiy Blender render (9-bosqich).
 * Progress Blender'ning tayyor kadrlaridan olinadi; soxta foiz yo'q.
 */
export function RenderDialog({ open, onClose, motion, settings, onChange, renderer, missingProduct, missingVideo, missingImage, headlineOptional, videoTemplate, target, onTargetChange, onOpenGpu, onStart }: Props) {
  const { t } = useI18n();
  const size = sizeOf(settings.resolution, motion.ratio);
  const frames = Math.round(motion.duration) * settings.fps;
  const { state, available, gpuAvailable, reset } = renderer;
  // GPU render pullik: har safar foydalanuvchi aniq tasdiqlaydi
  const [confirming, setConfirming] = useState(false);
  const gpu = target === "gpu";
  const busy = state.status === "uploading" || state.status === "preparing" || state.status === "rendering";
  const noHeadline = !headlineOptional && !motion.headline.trim();
  const blocked = (gpu ? !gpuAvailable : available !== true || settings.quality === "final") || noHeadline || missingProduct || missingVideo || missingImage || (gpu && videoTemplate);
  const eta =
    state.status === "rendering" && state.rate !== null ? Math.max(1, Math.round((state.rate * (state.total - state.frame)) / 60)) : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("motion.render.title")}
      description={t("motion.render.subtitle")}
      closeLabel={t("common.close")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.close")}
          </Button>
          {busy ? (
            <Button variant="danger" onClick={reset}>
              {t("motion.render.cancel")}
            </Button>
          ) : confirming ? (
            <Button
              variant="primary"
              icon="cube"
              onClick={() => {
                setConfirming(false);
                onStart();
              }}
            >
              {t("motion.render.gpuConfirm")}
            </Button>
          ) : (
            <Button variant="primary" icon="cube" disabled={blocked} onClick={() => (gpu ? setConfirming(true) : onStart())}>
              {t("motion.render.start")}
            </Button>
          )}
        </>
      }
    >
      <div className="ms-render">
        <div className="ms-render__grid">
          <Select
            label={t("motion.render.where")}
            value={target}
            onChange={(event) => {
              setConfirming(false);
              onTargetChange(event.target.value as RenderTarget);
            }}
            options={[
              { value: "local", label: t("motion.render.whereLocal") },
              { value: "gpu", label: gpuAvailable ? t("motion.render.whereGpu") : t("motion.render.whereGpuOff") },
            ]}
            disabled={busy}
            hint={gpu ? t("motion.render.gpuHint") : t("motion.render.localHint")}
            wrapperClassName="ms-render__wide"
          />
          <Select
            label={t("export.resolution")}
            value={settings.resolution}
            onChange={(event) => onChange({ ...settings, resolution: event.target.value as RenderResolution })}
            options={RENDER_RESOLUTIONS.map((value) => ({ value, label: value === "2160p" ? "4K (2160p)" : value }))}
            disabled={busy}
            hint={settings.resolution === "2160p" ? t("export.4kHint") : undefined}
          />
          <Select
            label={t("export.fps")}
            value={String(settings.fps)}
            onChange={(event) => onChange({ ...settings, fps: Number(event.target.value) as RenderFps })}
            options={RENDER_FPS.map((value) => ({ value: String(value), label: `${value} fps` }))}
          />
          <Select
            label={t("motion.render.quality")}
            value={settings.quality}
            onChange={(event) => onChange({ ...settings, quality: event.target.value as RenderQuality })}
            options={[
              { value: "draft", label: t("motion.render.draft") },
              { value: "final", label: t("motion.render.final") },
            ]}
            hint={settings.quality === "draft" ? t("motion.render.draftHint") : gpu ? t("motion.render.finalHint") : t("motion.render.finalLocalHint")}
            wrapperClassName="ms-render__wide"
          />
        </div>

        <dl className="ms-render__summary">
          <div>
            <dt>{t("export.format")}</dt>
            <dd>MP4 (H.264)</dd>
          </div>
          <div>
            <dt>{t("export.size")}</dt>
            <dd>
              {size.width}×{size.height}
            </dd>
          </div>
          <div>
            <dt>{t("motion.render.frames")}</dt>
            <dd>{t("motion.render.framesValue", { n: frames, s: motion.duration })}</dd>
          </div>
        </dl>

        {available === false && <Notice tone="warning">{t("motion.render.unavailable")}</Notice>}
        {!gpu && settings.quality === "final" && <Notice tone="warning">{t("motion.render.finalNotConnected")}</Notice>}
        {gpu && !gpuAvailable && (
          <Notice tone="warning">
            <p>{t("motion.render.gpuSetup")}</p>
            <Button size="sm" variant="primary" onClick={onOpenGpu}>
              {t("motion.render.gpuPayButton")}
            </Button>
          </Notice>
        )}
        {gpu && confirming && (
          <Notice tone="warning" title={t("motion.render.gpuPaidTitle")}>
            {t("motion.render.gpuPaid", { minutes: 20 })}
          </Notice>
        )}
        {noHeadline && <Notice>{t("motion.render.needHeadline")}</Notice>}
        {missingProduct && <Notice>{t("motion.render.needProduct")}</Notice>}
        {missingVideo && <Notice>{t("motion.render.needVideo")}</Notice>}
        {missingImage && <Notice>{t("motion.render.needImage")}</Notice>}
        {gpu && videoTemplate && <Notice>{t("motion.render.error.videoLocal")}</Notice>}
        {!gpu && !busy && state.status === "idle" && (
          <Notice tone="warning" title={t("motion.render.slowTitle")}>
            {t("motion.render.slow")}
          </Notice>
        )}

        {busy && (
          <div className="ve-export__progress" role="status">
            <p>
              {state.status === "uploading" && t("motion.render.uploading")}
              {state.status === "preparing" && (gpu ? t(state.phase === "running" ? "motion.render.gpuRunning" : "motion.render.gpuQueued") : t("motion.render.preparing"))}
              {state.status === "rendering" && t("motion.render.progress", { frame: state.frame, total: state.total, percent: Math.floor((state.frame / state.total) * 100) })}
              {eta !== null && ` · ${t("motion.render.eta", { min: eta })}`}
            </p>
            <progress max={1} value={state.status === "rendering" ? state.frame / state.total : undefined} />
          </div>
        )}
        {state.status === "error" && <Notice tone="danger">{t(state.errorKey)}</Notice>}
        {state.status === "done" && (
          <Notice tone="success" title={t("motion.render.doneTitle")}>
            <p>{t("motion.render.doneText", { size: formatBytes(state.size) })}</p>
            <a className="ds-btn ds-btn--primary ds-btn--sm" href={state.url} download="editora-3d.mp4">
              {t("motion.render.download")}
            </a>
          </Notice>
        )}
      </div>
    </Modal>
  );
}
