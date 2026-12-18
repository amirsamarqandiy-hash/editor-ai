import { Button, Modal, Notice, Select } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { ExportController } from "../export/useExport";
import { formatBytes } from "../media/validateFile";
import { outputSize } from "../exportSize";
import { formatTime } from "../timeline/timelineMath";
import { FPS_OPTIONS, RATIOS, RESOLUTIONS, type ExportSettings, type Fps, type Ratio, type Resolution } from "../types";

type ExportDialogProps = {
  open: boolean;
  onClose: () => void;
  settings: ExportSettings;
  onChange: (settings: ExportSettings) => void;
  ratio: Ratio;
  onRatioChange: (ratio: Ratio) => void;
  total: number;
  exporter: ExportController;
  onStart: () => void;
};

/**
 * Eksport sozlamalari. Sozlamalar loyiha holatida saqlanadi.
 * MP4 shu kompyuterdagi FFmpeg bilan yasaladi; progress haqiqiy.
 */
export function ExportDialog({ open, onClose, settings, onChange, ratio, onRatioChange, total, exporter, onStart }: ExportDialogProps) {
  const { t } = useI18n();
  const size = outputSize(settings.resolution, ratio);
  const { state, available, reset } = exporter;
  const busy = state.status === "uploading" || state.status === "rendering";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("export.title")}
      description={t("export.subtitle")}
      closeLabel={t("common.close")}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.close")}
          </Button>
          {busy ? (
            <Button variant="danger" onClick={reset}>
              {t("export.cancelRender")}
            </Button>
          ) : (
            <Button variant="primary" icon="download" disabled={!available || total <= 0} onClick={onStart}>
              {t("export.start")}
            </Button>
          )}
        </>
      }
    >
      <div className="ve-export">
        <div className="ve-export__grid">
          <Select
            label={t("export.resolution")}
            value={settings.resolution}
            onChange={(event) => onChange({ ...settings, resolution: event.target.value as Resolution })}
            options={RESOLUTIONS.map((value) => ({ value, label: value === "2160p" ? "4K (2160p)" : value }))}
            hint={settings.resolution === "2160p" ? t("export.4kHint") : undefined}
          />
          <Select
            label={t("editor.ratio")}
            value={ratio}
            onChange={(event) => onRatioChange(event.target.value as Ratio)}
            options={RATIOS.map((value) => ({ value, label: t(`export.ratio.${value}`) }))}
          />
          <Select
            label={t("export.fps")}
            value={String(settings.fps)}
            onChange={(event) => onChange({ ...settings, fps: Number(event.target.value) as Fps })}
            options={FPS_OPTIONS.map((value) => ({ value: String(value), label: `${value} fps` }))}
          />
          <Select
            label={t("export.quality")}
            value={settings.quality}
            onChange={(event) => onChange({ ...settings, quality: event.target.value as ExportSettings["quality"] })}
            options={[
              { value: "standard", label: t("export.quality.standard") },
              { value: "high", label: t("export.quality.high") },
            ]}
          />
        </div>

        <dl className="ve-export__summary">
          <div>
            <dt>{t("export.format")}</dt>
            <dd>MP4 (H.264 + AAC)</dd>
          </div>
          <div>
            <dt>{t("export.size")}</dt>
            <dd>
              {size.width} × {size.height}
            </dd>
          </div>
          <div>
            <dt>{t("export.length")}</dt>
            <dd>{formatTime(total)}</dd>
          </div>
        </dl>

        {available === false && <Notice tone="warning" title={t("export.unavailableTitle")}>{t("export.error.ffmpeg")}</Notice>}
        {total <= 0 && <Notice>{t("export.empty")}</Notice>}
        {busy && (
          <div className="ve-export__progress" role="status">
            <p>
              {state.status === "uploading"
                ? t("export.uploading", { done: state.done, count: state.count })
                : t("export.rendering", { percent: Math.floor(state.progress * 100) })}
            </p>
            <progress max={1} value={state.status === "rendering" ? state.progress : undefined} />
          </div>
        )}
        {state.status === "error" && <Notice tone="danger">{t(state.errorKey)}</Notice>}
        {state.status === "done" && (
          <Notice tone="success" title={t("export.doneTitle")}>
            <p>{t("export.doneText", { size: formatBytes(state.size) })}</p>
            <a className="ds-btn ds-btn--primary ds-btn--sm" href={state.url} download="editora-video.mp4">
              {t("export.download")}
            </a>
          </Notice>
        )}
      </div>
    </Modal>
  );
}
