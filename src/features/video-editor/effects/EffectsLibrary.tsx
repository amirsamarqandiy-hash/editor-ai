import { useMemo, useState } from "react";
import { Badge, Button, Input, Modal, cx } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { CATEGORIES, EFFECTS, defaultParams, showcaseParams, formatEffectId, getEffect, localize, type ChainItem, type EffectCategory, type EffectDef } from "./catalog";
import { EffectPreview } from "./preview/EffectPreview";
import { SpeedCurve } from "./velocity/SpeedCurve";
import { TextEffectPreview } from "./text/TextOverlay";
import { isTextAnimation } from "./text/textTrack.ts";
import { KaraokePreview } from "../subtitles/KaraokeLine";
import { KARAOKE_EFFECT } from "../subtitles/karaoke.ts";
import { buildSpeed } from "./velocity/speedMath.ts";
import type { EffectScope } from "./types";

type Props = {
  /** Tanlangan klip (bor bo'lsa, effektni faqat shu klipga qo'llash mumkin). */
  selectedClipId: string | null;
  selectedClipLabel?: string;
  /** Tanlangan klip oxirgisi bo'lsa, undan keyin o'tish qo'yib bo'lmaydi. */
  selectedClipIsLast?: boolean;
  hasTimeline: boolean;
  trial: ChainItem | null;
  onTrial: (item: ChainItem | null) => void;
  onApply: (effectId: number, params: Record<string, number>, scope: EffectScope) => void;
};

/** Kartochka namunasi kvadrat (CapCut uslubida mayda plitka); ekranda ~76 px, aniq ko'rinishi uchun 2x chiziladi. */
const NO_CHAIN: readonly ChainItem[] = [];
const CARD = { width: 152, height: 152 };
const BIG = { width: 480, height: 270 };

/** Effektlar kutubxonasi: kategoriyalar, qidiruv (nom yoki ID bo'yicha), animatsion kartochkalar. */
export function EffectsLibrary({ selectedClipId, selectedClipLabel, selectedClipIsLast = false, hasTimeline, trial, onTrial, onApply }: Props) {
  const { t, language } = useI18n();
  const [category, setCategory] = useState<EffectCategory | "all">("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EFFECTS.filter((effect) => (category === "all" || effect.category === category) && (!q || effect.name.toLowerCase().includes(q) || formatEffectId(effect.id).includes(q) || String(effect.id) === q));
  }, [category, query]);

  const open = openId !== null ? getEffect(openId) : undefined;

  return (
    <section className="ve-panel ve-fx" aria-label={t("fx.title")}>
      <div className="ve-panel__head">
        <h2 className="ve-panel__title">{t("fx.title")}</h2>
        <span className="ve-panel__sub">{t("fx.count", { ready: EFFECTS.filter((effect) => effect.status === "ready").length, total: EFFECTS.length })}</span>
      </div>
      <Input aria-label={t("fx.search")} placeholder={t("fx.search")} value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="ve-fx__cats" role="group" aria-label={t("fx.categories")}>
        <button type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>
          {t("fx.all")}
        </button>
        {CATEGORIES.map((item) => (
          <button key={item.id} type="button" aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>
            {item.code} {localize(item.name, language)}
          </button>
        ))}
      </div>

      {CATEGORIES.filter((item) => list.some((effect) => effect.category === item.id)).map((item) => (
        <div key={item.id} className="ve-fx__group">
          <h3 className="ve-fx__group-title">
            {item.code} — {localize(item.name, language)}
          </h3>
          <div className="ve-fx__grid">
            {list
              .filter((effect) => effect.category === item.id)
              .map((effect) => (
                <button
                  key={effect.id}
                  type="button"
                  className={cx("ve-fx__card", effect.status !== "ready" && "is-planned", trial?.id === effect.id && "is-trial")}
                  title={`${formatEffectId(effect.id)} · ${effect.name}${effect.status !== "ready" ? ` — ${t("fx.soon")}` : ""}`}
                  onClick={() => setOpenId(effect.id)}
                >
                  <span className="ve-fx__tile">
                    {effect.category === "velocity" ? (
                      <SpeedCurve effectId={effect.id} className="ve-fx__thumb" />
                    ) : effect.id === KARAOKE_EFFECT ? (
                      <KaraokePreview size={0.13} className="ve-fx__thumb" />
                    ) : isTextAnimation(effect.id) ? (
                      <TextEffectPreview animation={effect.id} text="Aa Bb" size={0.2} className="ve-fx__thumb" />
                    ) : (
                      <EffectPreview
                        chain={effect.category === "transition" ? NO_CHAIN : [{ id: effect.id, params: showcaseParams(effect) }]}
                        transition={effect.category === "transition" ? { id: effect.id, duration: 0.8 } : undefined}
                        width={CARD.width} height={CARD.height} animate={effect.status === "ready"} className="ve-fx__thumb" />
                    )}
                    <span className="ve-fx__id">{formatEffectId(effect.id)}</span>
                    {effect.status !== "ready" && <span className="ve-fx__soon">{t("fx.soonShort")}</span>}
                  </span>
                  <span className="ve-fx__name">{effect.name}</span>
                </button>
              ))}
          </div>
        </div>
      ))}
      {list.length === 0 && <p className="ve-fx__empty">{t("fx.notFound")}</p>}

      {open && (
        <EffectDetail
          key={open.id}
          effect={open}
          onClose={() => setOpenId(null)}
          trialActive={trial?.id === open.id}
          hasTimeline={hasTimeline}
          selectedClipId={selectedClipId}
          selectedClipLabel={selectedClipLabel}
          selectedClipIsLast={selectedClipIsLast}
          onTrial={onTrial}
          onApply={(params, scope) => {
            onApply(open.id, params, scope);
            onTrial(null);
            setOpenId(null);
          }}
        />
      )}
    </section>
  );
}

