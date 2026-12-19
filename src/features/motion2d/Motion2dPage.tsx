import { Player } from "@remotion/player";
import { useMemo, useState } from "react";
import { Page } from "../../app/Page";
import { Button, Card, Input, Notice, Select, Textarea, cx } from "../../design-system";
import { useI18n } from "../../i18n/i18n-context";
import type { TranslationKey } from "../../i18n/uz";
import { formatBytes } from "../video-editor/media/validateFile";
import { Editora2D } from "./scene/Editora2D";
import { DURATION, FPS, MAX_ITEMS, RATIOS_2D, SIZES, TEMPLATES_2D, type Motion2dProps, type Ratio2d, type Template2d } from "./scene/types";
import { useMotion2dRender, type Quality2d } from "./useMotion2dRender";
import "./motion2d.css";

/*
 * 2D Motion Studio (11-bosqich): Remotion asosidagi animatsiya shablonlari.
 * Ko'rinish brauzerda jonli ijro etiladi (render kutilmaydi); "MP4 yaratish" lokal serverda haqiqiy video chiqaradi.
 */

const COLOR_PRESETS: Array<Pick<Motion2dProps, "accent" | "background" | "text">> = [
  { accent: "#c8102e", background: "#0b0b0f", text: "#ffffff" },
  { accent: "#ffb703", background: "#101828", text: "#ffffff" },
  { accent: "#22d3ee", background: "#0a0f1f", text: "#e6f6ff" },
  { accent: "#a855f7", background: "#120b1f", text: "#ffffff" },
  { accent: "#111111", background: "#f5f1e8", text: "#111111" },
];

const PHASE_KEYS: Record<string, TranslationKey> = {
  browser: "m2d.phase.browser",
  bundling: "m2d.phase.bundling",
  rendering: "m2d.phase.rendering",
  sound: "m2d.phase.sound",
};

function defaults(template: Template2d, t: (key: TranslationKey) => string): Pick<Motion2dProps, "title" | "subtitle" | "items"> {
  if (template === "list") return { title: t("m2d.demo.listTitle"), subtitle: "", items: t("m2d.demo.listItems").split("|") };
  if (template === "stats") return { title: t("m2d.demo.statsTitle"), subtitle: "", items: t("m2d.demo.statsItems").split("|") };
  return { title: t("m2d.demo.kineticTitle"), subtitle: t("m2d.demo.kineticSub"), items: [] };
}

