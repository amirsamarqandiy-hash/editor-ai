import { useEffect, useRef } from "react";
import { Icon, cx } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { canvasSize, drawFrame } from "../preview/drawFrame";
import { TEMPLATES, getTemplate } from "../templates";
import type { MotionColors, MotionSettings, TemplateId } from "../types";

type Props = {
  value: TemplateId;
  colors: MotionColors;
  onChange: (id: TemplateId) => void;
};

/** Shablonning kichik rasmi — shu brauzerda haqiqiy chizma bilan (oldindan tayyorlangan rasm emas). */
function TemplateThumb({ id, colors }: { id: TemplateId; colors: MotionColors }) {
  const { t } = useI18n();
  const ref = useRef<HTMLCanvasElement>(null);
  const template = getTemplate(id);
  const headline = t(template.headlineKey);
  const subtitle = t(template.subtitleKey);

  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const settings: MotionSettings = { template: id, headline, subtitle, colors, ...template.defaults, ratio: "16:9" };
    const { width, height } = canvasSize("16:9", 240);
    drawFrame(ctx, settings, {}, width, height, settings.duration * 0.85);
  }, [id, colors, headline, subtitle, template.defaults]);

  const { width, height } = canvasSize("16:9", 240);
  return <canvas ref={ref} width={width} height={height} className="ms-template__thumb" aria-hidden="true" />;
}

export function TemplatePicker({ value, colors, onChange }: Props) {
  const { t } = useI18n();
  return (
    <section className="ms-panel" aria-labelledby="ms-templates-title">
      <h2 className="ms-panel__title" id="ms-templates-title">
        <Icon name="template" size={18} />
        {t("motion.templates")}
      </h2>
      <p className="ms-panel__sub">{t("motion.templatesHint")}</p>
      <div className="ms-templates" role="radiogroup" aria-labelledby="ms-templates-title">
        {TEMPLATES.map((template) => {
          const selected = template.id === value;
          return (
            <button
              key={template.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={cx("ms-template", selected && "is-selected")}
              onClick={() => onChange(template.id)}
            >
              <TemplateThumb id={template.id} colors={colors} />
              <span className="ms-template__text">
                <span className="ms-template__name">
                  {t(template.nameKey)}
                  {selected && <Icon name="check" size={16} />}
                </span>
                <span className="ms-template__desc">{t(template.descKey)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
