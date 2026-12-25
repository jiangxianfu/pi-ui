import DOMPurify from "dompurify";
import { marked } from "marked";
import { useMemo } from "react";

marked.setOptions({
  breaks: true,
  gfm: true,
});

export function Markdown({ children, className = "" }: { children: string; className?: string }) {
  const html = useMemo(() => {
    const rendered = marked.parse(children, { async: false });
    return DOMPurify.sanitize(rendered, {
      USE_PROFILES: { html: true },
      ADD_ATTR: ["target", "rel"],
    });
  }, [children]);

  return <div className={`markdown ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

