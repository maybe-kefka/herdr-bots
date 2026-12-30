import { useEffect, useRef, useState } from "preact/hooks";
import { fetchWorkspaceCatalog } from "../../shared/api/endpoints.js";
import { subscribeFsStream } from "../../shared/lib/fs-stream.js";
import {
  beginCatalogLoad, failCatalogLoad, idleCatalogState, succeedCatalogLoad, type WorkspaceCatalogState,
} from "./model.js";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useWorkspaceCatalog(home: string | null) {
  const [state, setState] = useState<WorkspaceCatalogState>(() => idleCatalogState(home));
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const homeRef = useRef(home);
  const loadRef = useRef<(requestedHome: string | null) => void>(() => undefined);
  homeRef.current = home;

  const load = (requestedHome: string | null) => {
    seqRef.current += 1;
    const seq = seqRef.current;
    abortRef.current?.abort();
    abortRef.current = null;
    if (!requestedHome) {
      setState(idleCatalogState());
      return;
    }
    const controller = typeof AbortController === "undefined" ? null : new AbortController();
    abortRef.current = controller;
    setState(prev => beginCatalogLoad(prev, requestedHome, seq));
    void fetchWorkspaceCatalog(requestedHome, controller?.signal ?? undefined)
      .then(catalog => setState(prev => succeedCatalogLoad(prev, requestedHome, seq, catalog)))
      .catch((error: unknown) => {
        if (controller?.signal.aborted) return;
        setState(prev => failCatalogLoad(prev, requestedHome, seq, errorMessage(error)));
      });
  };

  loadRef.current = load;

  useEffect(() => {
    load(home);
    return () => {
      abortRef.current?.abort();
      seqRef.current += 1;
    };
  }, [home]);

  useEffect(() => subscribeFsStream(update => {
    const current = homeRef.current;
    if (!current) return;
    if (update.type === "connection") {
      loadRef.current(current);
      return;
    }
    if (update.type === "event" && update.event.catalogChanged && update.event.home === current) {
      loadRef.current(current);
    }
  }), []);

  return { state, reload: () => load(home) };
}