export function Motion2dPage() {
  const { t } = useI18n();
  const [props, setProps] = useState<Motion2dProps>(() => ({ template: "kinetic", ratio: "9:16", ...defaults("kinetic", t), ...COLOR_PRESETS[0] }));
  const [itemsText, setItemsText] = useState("");
  const [quality, setQuality] = useState<Quality2d>("720p");
  const render = useMotion2dRender();
  const size = SIZES[props.ratio];
  const running = render.state.status === "running";
  const update = (patch: Partial<Motion2dProps>) => setProps((current) => ({ ...current, ...patch }));

  const pickTemplate = (template: Template2d) => {
    const next = defaults(template, t);
    setProps((current) => ({ ...current, template, ...next }));
    setItemsText(next.items.join("\n"));
  };
  const inputProps = useMemo(() => props, [props]);
  const canRender = props.title.trim().length > 0 && (props.template === "kinetic" || props.items.some((item) => item.trim()));

  return (
    <Page title={t("m2d.title")} subtitle={t("m2d.subtitle")} width="full">
      <div className="m2d">
        <section className="m2d__stage" aria-label={t("m2d.preview")}>
          <div className="m2d__player" style={{ aspectRatio: `${size.width} / ${size.height}` }}>
            <Player
              component={Editora2D}
              inputProps={inputProps}
              durationInFrames={DURATION}
              fps={FPS}
              compositionWidth={size.width}
              compositionHeight={size.height}
              style={{ width: "100%", height: "100%" }}
              controls
              loop
              autoPlay
              clickToPlay
            />
          </div>
          <p className="m2d__note">{t("m2d.previewNote")}</p>
        </section>

        <aside className="m2d__panel">
          <Card>
            <div className="m2d__group">
              <span className="m2d__label">{t("m2d.template")}</span>
              <div className="m2d__templates">
                {TEMPLATES_2D.map((template) => (
                  <button key={template} type="button" className={cx("m2d__template", props.template === template && "is-active")} aria-pressed={props.template === template} onClick={() => pickTemplate(template)} disabled={running}>
                    <strong>{t(`m2d.tpl.${template}`)}</strong>
                    <span>{t(`m2d.tpl.${template}.desc`)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="m2d__group">
              <span className="m2d__label">{t("m2d.ratio")}</span>
              <div className="segmented" role="group" aria-label={t("m2d.ratio")}>
                {RATIOS_2D.map((ratio: Ratio2d) => (
                  <button key={ratio} type="button" aria-pressed={props.ratio === ratio} onClick={() => update({ ratio })} disabled={running}>
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            <Input label={t("m2d.field.title")} value={props.title} maxLength={80} onChange={(event) => update({ title: event.target.value })} disabled={running} />
            {props.template === "kinetic" ? (
              <Input label={t("m2d.field.subtitle")} value={props.subtitle} maxLength={80} onChange={(event) => update({ subtitle: event.target.value })} disabled={running} />
            ) : (
              <Textarea
                label={t(props.template === "list" ? "m2d.field.items" : "m2d.field.stats")}
                hint={t(props.template === "list" ? "m2d.field.itemsHint" : "m2d.field.statsHint")}
                value={itemsText || props.items.join("\n")}
                rows={5}
                onChange={(event) => {
                  setItemsText(event.target.value);
                  update({ items: event.target.value.split("\n").map((line) => line.slice(0, 60)).slice(0, MAX_ITEMS[props.template]) });
                }}
                disabled={running}
              />
            )}

            <div className="m2d__group">
              <span className="m2d__label">{t("m2d.colors")}</span>
              <div className="m2d__presets">
                {COLOR_PRESETS.map((preset, index) => (
                  <button
                    key={index}
                    type="button"
                    className={cx("m2d__preset", preset.accent === props.accent && preset.background === props.background && "is-active")}
                    style={{ background: `linear-gradient(135deg, ${preset.background} 55%, ${preset.accent} 55%)` }}
                    aria-label={`${t("m2d.colors")} ${index + 1}`}
                    onClick={() => update(preset)}
                    disabled={running}
                  />
                ))}
              </div>
              <div className="m2d__colors">
                {(["accent", "background", "text"] as const).map((key) => (
                  <label key={key} className="m2d__color">
                    <input type="color" value={props[key]} onChange={(event) => update({ [key]: event.target.value })} disabled={running} />
                    <span>{t(`m2d.color.${key}`)}</span>
                  </label>
                ))}
              </div>
            </div>
          </Card>

          <Card>
            <Select
              label={t("m2d.quality")}
              value={quality}
              onChange={(event) => setQuality(event.target.value as Quality2d)}
              disabled={running}
              options={[
                { value: "720p", label: t("m2d.quality.720") },
                { value: "1080p", label: t("m2d.quality.1080") },
              ]}
            />
            {render.state.status === "running" ? (
              <div className="m2d__progress">
                <div className="m2d__bar">
                  <span style={{ width: `${Math.round(render.state.progress * 100)}%` }} />
                </div>
                <span>
                  {t(PHASE_KEYS[render.state.phase])} {Math.round(render.state.progress * 100)}%
                </span>
                <Button variant="secondary" onClick={render.cancel}>
                  {t("m2d.cancel")}
                </Button>
              </div>
            ) : (
              <Button icon="film" fullWidth onClick={() => void render.start(props, quality)} disabled={!canRender}>
                {t("m2d.render")}
              </Button>
            )}
            {render.state.status === "done" && (
              <Notice tone="success" title={t("m2d.done")}>
                <a className="m2d__download" href={render.state.url} download="editora-2d.mp4">
                  {t("m2d.download")} ({formatBytes(render.state.size)})
                </a>
              </Notice>
            )}
            {render.state.status === "error" && <Notice tone="danger">{t(render.state.errorKey)}</Notice>}
            <p className="m2d__note">{t("m2d.renderNote")}</p>
          </Card>
        </aside>
      </div>
    </Page>
  );
}
