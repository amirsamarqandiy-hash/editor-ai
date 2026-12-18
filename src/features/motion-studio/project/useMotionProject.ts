import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getRouteParam, setRouteParam } from "../../../app/useRoute";
import { useToast } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { TranslationKey } from "../../../i18n/uz";
import { ApiFailure, isProjectId, projectsApi } from "../../../services/projectsApi";
import { reportServerOffline, reportServerOnline } from "../../../services/useServerStatus";
import type { SaveState } from "../../projects/SaveBar";
import type { AssetSlot, ImageAsset } from "../types";
import { ASSET_SLOTS, assetMeta, buildMotionData, parseMotionData, type MotionProjectData, type MotionProjectState } from "./serialize";

/*
 * 3D Motion loyihasini serverga saqlash va qayta ochish.
 * Logo va mahsulot rasmlari bir marta yuboriladi; rasm almashtirilsa, qayta yuboriladi.
 */

export type LoadedMotionProject = { name: string; state: MotionProjectState; files: Partial<Record<AssetSlot, File>> };

type Options = {
  name: string;
  state: MotionProjectState;
  assets: Partial<Record<AssetSlot, ImageAsset | undefined>>;
  /** Rasm hali o'qilayotgan bo'lsa, "o'zgargan" deb hisoblanmaydi. */
  assetsLoading: boolean;
  onLoaded: (project: LoadedMotionProject) => void;
};

const snapshotOf = (name: string, state: MotionProjectState, assets: MotionProjectData["assets"]) => JSON.stringify([name, state.settings, state.renderSettings, assets]);
const keyOf = (asset: { name: string; size: number }) => `${asset.name}:${asset.size}`;

function failureKey(error: unknown): TranslationKey {
  if (error instanceof ApiFailure) {
    if (error.offline) return "save.error.offline";
    if (error.status === 413) return "save.error.tooLarge";
    if (error.status === 409) return "save.error.limit";
  }
  return "save.error.generic";
}

