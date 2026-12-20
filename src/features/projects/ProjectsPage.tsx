import { useCallback, useEffect, useMemo, useState } from "react";
import { Page } from "../../app/Page";
import { hrefFor } from "../../app/useRoute";
import { Badge, Button, Card, EmptyState, ErrorState, Icon, Input, LoadingState, Menu, Modal, Notice, useToast } from "../../design-system";
import { useI18n, type Language } from "../../i18n/i18n-context";
import { ApiFailure, projectsApi, type ProjectListItem, type ProjectType } from "../../services/projectsApi";
import { reportServerOffline, reportServerOnline } from "../../services/useServerStatus";
import { formatBytes } from "../video-editor/media/validateFile";
import "./projects.css";

/*
 * "Loyihalarim": shu kompyuterda saqlangan Video Editor va Motion Studio loyihalari.
 * Soxta ma'lumot ko'rsatilmaydi: server ishlamasa, buni ochiq aytadi.
 */

type Filter = "all" | ProjectType;

/** Sana formati: o'zbekchada brauzerlar "uz" ni har xil ko'rsatadi, shuning uchun kun.oy.yil ko'rinishidagi en-GB olinadi. */
const DATE_LOCALES: Record<Language, string> = { uz: "en-GB", en: "en-US", ru: "ru-RU", kk: "kk-KZ", ky: "ky-KG" };
type Loaded = { status: "loading" } | { status: "error"; offline: boolean } | { status: "ready"; items: ProjectListItem[] };

