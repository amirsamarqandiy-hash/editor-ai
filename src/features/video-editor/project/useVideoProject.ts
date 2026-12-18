import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getRouteParam, setRouteParam } from "../../../app/useRoute";
import { useToast } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { TranslationKey } from "../../../i18n/uz";
import { ApiFailure, isProjectId, projectsApi } from "../../../services/projectsApi";
import { reportServerOffline, reportServerOnline } from "../../../services/useServerStatus";
import type { SaveState } from "../../projects/SaveBar";
import type { MediaItem } from "../types";
import { buildProjectData, buildSummary, parseProjectData, withoutMedia, type VideoProjectState } from "./serialize";

/*
 * Video loyihasini serverga saqlash va qayta ochish.
 * Fayllar faqat bir marta yuboriladi; keyingi saqlashda faqat o'zgargan ma'lumot (JSON) yuboriladi.
 */

export type LoadedVideoProject = { name: string; state: VideoProjectState; media: MediaItem[] };

type Options = {
  name: string;
  state: VideoProjectState;
  media: MediaItem[];
  /** Saqlangan loyiha yuklanganda sahifa o'z holatini shu orqali to'ldiradi. */
  onLoaded: (project: LoadedVideoProject) => void;
};

const snapshotOf = (name: string, state: VideoProjectState, media: MediaItem[]) => JSON.stringify([name, buildProjectData(state, media)]);

function failureKey(error: unknown): TranslationKey {
  if (error instanceof ApiFailure) {
    if (error.offline) return "save.error.offline";
    if (error.status === 413) return "save.error.tooLarge";
    if (error.status === 409) return "save.error.limit";
  }
  return "save.error.generic";
}

export function useVideoProject({ name, state, media, onLoaded }: Options) {
  const { t } = useI18n();
  const toast = useToast();
  const [initialId] = useState(() => {
    const param = getRouteParam("project");
    return isProjectId(param) ? param : null;
  });
  const [projectId, setProjectId] = useState<string | null>(initialId);
  const [loading, setLoading] = useState(initialId !== null);
  const [loadError, setLoadError] = useState<TranslationKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const uploaded = useRef(new Set<string>());
  const savingRef = useRef(false);
  const onLoadedRef = useRef(onLoaded);
  useEffect(() => {
    onLoadedRef.current = onLoaded;
  }, [onLoaded]);

  // ---------- Ochish ----------
  useEffect(() => {
    if (!initialId) return;
    let cancelled = false;
    const urls: string[] = [];
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const full = await projectsApi.get(initialId);
        const parsed = full.type === "video" ? parseProjectData(full.data) : null;
        if (!parsed) throw new ApiFailure(422, "bad-data");

        const items: MediaItem[] = [];
        const missing = new Set<string>();
        for (const meta of parsed.media) {
          if (cancelled) return;
          if (!(meta.id in full.media)) {
            missing.add(meta.id);
            continue;
          }
          try {
            const blob = await projectsApi.downloadMedia(initialId, meta.id);
            const file = new File([blob], meta.name, { type: meta.mime || blob.type });
            const url = URL.createObjectURL(file);
            urls.push(url);
            items.push({ id: meta.id, name: meta.name, kind: meta.kind, file, url, size: file.size, status: "ready", duration: meta.duration, width: meta.width, height: meta.height, thumbnail: meta.thumbnail });
          } catch (error) {
            if (error instanceof ApiFailure && error.offline) throw error;
            missing.add(meta.id);
          }
        }
        if (cancelled) return;

        const { media: _savedMedia, ...rest } = parsed;
        void _savedMedia;
        const loadedState: VideoProjectState = { ...rest, tracks: withoutMedia(rest.tracks, missing) };
        uploaded.current = new Set(items.map((item) => item.id));
        setSavedSnapshot(missing.size > 0 ? null : snapshotOf(full.name, loadedState, items));
        urls.length = 0; // fayllar endi kutubxonaga tegishli
        onLoadedRef.current({ name: full.name, state: loadedState, media: items });
        reportServerOnline();
        if (missing.size > 0) toast.show({ title: t("project.missingMedia", { n: missing.size }), tone: "warning", duration: 9000 });
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiFailure && error.offline) reportServerOffline();
        setLoadError(error instanceof ApiFailure && error.status === 404 ? "project.error.notFound" : error instanceof ApiFailure && error.offline ? "save.error.offline" : "project.error.load");
      } finally {
        if (cancelled) urls.forEach((url) => URL.revokeObjectURL(url));
        else setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // `t` va `toast` har renderda o'zgarishi mumkin: yuklash faqat loyiha almashganda yoki qayta urinishda ishlaydi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialId, attempt]);

  // ---------- Holat ----------
  const snapshot = useMemo(() => snapshotOf(name, state, media), [name, state, media]);
  const dirty = savedSnapshot !== snapshot;
  const hasContent = media.length > 0 || name.trim() !== "" || state.cues.length > 0;
  const hasUnsavedWork = !loading && loadError === null && (saving || (projectId ? dirty : hasContent));
  const saveState: SaveState = saving ? "saving" : !projectId ? "new" : dirty ? "dirty" : "saved";

  // ---------- Saqlash ----------
  const save = useCallback(async () => {
    if (savingRef.current || loading) return;
    const ready = media.filter((item) => item.status === "ready");
    const data = buildProjectData(state, media);
    const payload = { name: name.trim(), data, summary: buildSummary(data), keepMedia: ready.map((item) => item.id) };
    const taken = snapshot;

    savingRef.current = true;
    setSaving(true);
    setProgress(0.02);
    try {
      let id = projectId;
      if (!id) {
        id = (await projectsApi.create("video", payload)).id;
        setProjectId(id);
        setRouteParam("project", id);
      }
      const toSend = ready.filter((item) => !uploaded.current.has(item.id));
      const totalBytes = toSend.reduce((sum, item) => sum + item.size, 0) || 1;
      let doneBytes = 0;
      for (const item of toSend) {
        await projectsApi.uploadMedia(id, item.id, item.file, (loaded) => setProgress(Math.min(0.95, (doneBytes + loaded) / totalBytes)));
        doneBytes += item.size;
        uploaded.current.add(item.id);
      }
      await projectsApi.update(id, payload);
      const keep = new Set(ready.map((item) => item.id));
      uploaded.current = new Set([...uploaded.current].filter((mediaId) => keep.has(mediaId)));
      setSavedSnapshot(taken);
      reportServerOnline();
      toast.show({ title: t("save.done"), tone: "success", duration: 3000 });
    } catch (error) {
      if (error instanceof ApiFailure && error.offline) reportServerOffline();
      if (error instanceof ApiFailure && error.status === 404) {
        // Loyiha serverdan o'chirilgan: keyingi saqlash uni qaytadan yaratadi
        setProjectId(null);
        setRouteParam("project", null);
        uploaded.current = new Set();
        setSavedSnapshot(null);
        toast.show({ title: t("save.error.gone"), tone: "warning", duration: 9000 });
      } else {
        toast.show({ title: t("save.error.title"), description: t(failureKey(error)), tone: "danger", duration: 9000 });
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [loading, media, name, projectId, snapshot, state, t, toast]);

  return { projectId, loading, loadError, retryLoad: () => setAttempt((n) => n + 1), saveState, progress, save, hasUnsavedWork };
}
