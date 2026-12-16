// Renders a waiver/terms version as a readable document. The stored body is
// plain text written in the /admin/terms textarea: a title line, paragraphs
// separated by blank lines, hard-wrapped lines, and optional "- " bullets.
// It is displayed exactly as stored (no Markdown), so what an Admin types is
// what a parent accepts.

type Block =
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] };

export function parseTerms(body: string): { title: string | null; blocks: Block[] } {
  const paras = body
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  let title: string | null = null;
  // A short first paragraph without closing punctuation is the document title.
  if (paras[0] && !paras[0].includes("\n") && !/[.:;]$/.test(paras[0]) && paras[0].length <= 90) {
    title = paras.shift() ?? null;
  }
  const blocks: Block[] = paras.map((p) => {
    const lines = p.split("\n").map((l) => l.trim());
    if (lines.every((l) => /^[-•*]\s+/.test(l))) {
      return { kind: "ul", items: lines.map((l) => l.replace(/^[-•*]\s+/, "")) };
    }
    return { kind: "p", text: lines.join(" ") };
  });
  return { title, blocks };
}

// A paragraph opening with a short label ("Late pickup.") gets that label in bold.
function Lead({ text }: { text: string }) {
  const m = /^([A-Z][A-Za-z' ]{2,40}\.)\s+(.*)$/.exec(text);
  if (!m) return <>{text}</>;
  return (
    <>
      <strong className="font-semibold text-brand-ink">{m[1]}</strong> {m[2]}
    </>
  );
}

export function TermsDocument({
  body,
  compact = false,
}: {
  body: string;
  compact?: boolean;
}) {
  const { title, blocks } = parseTerms(body);
  return (
    <div className={compact ? "space-y-2 text-xs leading-relaxed text-slate-600" : "space-y-4 text-[15px] leading-7 text-slate-700"}>
      {title && (
        <p className={compact ? "font-semibold text-slate-700" : "text-lg font-semibold text-brand-ink"}>
          {title}
        </p>
      )}
      {blocks.map((b, i) =>
        b.kind === "p" ? (
          <p key={i}>
            <Lead text={b.text} />
          </p>
        ) : (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((it) => (
              <li key={it}>{it}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
