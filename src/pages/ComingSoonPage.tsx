import { Badge, Card, EmptyState, Notice, type IconName } from "../design-system";
import { useI18n } from "../i18n/i18n-context";
import type { TranslationKey } from "../i18n/uz";
import { Page } from "../app/Page";

type ComingSoonPageProps = {
  titleKey: TranslationKey;
  descriptionKey: TranslationKey;
  icon: IconName;
  stage: number;
  /** Qo'shimcha muhim ogohlantirish (masalan, to'lovlar haqida). */
  noticeKey?: TranslationKey;
};

/**
 * Hali qurilmagan bo'lim. Soxta ma'lumot ko'rsatmaydi —
 * bo'lim nima uchunligini va qaysi bosqichda qurilishini ochiq aytadi.
 */
export function ComingSoonPage({ titleKey, descriptionKey, icon, stage, noticeKey }: ComingSoonPageProps) {
  const { t } = useI18n();
  return (
    <Page title={t(titleKey)} actions={<Badge tone="neutral">{t("common.stage", { n: stage })}</Badge>} width="md">
      <div className="coming-soon">
        <Card padding="none">
          <EmptyState icon={icon} title={t("common.comingInStage", { n: stage })} description={t(descriptionKey)} />
        </Card>
        {noticeKey && <Notice tone="info">{t(noticeKey)}</Notice>}
      </div>
    </Page>
  );
}
