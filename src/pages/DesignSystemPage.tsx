import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  Input,
  LoadingState,
  Menu,
  Modal,
  Notice,
  Select,
  Skeleton,
  Switch,
  Textarea,
  useToast,
  type IconName,
  type ToastTone,
} from "../design-system";
import { useI18n } from "../i18n/i18n-context";
import type { TranslationKey } from "../i18n/uz";
import { Page } from "../app/Page";

const SWATCHES = [
  ["--bg-0", "#070708"],
  ["--bg-2", "#141416"],
  ["--bg-4", "#242428"],
  ["--border-2", "#2b2b30"],
  ["--text-1", "#ededee"],
  ["--text-2", "#a9a9b1"],
  ["--accent", "#c1121f"],
  ["--cyan", "#ff6b76"],
  ["--success", "#34d399"],
  ["--warning", "#facc15"],
  ["--danger", "#fb7196"],
  ["--info", "#60a5fa"],
] as const;

const TYPE_SCALE = [
  ["--fs-4xl", 36, 700],
  ["--fs-3xl", 28, 700],
  ["--fs-2xl", 22, 600],
  ["--fs-xl", 18, 600],
  ["--fs-lg", 16, 400],
  ["--fs-md", 14, 400],
  ["--fs-sm", 13, 400],
  ["--fs-xs", 12, 400],
] as const;

const TOASTS: Array<[ToastTone, TranslationKey]> = [
  ["info", "ds.toastInfo"],
  ["success", "ds.toastSuccess"],
  ["warning", "ds.toastWarning"],
  ["danger", "ds.toastDanger"],
];

const MENU_DEMO: Array<{ key: TranslationKey; icon: IconName; danger?: boolean }> = [
  { key: "ds.menuRename", icon: "image" },
  { key: "ds.menuDuplicate", icon: "template" },
  { key: "ds.menuDelete", icon: "trash", danger: true },
];

