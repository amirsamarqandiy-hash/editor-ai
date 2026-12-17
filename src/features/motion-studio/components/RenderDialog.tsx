import { Button, Modal, Notice, Select } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { outputSize } from "../../video-editor/exportSize";
import { RENDER_FPS, RENDER_RESOLUTIONS, type MotionSettings, type RenderFps, type RenderQuality, type RenderResolution, type RenderSettings } from "../types";

type Props = {
  open: boolean;
  onClose: () => void;
  motion: MotionSettings;
  settings: RenderSettings;
  onChange: (settings: RenderSettings) => void;
};

/**
 * Render sozlamalari. Haqiqiy Blender render hali ulanmagan:
 * tugma o'chiq va sababi ochiq yozilgan. Soxta progress ko'rsatilmaydi.
 */
export function RenderDialog({ open, onClose, motion, settings, onChange }: Props) {
  const { t } = useI18n();
  const size = outputSize(settings.resolution, motion.ratio);
  const frames = Math.round(motion.duration * settings.fps);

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
          <Button variant="primary" icon="cube" disabled>
            {t("motion.render.start")}
          </Button>
        </>
      }
    >
      <div className="ms-render">
        <div className="ms-render__grid">
          <Select
            label={t("export.resolution")}
            value={settings.resolution}
            onChange={(event) => onChange({ ...settings, resolution: event.target.value as RenderResolution })}
            options={RENDER_RESOLUTIONS.map((value) => ({ value, label: value === "2160p" ? "4K (2160p)" : value }))}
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
            hint={settings.quality === "draft" ? t("motion.render.draftHint") : t("motion.render.finalHint")}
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

        <Notice tone="warning" title={t("motion.render.notReadyTitle")}>
          {t("motion.render.notReady")}
        </Notice>
      </div>
    </Modal>
  );
}
