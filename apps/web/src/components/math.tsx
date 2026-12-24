import katex from "katex";
import "katex/dist/katex.min.css";

interface MathProps {
  math: string;
  block?: boolean;
  className?: string;
}

export function Math({ math, block = false, className }: MathProps) {
  const html = katex.renderToString(math, {
    displayMode: block,
    throwOnError: false,
  });

  if (block) {
    return (
      <div
        className={className ?? "my-4 overflow-x-auto py-2 text-center text-zinc-100 font-normal"}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
