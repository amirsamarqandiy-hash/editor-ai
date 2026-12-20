import type { Dispatch } from "react";
import { IconButton, cx } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { TimelineAction } from "../timeline/timelineReducer";
import type { Clip } from "../types";
import { formatEffectId, getEffect, localize } from "./catalog";
import type { EffectInstance } from "./types";

type Props = {
  effects: readonly EffectInstance[];
  videoClips: readonly Clip[];
  dispatch: Dispatch<TimelineAction>;
};

/**
 * Qo'llangan effektlar: yoqish/o'chirish, tartib (yuqoridagi birinchi qo'llanadi), parametrlarni qayta tahrirlash, o'chirish.
 * Har bir o'zgarish tahrirlash tarixiga yoziladi (Ctrl+Z bilan qaytariladi).
 */
export function AppliedEffects({ effects, videoClips, dispatch }: Props) {
  const { t, language } = useI18n();
  if (effects.length === 0) return null;
  const clipNumber = (clipId: string) => videoClips.findIndex((clip) => clip.id === clipId) + 1;

  return (
    <section className="ve-panel ve-fx-applied" aria-label={t("fx.applied")}>
      <div className="ve-panel__head">
        <h2 className="ve-panel__title">{t("fx.applied")}</h2>
        <span className="ve-panel__sub">{effects.length}</span>
      </div>
      <ol className="ve-fx-applied__list">
        {effects.map((item, index) => {
          const effect = getEffect(item.effectId);
          if (!effect) return null;
          const scope = item.scope.kind === "all" ? t("fx.scope.all") : t("fx.scope.clip", { n: clipNumber(item.scope.clipId) });
          return (
            <li key={item.id} className={cx("ve-fx-applied__item", !item.enabled && "is-off")}>
              <div className="ve-fx-applied__row">
                <label className="ve-fx-applied__toggle">
                  <input type="checkbox" checked={item.enabled} onChange={() => dispatch({ type: "effectToggle", id: item.id })} aria-label={t("fx.toggle", { name: effect.name })} />
                  <span>
                    <strong>{formatEffectId(effect.id)}</strong> {effect.name}
                  </span>
                </label>
                <span className="ve-fx-applied__scope">{scope}</span>
                <IconButton icon="chevronUp" label={t("fx.up")} size="sm" disabled={index === 0} onClick={() => dispatch({ type: "effectMove", id: item.id, direction: -1 })} />
                <IconButton icon="chevronDown" label={t("fx.down")} size="sm" disabled={index === effects.length - 1} onClick={() => dispatch({ type: "effectMove", id: item.id, direction: 1 })} />
                <IconButton icon="trash" label={t("fx.remove", { name: effect.name })} size="sm" onClick={() => dispatch({ type: "effectRemove", id: item.id })} />
              </div>
              {effect.params.map((param) => (
                <label key={param.key} className="ve-fx__param">
                  <span>
                    {localize(param.label, language)} <strong>{item.params[param.key]}</strong>
                  </span>
                  <input
                    type="range"
                    min={param.min}
                    max={param.max}
                    step={param.step}
                    value={item.params[param.key] ?? param.default}
                    disabled={!item.enabled}
                    onChange={(event) => dispatch({ type: "effectParams", id: item.id, params: { [param.key]: Number(event.target.value) } })}
                  />
                </label>
              ))}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
