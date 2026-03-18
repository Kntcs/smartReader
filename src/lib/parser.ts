import type { PdfOutlineItem } from "./pdf";

export interface Section {
  title: string;
  content: string;
  level: number;
}

export interface ParsedDocument {
  title: string;
  author: string;
  sections: Section[];
  rawContent: string;
}

/** Parse markdown headings into sections */
function parseMarkdown(content: string): ParsedDocument {
  const lines = content.split("\n");
  const sections: Section[] = [];
  let currentSection: Section | null = null;
  let title = "";

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,6})\s+(.+)/);
    if (headingMatch) {
      if (currentSection) sections.push(currentSection);
      const level = headingMatch[1].length;
      const heading = headingMatch[2].trim();
      if (!title && level <= 2) title = heading;
      currentSection = { title: heading, content: "", level };
    } else if (currentSection) {
      currentSection.content += line + "\n";
    } else {
      if (!currentSection) {
        currentSection = { title: "Introduction", content: line + "\n", level: 0 };
      }
    }
  }
  if (currentSection) sections.push(currentSection);

  for (const s of sections) {
    s.content = s.content.trim();
  }

  return {
    title: title || "Untitled Document",
    author: "",
    sections: sections.filter((s) => s.content.length > 0),
    rawContent: content,
  };
}

/** Parse plain text by splitting on blank-line-separated paragraphs */
function parsePlainText(content: string): ParsedDocument {
  const paragraphs = content.split(/\n\s*\n/).filter((p) => p.trim().length > 0);
  const sections: Section[] = paragraphs.map((p, i) => ({
    title: `Section ${i + 1}`,
    content: p.trim(),
    level: 1,
  }));

  const firstLine = content.trim().split("\n")[0]?.trim() || "Untitled Document";
  const title = firstLine.length <= 100 ? firstLine : "Untitled Document";

  return { title, author: "", sections, rawContent: content };
}

/** Flatten outline tree into ordered list */
function flattenOutlineTree(items: PdfOutlineItem[]): { title: string; level: number }[] {
  const result: { title: string; level: number }[] = [];
  for (const item of items) {
    result.push({ title: item.title, level: item.level });
    if (item.children.length > 0) {
      result.push(...flattenOutlineTree(item.children));
    }
  }
  return result;
}

/** Parse PDF with outline: split text by matching outline titles in the content */
function parsePdfWithOutline(
  text: string,
  pdfTitle: string,
  pdfAuthor: string,
  outline: PdfOutlineItem[]
): ParsedDocument {
  const flatOutline = flattenOutlineTree(outline);
  if (flatOutline.length === 0) {
    const plain = parsePlainText(text);
    return { ...plain, title: pdfTitle || plain.title, author: pdfAuthor };
  }

  const sections: Section[] = [];

  // Find each outline heading's position in text.
  // Search in outline order, each match must be after the previous one
  // to avoid matching short titles in earlier content (e.g. "VLM" in abstract).
  const positions: { title: string; level: number; index: number }[] = [];
  let searchFrom = 0;
  for (const item of flatOutline) {
    let found = -1;

    // Try numbered heading patterns first: "1. Title", "1.1 Title", "1 Title"
    const escaped = item.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const numberedPatterns = [
      new RegExp(`\\d+\\.\\s*${escaped}`, "i"),
      new RegExp(`\\d+\\.\\d+\\.?\\s*${escaped}`, "i"),
    ];
    for (const pat of numberedPatterns) {
      const slice = text.slice(searchFrom);
      const m = pat.exec(slice);
      if (m) {
        found = searchFrom + m.index;
        break;
      }
    }

    // Fallback: exact match after searchFrom
    if (found === -1) {
      const idx = text.indexOf(item.title, searchFrom);
      if (idx !== -1) {
        found = idx;
      }
    }

    // Fallback: fuzzy match after searchFrom
    if (found === -1) {
      const normalized = item.title.replace(/\s+/g, "\\s+");
      const regex = new RegExp(normalized, "i");
      const slice = text.slice(searchFrom);
      const match = regex.exec(slice);
      if (match) {
        found = searchFrom + match.index;
      }
    }

    if (found !== -1) {
      positions.push({ title: item.title, level: item.level, index: found });
      searchFrom = found + item.title.length;
    }
  }

  // Split text into sections based on heading positions
  for (let i = 0; i < positions.length; i++) {
    const start = positions[i].index + positions[i].title.length;
    const end = i + 1 < positions.length ? positions[i + 1].index : text.length;
    const content = text.slice(start, end).trim();
    sections.push({
      title: positions[i].title,
      content,
      level: positions[i].level,
    });
  }

  // If there's content before the first heading, add it as preamble
  if (positions.length > 0 && positions[0].index > 0) {
    const preamble = text.slice(0, positions[0].index).trim();
    if (preamble.length > 50) {
      sections.unshift({ title: "Abstract / Preamble", content: preamble, level: 0 });
    }
  }

  return {
    title: pdfTitle || "Untitled Document",
    author: pdfAuthor,
    sections: sections.filter((s) => s.content.length > 0),
    rawContent: text,
  };
}

export interface PdfStructure {
  text: string;
  title: string;
  author: string;
  outline: PdfOutlineItem[];
}

export function parseDocument(
  content: string,
  filename: string,
  pdfStructure?: PdfStructure
): ParsedDocument {
  const ext = filename.split(".").pop()?.toLowerCase();

  if (ext === "pdf" && pdfStructure) {
    return parsePdfWithOutline(
      pdfStructure.text,
      pdfStructure.title,
      pdfStructure.author,
      pdfStructure.outline
    );
  }

  if (ext === "md" || ext === "markdown") {
    return parseMarkdown(content);
  }
  return parsePlainText(content);
}
