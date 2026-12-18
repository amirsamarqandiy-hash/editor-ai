import { Button, Icon } from "../../design-system";
import { useI18n } from "../../i18n/i18n-context";
import type { Fact } from "../../services/aiApi";

type Props = {
  facts: Fact[];
  onForget: (id: string) => void;
  onClear: () => void;
};

/** Agent nimani eslab qolgani: foydalanuvchi ko'ra oladi va istalganini o'chira oladi. */
export function AgentMemory({ facts, onForget, onClear }: Props) {
  const { t } = useI18n();
  return (
    <details className="ai-memory">
      <summary>
        <Icon name="sparkles" size={14} /> {t("ai.memory.title", { n: facts.length })}
      </summary>
      {facts.length === 0 ? (
        <p className="ai-memory__empty">{t("ai.memory.empty")}</p>
      ) : (
        <>
          <ul>
            {facts.map((fact) => (
              <li key={fact.id}>
                <span>{fact.text}</span>
                <button type="button" aria-label={t("ai.memory.forget")} title={t("ai.memory.forget")} onClick={() => onForget(fact.id)}>
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="ghost" onClick={onClear}>
            {t("ai.memory.clear")}
          </Button>
        </>
      )}
      <p className="ai-memory__hint">{t("ai.memory.hint")}</p>
    </details>
  );
}
