import { useState } from "react";
import { Badge, Button, Card, CardHeader, Input, Notice, useToast } from "../design-system";
import { useI18n } from "../i18n/i18n-context";
import { aiApi, AiError, refreshAiStatus, useAiStatus } from "../services/aiApi";

const KEYS_URL = "https://platform.openai.com/api-keys";
const BILLING_URL = "https://platform.openai.com/settings/organization/billing/overview";

/**
 * OpenAI ulash. Kalitni foydalanuvchi o'zi kiritadi; u serverga yuboriladi va brauzerda saqlanmaydi.
 * To'lov OpenAI saytida foydalanuvchi tomonidan qilinadi: ilova karta ma'lumotini so'ramaydi.
 */
export function AiSettings() {
  const { t } = useI18n();
  const toast = useToast();
  const status = useAiStatus();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveKey() {
    setBusy(true);
    setError(null);
    try {
      await aiApi.saveConfig({ apiKey: key.trim() });
      setKey("");
      await refreshAiStatus();
      toast.show({ title: t("settings.ai.saved"), tone: "success" });
    } catch (failure) {
      setError(failure instanceof AiError && failure.message === "bad-key-format" ? t("settings.ai.badFormat") : t("ai.err.serverOff"));
    } finally {
      setBusy(false);
    }
  }

  async function removeKey() {
    setBusy(true);
    try {
      await aiApi.removeKey();
      await refreshAiStatus();
      toast.show({ title: t("settings.ai.removed"), tone: "info" });
    } catch {
      setError(t("ai.err.serverOff"));
    } finally {
      setBusy(false);
    }
  }

  async function saveNumber(patch: { model?: string; dailyLimit?: number }) {
    try {
      await aiApi.saveConfig(patch);
      await refreshAiStatus();
    } catch {
      setError(t("settings.ai.serverOff"));
    }
  }

  return (
    <Card>
      <CardHeader
        title={t("settings.ai.title")}
        description={t("settings.ai.desc")}
        actions={<Badge tone={status?.configured ? "success" : "neutral"}>{status?.configured ? t("settings.ai.on") : t("settings.ai.off")}</Badge>}
      />
      {status === null && <Notice tone="warning">{t("settings.ai.serverOff")}</Notice>}
      <div className="ai-settings">
        <Input
          label={t("settings.ai.key")}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder={status?.configured ? "••••••••••••" : "sk-..."}
          hint={t("settings.ai.keyHint")}
          error={error ?? undefined}
        />
        <div className="ai-settings__row">
          <Button variant="primary" onClick={() => void saveKey()} disabled={busy || key.trim().length < 20 || status === null}>
            {t("settings.ai.save")}
          </Button>
          {status?.configured && (
            <Button variant="ghost" onClick={() => void removeKey()} disabled={busy}>
              {t("settings.ai.remove")}
            </Button>
          )}
        </div>
        {status && (
          <>
            <div className="ai-settings__grid">
              <Input key={status.model} label={t("settings.ai.model")} defaultValue={status.model} onBlur={(event) => event.target.value !== status.model && void saveNumber({ model: event.target.value.trim() })} />
              <Input
                key={status.dailyLimit}
                label={t("settings.ai.limit")}
                type="number"
                min={1}
                max={5000}
                defaultValue={status.dailyLimit}
                onBlur={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isInteger(value) && value >= 1 && value <= 5000 && value !== status.dailyLimit) void saveNumber({ dailyLimit: value });
                }}
              />
            </div>
            <p className="ai-settings__usage">{t("settings.ai.usage", { requests: status.usage.requests, limit: status.dailyLimit, tokens: status.usage.tokens })}</p>
          </>
        )}
        <p className="ai-settings__links">
          <a href={KEYS_URL} target="_blank" rel="noreferrer noopener">
            {t("settings.ai.keys")}
          </a>
          <a href={BILLING_URL} target="_blank" rel="noreferrer noopener">
            {t("settings.ai.billing")}
          </a>
        </p>
      </div>
    </Card>
  );
}
