import { Badge, Button } from "../../design-system";
import { useI18n } from "../../i18n/i18n-context";
import { useServerStatus } from "../../services/useServerStatus";

/*
 * Loyiha holati belgisi va "Saqlash" tugmasi (Video Editor va Motion Studio uchun umumiy).
 * new — hali saqlanmagan; dirty — o'zgarish bor; saved — hammasi saqlangan.
 */

export type SaveState = "new" | "dirty" | "saved" | "saving";

type StatusProps = {
  state: SaveState;
  /** 0 dan 1 gacha (faqat saqlanayotganda). */
  progress?: number;
};

export function SaveStatus({ state, progress = 0 }: StatusProps) {
  const { t } = useI18n();
  const offline = useServerStatus() === "offline";

  if (state === "saving") {
    return (
      <Badge tone="info" dot>
        {t("save.saving", { pct: Math.round(progress * 100) })}
      </Badge>
    );
  }
  if (state === "saved") {
    return (
      <Badge tone="success" dot>
        {t("save.saved")}
      </Badge>
    );
  }
  if (offline) {
    return (
      <Badge tone="danger" dot>
        {t("save.offline")}
      </Badge>
    );
  }
  return (
    <Badge tone="warning" dot>
      {state === "new" ? t("save.new") : t("save.dirty")}
    </Badge>
  );
}

type ButtonProps = {
  state: SaveState;
  onSave: () => void;
  /** Saqlash uchun hech narsa yo'q (bo'sh loyiha). */
  disabled?: boolean;
};

export function SaveButton({ state, onSave, disabled }: ButtonProps) {
  const { t } = useI18n();
  const offline = useServerStatus() === "offline";
  return (
    <Button
      variant="secondary"
      icon="save"
      loading={state === "saving"}
      disabled={disabled || state === "saved" || state === "saving"}
      onClick={onSave}
      title={offline ? t("save.offlineHint") : t("save.hint")}
    >
      {t("save.button")}
    </Button>
  );
}
