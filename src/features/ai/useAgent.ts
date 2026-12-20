import { useCallback, useEffect, useState } from "react";
import type { TranslationKey } from "../../i18n/uz";
import { aiApi, AiError, refreshAiStatus, useAiStatus, type AgentAction, type AgentId, type Fact } from "../../services/aiApi";

/*
 * Bo'lim agenti: o'z vazifasi (serverda) va doimiy xotirasi bor.
 * Xotira shu kompyuterda saqlanadi; foydalanuvchi uni ko'rishi va o'chirishi mumkin.
 */

const ERRORS: Record<string, TranslationKey> = {
  "no-key": "ai.err.noKey",
  "bad-key": "ai.err.badKey",
  quota: "ai.err.quota",
  "daily-limit": "ai.err.dailyLimit",
  "ai-unreachable": "ai.err.unreachable",
  "ai-failed": "ai.err.openai",
  "ai-empty": "ai.err.empty",
  offline: "ai.err.serverOff",
};

export function errorKeyOf(error: unknown): TranslationKey {
  return error instanceof AiError ? (ERRORS[error.message] ?? "ai.err.openai") : "ai.err.openai";
}

export type AgentReply = { reply: string; actions: AgentAction[] };

export function useAgent(agent: AgentId) {
  const status = useAiStatus();
  const [facts, setFacts] = useState<Fact[]>([]);

  // Xotirani yuklash (kalit bor bo'lsagina)
  const configured = status?.configured === true;
  useEffect(() => {
    if (!configured) return;
    let alive = true;
    aiApi
      .memory(agent)
      .then((data) => alive && setFacts(data.facts))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [agent, configured]);

  const send = useCallback(
    async (message: string, context: string): Promise<AgentReply> => {
      const result = await aiApi.chat(agent, message, context);
      setFacts(result.facts);
      void refreshAiStatus();
      return { reply: result.reply, actions: result.actions };
    },
    [agent],
  );

  const forget = useCallback(
    async (id: string) => {
      setFacts((await aiApi.forget(agent, id)).facts);
    },
    [agent],
  );

  const clear = useCallback(async () => {
    setFacts((await aiApi.clearMemory(agent)).facts);
  }, [agent]);

  return { configured, status, facts, send, forget, clear };
}
