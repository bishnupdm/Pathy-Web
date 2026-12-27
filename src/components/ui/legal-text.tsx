/** Copied from labman-admin/src/components/legal-text.tsx: what is previewed there is read here. */

type Block = { is: "title" | "heading" | "text"; text: string } | { is: "list"; items: string[] };

/** `# Title`, `## Heading`, `- item`, and paragraphs. Nothing else means anything. */
export function blocksOf(source: string): Block[] {
  const blocks: Block[] = [];
  // Whether the line above goes on: a pasted paragraph is often cut into lines.
  let open = false;
  for (const line of source.split("\n")) {
    const words = line.trim();
    const last = blocks.at(-1);
    if (words === "") {
      open = false;
    } else if (/^#{1,2} /.test(words)) {
      const title = words.startsWith("# ");
      blocks.push({ is: title ? "title" : "heading", text: words.replace(/^#+ /, "") });
      open = false;
    } else if (words.startsWith("- ")) {
      if (last?.is === "list") last.items.push(words.slice(2));
      else blocks.push({ is: "list", items: [words.slice(2)] });
      open = true;
    } else if (open && last?.is === "text") {
      last.text += ` ${words}`;
    } else if (open && last?.is === "list") {
      last.items.push(`${last.items.pop() ?? ""} ${words}`);
    } else {
      blocks.push({ is: "text", text: words });
      open = true;
    }
  }
  return blocks;
}

/** An agreement on screen. Its words are only ever drawn as words, never as HTML. */
export function LegalText({ source }: { source: string }) {
  return (
    <div className="flex max-w-[70ch] flex-col gap-md text-body">
      {blocksOf(source).map((block, index) =>
        block.is === "list" ? (
          <ul key={index} className="flex list-disc flex-col gap-xs pl-xl">
            {block.items.map((item, at) => (
              <li key={at}>{item}</li>
            ))}
          </ul>
        ) : block.is === "title" ? (
          <h2 key={index} className="mt-sm text-section-title">
            {block.text}
          </h2>
        ) : block.is === "heading" ? (
          <h3 key={index} className="mt-md text-card-title">
            {block.text}
          </h3>
        ) : (
          <p key={index}>{block.text}</p>
        ),
      )}
    </div>
  );
}
