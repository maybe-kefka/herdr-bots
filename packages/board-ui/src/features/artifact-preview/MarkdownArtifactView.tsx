import { useEffect, useState } from "preact/hooks";
import { EMPTY_STATE } from "../../shared/ui/classes.js";
import { MarkdownView } from "../../shared/ui/MarkdownView.js";
import { fetchArtifactText } from "../../shared/api/endpoints.js";
import type { ArtifactView } from "../../entities/artifact/types.js";

export function MarkdownArtifactView({ artifact, revision }: { artifact: ArtifactView; revision: number }) {
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchArtifactText(artifact.home, artifact.id).then(data => {
      if (cancelled) return;
      setContent(data.content);
      setTruncated(data.truncated);
      setLoading(false);
    }).catch(errorValue => {
      if (cancelled) return;
      setError(errorValue instanceof Error ? errorValue.message : String(errorValue));
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [artifact.home, artifact.id, artifact.updatedAt, revision]);

  if (!artifact.exists) return <div class={`${EMPTY_STATE} m-4`}>Markdown 源文件已不存在。</div>;
  if (loading) return <div class={`${EMPTY_STATE} m-4`}>加载 Markdown…</div>;
  if (error) return <div class={`${EMPTY_STATE} m-4`}>{error}</div>;
  return (
    <div class="min-h-0 flex-1 overflow-y-auto px-6 py-5">
      <div class="mx-auto w-full max-w-[1040px]">
        <MarkdownView source={content} />
        {truncated ? <div class="mt-3 text-[12px] text-muted">内容超过预览上限，仅展示前部内容。</div> : null}
      </div>
    </div>
  );
}