type DetailProps = {
  effect: EffectDef;
  onClose: () => void;
  trialActive: boolean;
  hasTimeline: boolean;
  selectedClipId: string | null;
  selectedClipLabel?: string;
  selectedClipIsLast: boolean;
  onTrial: (item: ChainItem | null) => void;
  onApply: (params: Record<string, number>, scope: EffectScope) => void;
};

/** Katta namuna: parametrlarni o'zgartirib ko'rish, o'z videosida sinash va qo'llash. */
function EffectDetail({ effect, onClose, trialActive, hasTimeline, selectedClipId, selectedClipLabel, selectedClipIsLast, onTrial, onApply }: DetailProps) {
  const { t, language } = useI18n();
  const [params, setParams] = useState(() => defaultParams(effect));
  const ready = effect.status === "ready";
  const velocity = effect.category === "velocity";
  const transition = effect.category === "transition";
  const textAnimation = isTextAnimation(effect.id) ? effect.id : null;
  const karaoke = effect.id === KARAOKE_EFFECT;
  const chain = useMemo(() => [{ id: effect.id, params }], [effect.id, params]);

  function change(key: string, value: number) {
    const next = { ...params, [key]: value };
    setParams(next);
    if (trialActive) onTrial({ id: effect.id, params: next });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${formatEffectId(effect.id)} · ${effect.name}`}
      description={localize(effect.description, language)}
      closeLabel={t("common.close")}
      size="lg"
      footer={
        ready && karaoke ? (
          <Button variant="primary" icon="check" onClick={() => onApply(params, { kind: "all" })}>
            {t("fx.karaokeApply")}
          </Button>
        ) : ready && textAnimation !== null ? (
          <Button variant="primary" icon="plus" onClick={() => onApply(params, { kind: "all" })}>
            {t("text.addHere")}
          </Button>
        ) : ready ? (
          <>
            {!velocity && !transition && (
              <Button variant={trialActive ? "secondary" : "ghost"} icon="play" disabled={!hasTimeline} onClick={() => onTrial(trialActive ? null : { id: effect.id, params })}>
                {trialActive ? t("fx.trialStop") : t("fx.trial")}
              </Button>
            )}
            <Button variant="secondary" disabled={!selectedClipId || (transition && selectedClipIsLast)} onClick={() => selectedClipId && onApply(params, { kind: "clip", clipId: selectedClipId })}>
              {transition ? t("fx.applyAfterClip") : t("fx.applyClip")}
            </Button>
            <Button variant="primary" icon="check" disabled={!hasTimeline} onClick={() => onApply(params, { kind: "all" })}>
              {velocity ? t("fx.applyAllClips") : transition ? t("fx.applyAllCuts") : t("fx.applyAll")}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>{t("common.close")}</Button>
        )
      }
    >
      <div className="ve-fx__detail">
        {velocity ? (
          <SpeedCurve effectId={effect.id} points={buildSpeed(effect.id, params)?.points} detailed className="ve-fx__big" />
        ) : karaoke ? (
          <KaraokePreview size={0.09} className="ve-fx__big" />
        ) : textAnimation !== null ? (
          <TextEffectPreview animation={textAnimation} text="EDITOR AI" size={0.16} className="ve-fx__big" />
        ) : (
          <EffectPreview
            chain={transition ? NO_CHAIN : chain}
            transition={transition ? { id: effect.id, duration: params.duration ?? 0.6 } : undefined}
            width={BIG.width}
            height={BIG.height}
            animate={ready}
            className="ve-fx__big"
          />
        )}
        <div className="ve-fx__facts">
          <Badge tone={ready ? "success" : "neutral"}>{ready ? t("fx.ready") : t("fx.soon")}</Badge>
          <span>{t("fx.engine")}: {effect.engine}</span>
        </div>
        {ready &&
          effect.params.map((param) => (
            <label key={param.key} className="ve-fx__param">
              <span>
                {localize(param.label, language)} <strong>{params[param.key]}</strong>
              </span>
              <input type="range" min={param.min} max={param.max} step={param.step} value={params[param.key]} onChange={(event) => change(param.key, Number(event.target.value))} />
            </label>
          ))}
        {textAnimation !== null && <p className="ve-fx__hint">{t("text.hint")}</p>}
        {karaoke && <p className="ve-fx__hint">{t("fx.karaokeHint")}</p>}
        {ready && textAnimation === null && !karaoke && !hasTimeline && <p className="ve-fx__hint">{t("fx.needTimeline")}</p>}
        {ready && textAnimation === null && !karaoke && hasTimeline && <p className="ve-fx__hint">{selectedClipId ? t("fx.clipHint", { name: selectedClipLabel ?? "" }) : t("fx.selectClipHint")}</p>}
        {velocity && <p className="ve-fx__hint">{t("fx.speedHint")}</p>}
        {transition && <p className="ve-fx__hint">{t("fx.transitionHint")}</p>}
      </div>
    </Modal>
  );
}