/** Barcha umumiy komponentlarni bir joyda ko'rsatadi — dizaynni tekshirish uchun. */
export function DesignSystemPage() {
  const { t } = useI18n();
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [switchOn, setSwitchOn] = useState(true);

  return (
    <Page title={t("ds.title")} subtitle={t("ds.subtitle")}>
      <section className="page-section">
        <h2 className="page-section__title">{t("ds.colors")}</h2>
        <div className="ds-demo-grid">
          {SWATCHES.map(([name, hex]) => (
            <div className="ds-swatch" key={name}>
              <div className="ds-swatch__color" style={{ background: `var(${name})` }} />
              <div className="ds-swatch__meta">
                <code>{name}</code>
                {hex}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="page-section">
        <h2 className="page-section__title">{t("ds.typography")}</h2>
        <Card>
          <div className="ds-type-scale">
            {TYPE_SCALE.map(([name, size, weight]) => (
              <div className="ds-type-scale__item" key={name}>
                <code>
                  {name} · {size}px
                </code>
                <span style={{ fontSize: size, fontWeight: weight, lineHeight: 1.25 }}>
                  {size >= 18 ? t("ds.typeSample") : t("ds.bodySample")}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </section>

      <section className="page-section">
        <h2 className="page-section__title">{t("ds.buttons")}</h2>
        <Card>
          <div className="ds-row">
            <Button variant="primary" icon="sparkles">
              {t("ds.primary")}
            </Button>
            <Button variant="secondary" icon="upload">
              {t("ds.secondary")}
            </Button>
            <Button variant="ghost">{t("ds.ghost")}</Button>
            <Button variant="danger" icon="trash">
              {t("ds.danger")}
            </Button>
          </div>
          <div className="ds-row">
            <Button variant="primary" size="sm">
              {t("ds.primary")} S
            </Button>
            <Button variant="primary" size="md">
              {t("ds.primary")} M
            </Button>
            <Button variant="primary" size="lg">
              {t("ds.primary")} L
            </Button>
            <Button variant="primary" loading>
              {t("ds.loading")}
            </Button>
            <Button variant="secondary" disabled>
              {t("ds.disabled")}
            </Button>
          </div>
          <div className="ds-row">
            <IconButton icon="play" label="Play" variant="secondary" />
            <IconButton icon="pause" label="Pause" variant="secondary" />
            <IconButton icon="plus" label="+" variant="primary" />
            <IconButton icon="download" label={t("editor.export")} />
            <IconButton icon="settings" label={t("nav.settings")} />
          </div>
        </Card>
      </section>

      <section className="page-section">
        <h2 className="page-section__title">{t("ds.inputs")}</h2>
        <Card>
          <div className="ds-form-grid">
            <Input label={t("ds.inputLabel")} placeholder={t("ds.inputPlaceholder")} hint={t("ds.inputHint")} />
            <Input label={t("ds.inputErrorLabel")} defaultValue="editora@" error={t("ds.inputError")} type="email" />
            <Textarea label={t("ds.textareaLabel")} placeholder={t("ds.textareaPlaceholder")} />
            <div className="settings-stack">
              <Select
                label={t("ds.selectLabel")}
                defaultValue="16:9"
                options={[
                  { value: "16:9", label: "16:9" },
                  { value: "9:16", label: "9:16" },
                  { value: "1:1", label: "1:1" },
                ]}
              />
              <Switch checked={switchOn} onChange={setSwitchOn} label={t("ds.switchLabel")} description={t("ds.switchDesc")} />
            </div>
          </div>
        </Card>
      </section>

      <section className="page-section">
        <h2 className="page-section__title">{t("ds.cards")}</h2>
        <div className="ds-states-grid">
          <Card>
            <CardHeader
              title={t("ds.cardTitle")}
              description={t("ds.cardDesc")}
              actions={
                <Menu
                  triggerLabel={t("ds.menuLabel")}
                  trigger={<Icon name="more" size={20} strokeWidth={3} />}
                  items={MENU_DEMO.map(({ key, icon, danger }) => ({
                    id: key,
                    label: t(key),
                    icon,
                    danger,
                    onSelect: () => toast.show({ title: t("ds.menuPicked", { item: t(key) }), tone: danger ? "danger" : "info" }),
                  }))}
                />
              }
            />
            <p style={{ color: "var(--text-2)" }}>{t("ds.cardBody")}</p>
          </Card>
          <Card>
            <div className="ds-row">
              <Badge>Neutral</Badge>
              <Badge tone="accent">Accent</Badge>
              <Badge tone="success" dot>
                {t("common.available")}
              </Badge>
              <Badge tone="warning" dot>
                {t("common.partial")}
              </Badge>
              <Badge tone="danger">{t("common.notConnected")}</Badge>
              <Badge tone="info">{t("common.stage", { n: 2 })}</Badge>
            </div>
            <div className="ds-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
              <Skeleton width="70%" />
              <Skeleton width="90%" />
              <Skeleton width="40%" />
            </div>
          </Card>
          <Notice tone="info">{t("ds.noticeInfo")}</Notice>
        </div>
      </section>

      <section className="page-section">
        <h2 className="page-section__title">{t("ds.feedback")}</h2>
        <div className="ds-states-grid">
          <Card padding="none">
            <EmptyState compact icon="folder" title={t("ds.emptyTitle")} description={t("ds.emptyText")} action={<Button variant="primary" icon="plus" size="sm">{t("ds.primary")}</Button>} />
          </Card>
          <Card padding="none">
            <LoadingState title={t("ds.loadingTitle")} />
          </Card>
          <Card padding="none">
            <ErrorState compact title={t("ds.errorTitle")} description={t("ds.errorText")} action={<Button size="sm">{t("ds.retry")}</Button>} />
          </Card>
        </div>
      </section>

      <section className="page-section">
        <h2 className="page-section__title">{t("ds.overlays")}</h2>
        <Card>
          <div className="ds-row">
            <Button variant="primary" onClick={() => setModalOpen(true)}>
              {t("ds.openModal")}
            </Button>
            {TOASTS.map(([tone, key]) => (
              <Button key={tone} onClick={() => toast.show({ title: t(key), description: t("ds.toastText"), tone })}>
                {t(key)}
              </Button>
            ))}
          </div>
        </Card>
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t("ds.modalTitle")}
        closeLabel={t("common.close")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" icon="trash" onClick={() => setModalOpen(false)}>
              {t("common.delete")}
            </Button>
          </>
        }
      >
        {t("ds.modalText")}
      </Modal>
    </Page>
  );
}
