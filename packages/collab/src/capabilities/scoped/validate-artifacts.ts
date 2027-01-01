import { workspaceIdFor } from "../../adapters/workspace-identity.js";
import { TaskStoreError } from "../../model/errors.js";
import { readArtifact } from "../artifacts/artifacts.js";

// Task creation links explicitly supplied artifacts visible to the task workspace.
export function validateTaskArtifacts(
  home: string, taskWorkspace: string, artifacts: readonly string[] | undefined,
): string[] {
  if (!artifacts?.length) return [];
  const workspaceId = workspaceIdFor(taskWorkspace);
  const result: string[] = [];
  for (const id of artifacts) {
    if (result.includes(id)) continue;
    const artifact = readArtifact(home, id);
    if (artifact.assetScope.kind !== "workspace" || artifact.assetScope.workspaceId !== workspaceId) {
      throw new TaskStoreError(`Artifact ${id} is not visible to this task workspace`, 403, "forbidden");
    }
    result.push(id);
  }
  return result;
}
