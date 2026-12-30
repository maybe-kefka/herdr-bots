export type ArtifactKind = "html" | "images" | "markdown" | "file" | "url";
export type ArtifactSourceType = "local" | "url";

export interface ArtifactView {
  id: string;
  name: string | null;
  title: string;
  scope: string | null;
  kind: ArtifactKind;
  sourceType: ArtifactSourceType;
  source: string;
  entry: string | null;
  home: string;
  workspace: string;
  sandboxPath: string | null;
  isDirectory: boolean;
  exists: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ArtifactEntry {
  path: string;
  size: number;
  image: boolean;
}