export function useMotionProject({ name, state, assets, assetsLoading, onLoaded }: Options) {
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
  /** Serverda turgan rasmlar: slot → "nom:hajm". */
  const uploaded = useRef<Partial<Record<AssetSlot, string>>>({});
  const mimes = useRef<Partial<Record<AssetSlot, string>>>({});
  const savingRef = useRef(false);
  const onLoadedRef = useRef(onLoaded);
  useEffect(() => {
    onLoadedRef.current = onLoaded;
  }, [onLoaded]);

  const snapshot = useMemo(() => snapshotOf(name, state, assetMeta(assets, {})), [name, state, assets]);
  const [initialSnapshot] = useState(snapshot);

  // ---------- Ochish ----------
  useEffect(() => {
    if (!initialId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const full = await projectsApi.get(initialId);
        const parsed = full.type === "motion" ? parseMotionData(full.data) : null;
        if (!parsed) throw new ApiFailure(422, "bad-data");

        const files: Partial<Record<AssetSlot, File>> = {};
        const keys: Partial<Record<AssetSlot, string>> = {};
        const types: Partial<Record<AssetSlot, string>> = {};
        const baselineAssets: MotionProjectData["assets"] = {};
        let missing = 0;
        for (const slot of ASSET_SLOTS) {
          const meta = parsed.assets[slot];
          if (!meta) continue;
          if (cancelled) return;
          if (!(slot in full.media)) {
            missing += 1;
            continue;
          }
          try {
            const blob = await projectsApi.downloadMedia(initialId, slot);
            const file = new File([blob], meta.name, { type: meta.mime || blob.type });
            files[slot] = file;
            keys[slot] = keyOf(file);
            types[slot] = file.type;
            baselineAssets[slot] = { name: file.name, size: file.size, mime: "" };
          } catch (error) {
            if (error instanceof ApiFailure && error.offline) throw error;
            missing += 1;
          }
        }
        if (cancelled) return;

        uploaded.current = keys;
        mimes.current = types;
        const loadedState: MotionProjectState = { settings: parsed.settings, renderSettings: parsed.renderSettings };
        setSavedSnapshot(missing > 0 ? null : snapshotOf(full.name, loadedState, baselineAssets));
        onLoadedRef.current({ name: full.name, state: loadedState, files });
        reportServerOnline();
        if (missing > 0) toast.show({ title: t("project.missingImages", { n: missing }), tone: "warning", duration: 9000 });
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiFailure && error.offline) reportServerOffline();
        setLoadError(error instanceof ApiFailure && error.status === 404 ? "project.error.notFound" : error instanceof ApiFailure && error.offline ? "save.error.offline" : "project.error.load");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // `t` va `toast` har renderda o'zgarishi mumkin: yuklash faqat loyiha almashganda yoki qayta urinishda ishlaydi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialId, attempt]);

  // ---------- Holat ----------
  const dirty = !assetsLoading && savedSnapshot !== snapshot;
  const hasContent = snapshot !== initialSnapshot || name.trim() !== "";
  const hasUnsavedWork = !loading && loadError === null && (saving || (projectId ? dirty : hasContent));
  const saveState: SaveState = saving ? "saving" : !projectId ? "new" : dirty ? "dirty" : "saved";

  // ---------- Saqlash ----------
  const save = useCallback(async () => {
    if (savingRef.current || loading || assetsLoading) return;
    const taken = snapshot;
    savingRef.current = true;
    setSaving(true);
    setProgress(0.02);
    try {
      const slots = ASSET_SLOTS.filter((slot) => assets[slot]);
      // Yangi yoki almashtirilgan rasmlar (brauzer xotirasidagi havoladan o'qiladi)
      const blobs: Partial<Record<AssetSlot, Blob>> = {};
      for (const slot of slots) {
        const asset = assets[slot]!;
        if (uploaded.current[slot] === keyOf(asset)) continue;
        blobs[slot] = await (await fetch(asset.url)).blob();
        mimes.current[slot] = blobs[slot]!.type;
      }
      const data = buildMotionData(state, assetMeta(assets, mimes.current));
      const payload = { name: name.trim(), data, summary: { duration: state.settings.duration }, keepMedia: slots as string[] };

      let id = projectId;
      if (!id) {
        id = (await projectsApi.create("motion", payload)).id;
        setProjectId(id);
        setRouteParam("project", id);
      }
      const toSend = slots.filter((slot) => blobs[slot]);
      const totalBytes = toSend.reduce((sum, slot) => sum + blobs[slot]!.size, 0) || 1;
      let doneBytes = 0;
      for (const slot of toSend) {
        const blob = blobs[slot]!;
        await projectsApi.uploadMedia(id, slot, blob, (loaded) => setProgress(Math.min(0.95, (doneBytes + loaded) / totalBytes)));
        doneBytes += blob.size;
        uploaded.current[slot] = keyOf(assets[slot]!);
      }
      await projectsApi.update(id, payload);
      for (const slot of ASSET_SLOTS) if (!assets[slot]) delete uploaded.current[slot];
      setSavedSnapshot(taken);
      reportServerOnline();
      toast.show({ title: t("save.done"), tone: "success", duration: 3000 });
    } catch (error) {
      if (error instanceof ApiFailure && error.offline) reportServerOffline();
      if (error instanceof ApiFailure && error.status === 404) {
        // Loyiha serverdan o'chirilgan: keyingi saqlash uni qaytadan yaratadi
        setProjectId(null);
        setRouteParam("project", null);
        uploaded.current = {};
        setSavedSnapshot(null);
        toast.show({ title: t("save.error.gone"), tone: "warning", duration: 9000 });
      } else {
        toast.show({ title: t("save.error.title"), description: t(failureKey(error)), tone: "danger", duration: 9000 });
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [assets, assetsLoading, loading, name, projectId, snapshot, state, t, toast]);

  return { projectId, loading, loadError, retryLoad: () => setAttempt((n) => n + 1), saveState, progress, save, hasUnsavedWork };
}
