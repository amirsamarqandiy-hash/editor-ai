import { Badge, Card, CardHeader, Icon, type BadgeTone } from "../design-system";
import { useI18n } from "../i18n/i18n-context";
import type { TranslationKey } from "../i18n/uz";
import { Page } from "../app/Page";
import { hrefFor } from "../app/useRoute";

type Status = "available" | "partial" | "planned";

/* Haqiqiy holat. Yangi imkoniyat ishga tushganda shu ro'yxat yangilanadi. */
const STATUS: Array<{ key: TranslationKey; status: Status; stage?: number; localOnly?: boolean }> = [
  { key: "home.status.upload", status: "available", localOnly: true },
  { key: "home.status.timeline", status: "available", localOnly: true },
  { key: "home.status.ai", status: "planned", stage: 8 },
  { key: "home.status.export", status: "planned", stage: 6 },
  { key: "home.status.motionUi", status: "partial", localOnly: true },
  { key: "home.status.motion", status: "planned", stage: 9 },
  { key: "home.status.account", status: "planned", stage: 11 },
];

const tone: Record<Status, BadgeTone> = { available: "success", partial: "warning", planned: "neutral" };
const label: Record<Status, TranslationKey> = { available: "common.available", partial: "common.partial", planned: "common.planned" };

export function HomePage() {
  const { t } = useI18n();

  return (
    <Page title={t("home.title")} subtitle={t("home.subtitle")}>
      <section className="page-section home-products">
        <a className="home-product" href={hrefFor("editor")}>
          <span className="home-product__icon">
            <Icon name="film" size={24} />
          </span>
          <h2 className="home-product__title">{t("nav.editor")}</h2>
          <p className="home-product__desc">{t("home.editorDesc")}</p>
          <span className="home-product__footer">
            <Badge tone="warning" dot>
              {t("common.partial")}
            </Badge>
            <span className="home-product__cta">
              {t("common.open")} <Icon name="chevronRight" size={16} />
            </span>
          </span>
        </a>

        <a className="home-product home-product--motion" href={hrefFor("motion")}>
          <span className="home-product__icon">
            <Icon name="cube" size={24} />
          </span>
          <h2 className="home-product__title">{t("nav.motion")}</h2>
          <p className="home-product__desc">{t("home.motionDesc")}</p>
          <span className="home-product__footer">
            <Badge tone="warning" dot>
              {t("common.partial")}
            </Badge>
            <span className="home-product__cta">
              {t("common.open")} <Icon name="chevronRight" size={16} />
            </span>
          </span>
        </a>
      </section>

      <section className="page-section">
        <Card>
          <CardHeader title={t("home.statusTitle")} description={t("home.statusDesc")} />
          <div className="status-list">
            {STATUS.map((item) => (
              <div className="status-row" key={item.key}>
                <div className="status-row__label">
                  {t(item.key)}
                  {item.localOnly && <span className="status-row__note"> · {t("home.status.localNote")}</span>}
                </div>
                <div className="status-row__badges">
                  {item.stage && <Badge tone="neutral">{t("common.stage", { n: item.stage })}</Badge>}
                  <Badge tone={tone[item.status]} dot>
                    {t(label[item.status])}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </section>
    </Page>
  );
}
