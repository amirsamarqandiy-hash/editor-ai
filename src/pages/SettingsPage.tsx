import { Card, CardHeader, Icon } from "../design-system";
import { LANGUAGES, useI18n } from "../i18n/i18n-context";
import { Page } from "../app/Page";
import { hrefFor } from "../app/useRoute";
import { AiSettings } from "./AiSettings";
import { GpuSettings } from "./GpuSettings";

const APP_VERSION = "0.10.0";
const CURRENT_STAGE = 10;

export function SettingsPage() {
  const { t, language, setLanguage } = useI18n();

  return (
    <Page title={t("settings.title")} subtitle={t("settings.subtitle")} width="md">
      <div className="settings-stack">
        <Card>
          <CardHeader title={t("settings.language")} description={t("settings.languageHint")} />
          <div className="segmented" role="group" aria-label={t("settings.language")}>
            {LANGUAGES.map((code) => (
              <button key={code} type="button" aria-pressed={language === code} onClick={() => setLanguage(code)}>
                {t(`lang.${code}`)}
              </button>
            ))}
          </div>
        </Card>

        <AiSettings />

        <GpuSettings />

        <Card>
          <CardHeader title={t("settings.about")} />
          <div className="settings-row">
            <span className="settings-row__label">{t("settings.version")}</span>
            <span>{APP_VERSION}</span>
          </div>
          <div className="settings-row">
            <span className="settings-row__label">{t("settings.stage")}</span>
            <span>{t("common.stage", { n: CURRENT_STAGE })}</span>
          </div>
        </Card>

        <Card interactive padding="md">
          <a className="link-row" href={hrefFor("design")}>
            <Icon name="palette" size={22} />
            <span>
              {t("settings.designLink")}
              <small>{t("settings.designLinkDesc")}</small>
            </span>
            <Icon name="chevronRight" size={18} />
          </a>
        </Card>
      </div>
    </Page>
  );
}
