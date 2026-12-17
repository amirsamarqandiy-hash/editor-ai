import { useState, type DragEvent } from "react";
import { Button, Icon, Modal, Notice, cx } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { AUDIO_EXTENSIONS, formatBytes, SIZE_LIMITS, VIDEO_EXTENSIONS } from "../media/validateFile";

type ImportDialogProps = {
  open: boolean;
  onClose: () => void;
  onFiles: (files: FileList) => void;
  onPickVideo: () => void;
  onPickAudio: () => void;
};

/** Fayl qo'shish oynasi: sudrab tashlash maydoni, tanlash tugmalari, formatlar va hajm cheklovlari. */
export function ImportDialog({ open, onClose, onFiles, onPickVideo, onPickAudio }: ImportDialogProps) {
  const { t } = useI18n();
  const [over, setOver] = useState(false);

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setOver(false);
    if (event.dataTransfer.files.length > 0) {
      onFiles(event.dataTransfer.files);
      onClose();
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={t("import.title")} description={t("import.subtitle")} closeLabel={t("common.close")} size="md">
      <div
        className={cx("ve-dropzone", over && "is-over")}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <span className="ve-dropzone__icon">
          <Icon name="upload" size={28} />
        </span>
        <p className="ve-dropzone__title">{t("import.dropTitle")}</p>
        <p className="ve-dropzone__hint">{t("import.dropHint")}</p>
        <div className="ve-dropzone__actions">
          <Button
            variant="primary"
            icon="film"
            onClick={() => {
              onPickVideo();
              onClose();
            }}
          >
            {t("media.uploadVideos")}
          </Button>
          <Button
            icon="music"
            onClick={() => {
              onPickAudio();
              onClose();
            }}
          >
            {t("media.addAudio")}
          </Button>
        </div>
      </div>

      <dl className="ve-formats">
        <div>
          <dt>{t("media.videos")}</dt>
          <dd>
            {VIDEO_EXTENSIONS.map((ext) => ext.toUpperCase()).join(", ")} · {t("import.maxSize", { size: formatBytes(SIZE_LIMITS.video) })}
          </dd>
        </div>
        <div>
          <dt>{t("media.audio")}</dt>
          <dd>
            {AUDIO_EXTENSIONS.map((ext) => ext.toUpperCase()).join(", ")} · {t("import.maxSize", { size: formatBytes(SIZE_LIMITS.audio) })}
          </dd>
        </div>
      </dl>

      <Notice tone="info">{t("import.localNotice")}</Notice>
    </Modal>
  );
}
