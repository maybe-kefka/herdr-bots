import { useEffect, useState } from "preact/hooks";
import { fetchTaskHandlerCatalog } from "../../shared/api/endpoints.js";
import { handlerKey } from "./model.js";
import type { TaskHandlerCatalogPayload, TaskHandlerEntry } from "./types.js";

export type HandlerChoice = { entry: TaskHandlerEntry; cwd: string } & (
  | { terminalId: string; startNew?: never }
  | { terminalId?: never; startNew: boolean }
);

export function choiceKey({ entry, cwd, terminalId }: HandlerChoice) {
  if (terminalId) return `terminal:${terminalId}`;
  return cwd === entry.workspace ? handlerKey(entry) : `${handlerKey(entry)}::${cwd}`;
}

export function handlerRequest({ entry, cwd, terminalId, startNew }: HandlerChoice) {
  return {
    workspace: entry.workspace, cwd,
    ...(terminalId ? { targetTerminalId: terminalId } : {}),
    ...(startNew ? { startNew } : {}),
  };
}

export function launchChoices(group: TaskHandlerCatalogPayload["workspaces"][number]) {
  return [...group.ownHandlers, ...group.defaultFallbackHandlers].map(entry => ({ entry, cwd: group.path, startNew: true }));
}

export function useHandlerPicker(preferred?: string | null) {
  const [catalog, setCatalog] = useState<TaskHandlerCatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, onSelect] = useState<HandlerChoice | null>(null);
  const [revision, reload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchTaskHandlerCatalog().then(payload => {
      if (!active) return;
      setCatalog(payload);
      // A terminal selection only lasts for the snapshot the user saw.
      if (preferred === undefined || payload.instances?.length || selected?.terminalId) {
        onSelect(null);
        return;
      }
      const choices = payload.workspaces.flatMap(launchChoices);
      const key = selected ? choiceKey(selected) : preferred;
      const initial = choices.find(choice => choiceKey(choice) === key) ?? choices[0];
      onSelect(initial ? { ...initial, startNew: false } : null);
    }).catch(reason => {
      if (!active) return;
      setCatalog(null);
      onSelect(null);
      setError(reason instanceof Error ? reason.message : String(reason));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);
  return {
    catalog, selected, loading, error,
    onSelect: (choice: HandlerChoice) => onSelect(choice),
    onReload: () => reload(value => value + 1),
  };
}
