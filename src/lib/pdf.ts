export interface PdfOutlineItem {
  title: string;
  dest: string | null;
  level: number;
  children: PdfOutlineItem[];
}

export interface PdfExtractResult {
  text: string;
  title: string;
  author: string;
  outline: PdfOutlineItem[];
  pageTexts: string[];
}

interface RawOutlineItem {
  title?: string;
  dest?: string | unknown[] | null;
  items?: RawOutlineItem[];
}

function flattenOutline(items: RawOutlineItem[], level: number = 1): PdfOutlineItem[] {
  const result: PdfOutlineItem[] = [];
  for (const item of items) {
    const title = (item.title || "").replace(/^\.\s*/, "").trim();
    if (!title) continue;
    const dest = typeof item.dest === "string" ? item.dest : null;
    const children = item.items?.length ? flattenOutline(item.items, level + 1) : [];
    result.push({ title, dest, level, children });
  }
  return result;
}

/** Extract text, outline, and metadata from a PDF file */
export async function extractPdf(arrayBuffer: ArrayBuffer): Promise<PdfExtractResult> {
  const pdfjsLib = await import("pdfjs-dist");

  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.mjs",
    import.meta.url
  ).toString();

  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

  // Extract page texts
  const pageTexts: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ");
    pageTexts.push(pageText);
  }

  // Extract outline/bookmarks
  const rawOutline = await pdf.getOutline();
  const outline = rawOutline ? flattenOutline(rawOutline as RawOutlineItem[]) : [];

  // Extract metadata
  const metadata = await pdf.getMetadata();
  const info = metadata?.info as Record<string, string> | undefined;
  const title = info?.Title || "";
  const author = info?.Author || "";

  return {
    text: pageTexts.join("\n\n"),
    title,
    author,
    outline,
    pageTexts,
  };
}
