import React from "react";

interface RichTextRendererProps {
  content: string;
  className?: string;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={keyIdx++} className="font-semibold text-[#F8F3E6]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={keyIdx++} className="italic text-[#E4DAF5]">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={keyIdx++}
          className="rounded bg-[#221936] px-1.5 py-0.5 text-[0.9em] text-[#EBD07A]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export function RichTextRenderer({ content, className = "" }: RichTextRendererProps) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push(<hr key={blockKey++} className="my-4 border-white/10" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      if (level <= 2) {
        blocks.push(
          <h4
            key={blockKey++}
            className="mt-5 mb-2 font-display text-lg font-semibold text-[#EBD07A] first:mt-0"
          >
            {renderInlineFormatting(headingText)}
          </h4>
        );
      } else {
        blocks.push(
          <h5
            key={blockKey++}
            className="mt-4 mb-1.5 text-sm font-semibold tracking-wide text-[#DDD1F5] first:mt-0"
          >
            {renderInlineFormatting(headingText)}
          </h5>
        );
      }
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={blockKey++} className="my-2.5 space-y-1.5 pl-4">
          {items.map((item, idx) => (
            <li
              key={idx}
              className="relative pl-2 text-[15px] leading-relaxed text-[#E3DCF0] before:absolute before:-left-3 before:top-[0.65em] before:h-1 before:w-1 before:rounded-full before:bg-[#D4AF37]"
            >
              {renderInlineFormatting(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: { num: string; text: string }[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        const match = lines[i].trim().match(/^(\d+)[.)]\s+(.+)$/);
        if (match) {
          items.push({ num: match[1], text: match[2] });
        }
        i++;
      }
      blocks.push(
        <ol key={blockKey++} className="my-2.5 space-y-2">
          {items.map((item, idx) => (
            <li key={idx} className="flex gap-2.5 text-[15px] leading-relaxed text-[#E3DCF0]">
              <span className="mt-0.5 shrink-0 font-semibold tabular-nums text-[#E5C76B]">
                {item.num}.
              </span>
              <span className="flex-1">{renderInlineFormatting(item.text)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (combine adjacent plain text lines)
    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s+|[-*•]\s+|\d+[.)]\s+|[-*_]{3,}$)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={blockKey++} className="my-2.5 text-[15px] leading-[1.7] text-[#E3DCF0] first:mt-0 last:mb-0">
        {renderInlineFormatting(paraLines.join(" "))}
      </p>
    );
  }

  return <div className={className}>{blocks}</div>;
}