function clock(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

async function fetchProjects(): Promise<Loaded> {
  try {
    const items = await projectsApi.list();
    reportServerOnline();
    return { status: "ready", items };
  } catch (error) {
    const offline = error instanceof ApiFailure && error.offline;
    if (offline) reportServerOffline();
    return { status: "error", offline };
  }
}

export function ProjectsPage() {
  const { t, language } = useI18n();
  const toast = useToast();
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [filter, setFilter] = useState<Filter>("all");
  const [renaming, setRenaming] = useState<ProjectListItem | null>(null);
  const [newName, setNewName] = useState("");
  const [deleting, setDeleting] = useState<ProjectListItem | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => setLoaded(await fetchProjects()), []);

  useEffect(() => {
    let cancelled = false;
    void fetchProjects().then((result) => {
      if (!cancelled) setLoaded(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // O'zbek sanasi brauzerda g'alati chiqadi ("2026 M12 18"), shuning uchun kun.oy.yil ko'rinishi (en-GB) ishlatiladi
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(DATE_LOCALES[language], { day: "2-digit", month: language === "en" ? "short" : "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: language === "en" }),
    [language],
  );

  async function confirmRename() {
    if (!renaming || busy) return;
    setBusy(true);
    try {
      await projectsApi.rename(renaming.id, newName);
      setRenaming(null);
      await load();
    } catch (error) {
      toast.show({ title: t("projects.error.rename"), description: error instanceof ApiFailure && error.offline ? t("save.error.offline") : undefined, tone: "danger", duration: 7000 });
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      await projectsApi.remove(deleting.id);
      setDeleting(null);
      toast.show({ title: t("projects.deleted"), tone: "success", duration: 3000 });
      await load();
    } catch (error) {
      toast.show({ title: t("projects.error.delete"), description: error instanceof ApiFailure && error.offline ? t("save.error.offline") : undefined, tone: "danger", duration: 7000 });
    } finally {
      setBusy(false);
    }
  }

  const actions = (
    <>
      <a className="ds-btn ds-btn--secondary ds-btn--md" href={hrefFor("editor")}>
        <Icon name="film" size={18} />
        <span className="ds-btn__label">{t("projects.newVideo")}</span>
      </a>
      <a className="ds-btn ds-btn--secondary ds-btn--md" href={hrefFor("motion")}>
        <Icon name="cube" size={18} />
        <span className="ds-btn__label">{t("projects.newMotion")}</span>
      </a>
    </>
  );

  let body;
  if (loaded.status === "loading") {
    body = <LoadingState title={t("projects.loading")} />;
  } else if (loaded.status === "error") {
    body = (
      <Card padding="none">
        <ErrorState
          title={loaded.offline ? t("projects.offline.title") : t("projects.error.title")}
          description={loaded.offline ? t("projects.offline.text") : t("projects.error.text")}
          action={
            <Button
              variant="primary"
              onClick={() => {
                setLoaded({ status: "loading" });
                void load();
              }}
            >
              {t("project.retry")}
            </Button>
          }
        />
      </Card>
    );
  } else {
    const items = loaded.items.filter((item) => filter === "all" || item.type === filter);
    body =
      loaded.items.length === 0 ? (
        <Card padding="none">
          <EmptyState icon="folder" title={t("projects.empty.title")} description={t("projects.empty.text")} action={actions} />
        </Card>
      ) : (
        <>
          <div className="projects-toolbar">
            <div className="segmented" role="group" aria-label={t("projects.filter")}>
              {(["all", "video", "motion"] as const).map((value) => (
                <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
                  {t(`projects.filter.${value}`)}
                </button>
              ))}
            </div>
            <span className="projects-toolbar__count">{t("projects.count", { n: loaded.items.length })}</span>
          </div>
          {items.length === 0 ? (
            <Card padding="none">
              <EmptyState compact icon="folder" title={t("projects.emptyFilter")} />
            </Card>
          ) : (
            <ul className="projects-grid">
              {items.map((item) => (
                <li key={item.id}>
                  <ProjectCard
                    item={item}
                    date={dateFormat.format(new Date(item.updatedAt))}
                    onRename={() => {
                      setRenaming(item);
                      setNewName(item.name);
                    }}
                    onDelete={() => setDeleting(item)}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      );
  }

  return (
    <Page title={t("nav.projects")} subtitle={t("projects.subtitle")} actions={actions} width="lg">
      <Notice tone="info">{t("projects.storageNote")}</Notice>
      <div className="projects-body">{body}</div>

      <Modal
        open={renaming !== null}
        onClose={() => setRenaming(null)}
        title={t("projects.renameTitle")}
        closeLabel={t("common.close")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenaming(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" loading={busy} onClick={() => void confirmRename()}>
              {t("projects.rename")}
            </Button>
          </>
        }
      >
        <Input
          label={t("editor.projectName")}
          value={newName}
          maxLength={80}
          autoFocus
          onChange={(event) => setNewName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void confirmRename();
          }}
        />
      </Modal>

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t("projects.deleteTitle")}
        description={deleting ? t("projects.deleteText", { name: deleting.name || t("editor.untitled") }) : undefined}
        closeLabel={t("common.close")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" icon="trash" loading={busy} onClick={() => void confirmDelete()}>
              {t("common.delete")}
            </Button>
          </>
        }
      />
    </Page>
  );
}

type CardProps = { item: ProjectListItem; date: string; onRename: () => void; onDelete: () => void };

function ProjectCard({ item, date, onRename, onDelete }: CardProps) {
  const { t } = useI18n();
  const href = hrefFor(item.type === "video" ? "editor" : "motion", { project: item.id });
  const name = item.name || (item.type === "video" ? t("editor.untitled") : t("motion.untitled"));

  const facts: string[] = [];
  if (item.type === "video" && item.clips !== undefined) facts.push(t("projects.clips", { n: item.clips }));
  if (item.duration) facts.push(clock(item.duration));
  if (item.bytes > 0) facts.push(formatBytes(item.bytes));

  return (
    <Card padding="none" interactive className="project-card">
      <a className="project-card__cover" href={href} aria-label={`${t("common.open")}: ${name}`} tabIndex={-1}>
        {item.thumbnail ? <img src={item.thumbnail} alt="" loading="lazy" /> : <Icon name={item.type === "video" ? "film" : "cube"} size={36} />}
      </a>
      <div className="project-card__body">
        <div className="project-card__head">
          <a className="project-card__name" href={href} title={name}>
            {name}
          </a>
          <Menu
            align="end"
            triggerLabel={`${t("projects.actions")}: ${name}`}
            trigger={<Icon name="more" size={20} strokeWidth={3} />}
            items={[
              { id: "open", label: t("common.open"), icon: "chevronRight", onSelect: () => (window.location.hash = href) },
              { id: "rename", label: t("projects.rename"), icon: "copy", onSelect: onRename },
              { id: "delete", label: t("common.delete"), icon: "trash", danger: true, onSelect: onDelete },
            ]}
          />
        </div>
        <div className="project-card__meta">
          <Badge tone={item.type === "video" ? "neutral" : "accent"}>{item.type === "video" ? t("nav.editor") : t("nav.motion")}</Badge>
          <span>{date}</span>
        </div>
        {facts.length > 0 && <p className="project-card__facts">{facts.join(" · ")}</p>}
      </div>
    </Card>
  );
}
