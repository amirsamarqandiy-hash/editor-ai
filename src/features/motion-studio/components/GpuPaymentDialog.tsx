import { Modal, Notice, Button } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { GpuSettings } from "../../../pages/GpuSettings";

const BILLING_URL = "https://www.runpod.io/console/user/billing";
const KEYS_URL = "https://www.runpod.io/console/user/settings";
const SERVERLESS_URL = "https://www.runpod.io/console/serverless";

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
};

/**
 * GPU ijarasi va to'lov oynasi. To'lov RunPod'ning o'z sahifasida foydalanuvchi tomonidan qilinadi:
 * karta ma'lumotini ilova so'ramaydi, ko'rmaydi va saqlamaydi.
 */
export function GpuPaymentDialog({ open, onClose, onSaved }: Props) {
  const { t } = useI18n();
  const link = (href: string, label: string) => (
    <a className="ds-btn ds-btn--primary ds-btn--sm" href={href} target="_blank" rel="noreferrer noopener">
      {label}
    </a>
  );
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("motion.gpu.title")}
      description={t("motion.gpu.desc")}
      closeLabel={t("common.close")}
      size="md"
      footer={
        <Button variant="ghost" onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      <ol className="gpu-steps">
        <li>
          <strong>{t("motion.gpu.step1")}</strong>
          <p>{t("motion.gpu.step1Desc")}</p>
          {link(BILLING_URL, t("motion.gpu.openBilling"))}
        </li>
        <li>
          <strong>{t("motion.gpu.step2")}</strong>
          <p>{t("motion.gpu.step2Desc")}</p>
          {link(KEYS_URL, t("motion.gpu.openKeys"))}
        </li>
        <li>
          <strong>{t("motion.gpu.step3")}</strong>
          <p>{t("motion.gpu.step3Desc")}</p>
          {link(SERVERLESS_URL, t("motion.gpu.openServerless"))}
        </li>
        <li>
          <strong>{t("motion.gpu.step4")}</strong>
          <GpuSettings bare onSaved={onSaved} />
        </li>
      </ol>
      <Notice tone="info">{t("settings.gpu.payNote")}</Notice>
    </Modal>
  );
}
