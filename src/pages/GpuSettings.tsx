import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, CardHeader, Input, Notice, useToast } from "../design-system";
import { useI18n } from "../i18n/i18n-context";

const CONSOLE_URL = "https://www.runpod.io/console/user/settings";
const BILLING_URL = "https://www.runpod.io/console/user/billing";
const HEADERS = { "x-editora": "1", "content-type": "application/json" };

type GpuInfo = { configured: boolean; hasKey?: boolean; endpointId: string; timeoutMinutes: number };

async function load(): Promise<GpuInfo | null> {
  try {
    const response = await fetch("/api/render/gpu");
    return response.ok ? ((await response.json()) as GpuInfo) : null;
  } catch {
    return null;
  }
}

/**
 * GPU render (RunPod) sozlamalari. Kalitni foydalanuvchi o'zi kiritadi, u faqat serverda saqlanadi.
 * To'lov RunPod saytida foydalanuvchi tomonidan qilinadi: ilova karta ma'lumotini so'ramaydi.
 */
export function GpuSettings({ onSaved, bare = false }: { onSaved?: () => void; bare?: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const [info, setInfo] = useState<GpuInfo | null>(null);
  const [offline, setOffline] = useState(false);
  const [key, setKey] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [minutes, setMinutes] = useState("20");
  const [errors, setErrors] = useState<{ key?: string; endpoint?: string }>({});
  const [busy, setBusy] = useState(false);

  const apply = useCallback((data: GpuInfo | null) => {
    setOffline(data === null);
    setInfo(data);
    if (data) {
      setEndpoint(data.endpointId);
      setMinutes(String(data.timeoutMinutes));
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void load().then((data) => alive && apply(data));
    return () => {
      alive = false;
    };
  }, [apply]);

  async function save() {
    const next: { apiKey?: string; endpointId?: string; timeoutMinutes?: number } = {};
    const problems: { key?: string; endpoint?: string } = {};
    if (key.trim()) {
      if (/^[A-Za-z0-9_-]{16,200}$/.test(key.trim())) next.apiKey = key.trim();
      else problems.key = t("settings.gpu.badKey");
    }
    if (endpoint.trim() && endpoint.trim() !== info?.endpointId) {
      if (/^[a-z0-9]{8,40}$/.test(endpoint.trim())) next.endpointId = endpoint.trim();
      else problems.endpoint = t("settings.gpu.badEndpoint");
    }
    const value = Number(minutes);
    if (Number.isInteger(value) && value >= 5 && value <= 60 && value !== info?.timeoutMinutes) next.timeoutMinutes = value;
    setErrors(problems);
    if (problems.key || problems.endpoint || Object.keys(next).length === 0) return;
    setBusy(true);
    try {
      const response = await fetch("/api/render/gpu", { method: "PUT", headers: HEADERS, body: JSON.stringify(next) });
      if (!response.ok) throw new Error();
      apply((await response.json()) as GpuInfo);
      setKey("");
      toast.show({ title: t("settings.gpu.saved"), tone: "success" });
      onSaved?.();
    } catch {
      setOffline(true);
    } finally {
      setBusy(false);
    }
  }

  /** Faqat saqlangan kalitni o'chiradi: endpoint ID va vaqt chegarasi joyida qoladi. */
  async function clearKey() {
    setBusy(true);
    try {
      const response = await fetch("/api/render/gpu", { method: "PUT", headers: HEADERS, body: JSON.stringify({ apiKey: "" }) });
      if (!response.ok) throw new Error();
      apply((await response.json()) as GpuInfo);
      setKey("");
      toast.show({ title: t("settings.gpu.keyCleared"), tone: "info" });
      onSaved?.();
    } catch {
      setOffline(true);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await fetch("/api/render/gpu", { method: "DELETE", headers: HEADERS });
      setKey("");
      apply(await load());
      toast.show({ title: t("settings.gpu.removed"), tone: "info" });
      onSaved?.();
    } finally {
      setBusy(false);
    }
  }

  const body = (
    <>
      {!bare && <CardHeader
        title={t("settings.gpu.title")}
        description={t("settings.gpu.desc")}
        actions={<Badge tone={info?.configured ? "success" : "neutral"}>{info?.configured ? t("settings.ai.on") : t("settings.ai.off")}</Badge>}
      />}
      {offline && <Notice tone="warning">{t("settings.ai.serverOff")}</Notice>}
      <div className="ai-settings">
        <Input
          label={t("settings.gpu.key")}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder={info?.hasKey ? t("settings.gpu.keySavedPlaceholder") : ""}
          hint={info?.hasKey ? t("settings.gpu.keyReplaceHint") : t("settings.gpu.keyHint")}
          error={errors.key}
        />
        <div className="ai-settings__grid">
          <Input
            label={t("settings.gpu.endpoint")}
            value={endpoint}
            onChange={(event) => setEndpoint(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            hint={t("settings.gpu.endpointHint")}
            error={errors.endpoint}
          />
          <Input label={t("settings.gpu.timeout")} type="number" min={5} max={60} value={minutes} onChange={(event) => setMinutes(event.target.value)} />
        </div>
        <div className="ai-settings__row">
          <Button variant="primary" onClick={() => void save()} disabled={busy || offline}>
            {t("settings.gpu.save")}
          </Button>
          {info?.hasKey && (
            <Button variant="ghost" onClick={() => void clearKey()} disabled={busy}>
              {t("settings.gpu.clearKey")}
            </Button>
          )}
          {info?.configured && (
            <Button variant="ghost" onClick={() => void remove()} disabled={busy}>
              {t("settings.gpu.remove")}
            </Button>
          )}
        </div>
        <Notice>{t("settings.gpu.payNote")}</Notice>
        <p className="ai-settings__links">
          <a href={CONSOLE_URL} target="_blank" rel="noreferrer noopener">
            {t("settings.gpu.console")}
          </a>
          <a href={BILLING_URL} target="_blank" rel="noreferrer noopener">
            {t("settings.gpu.billing")}
          </a>
        </p>
      </div>
    </>
  );
  return bare ? body : <Card>{body}</Card>;
}
