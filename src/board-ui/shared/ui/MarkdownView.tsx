import { h, type VNode } from "preact";
import { renderSafeMarkdown, type SafeMarkdownNode } from "../../../core/board-markdown.js";

function renderNode(node: SafeMarkdownNode, index: number): VNode | string {
  if (node.kind === "text") return node.text;
  const children = node.children.map((child, childIndex) => renderNode(child, childIndex));
  if (node.tag === "a") {
    return (
      <a
        key={index}
        href={node.href}
        title={node.title}
        target="_blank"
        rel="noopener noreferrer"
      >
        {children}
      </a>
    );
  }
  if (node.tag === "ol") {
    return <ol key={index} start={node.start}>{children}</ol>;
  }
  const Tag = node.tag;
  return <Tag key={index}>{children}</Tag>;
}

export function MarkdownView({ source }: { source: string }) {
  const nodes = renderSafeMarkdown(source);
  return <div class="md-doc max-w-[66ch]">{nodes.map((node, index) => renderNode(node, index))}</div>;
}

export const SafeMarkdown = MarkdownView;
