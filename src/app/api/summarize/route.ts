import { NextRequest, NextResponse } from "next/server";
import { parseDocument } from "@/lib/parser";
import type { PdfStructure } from "@/lib/parser";

interface ProviderConfig {
  provider: string;
  apiKey: string;
  baseURL?: string;
  model?: string;
}

const PROVIDER_DEFAULTS: Record<string, { baseURL: string; model: string }> = {
  doubao: {
    baseURL: "https://ark.cn-beijing.volces.com/api/v3",
    model: "doubao-1-5-pro-32k-250115",
  },
  gemini: {
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
  },
};

async function callLLM(config: ProviderConfig, prompt: string): Promise<string> {
  const defaults = PROVIDER_DEFAULTS[config.provider];
  const baseURL = config.baseURL || defaults?.baseURL;
  const model = config.model || defaults?.model || "gpt-4o";

  // All providers use OpenAI-compatible API
  const OpenAI = (await import("openai")).default;
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL,
  });

  const response = await client.chat.completions.create({
    model,
    messages: [{ role: "user", content: prompt }],
    max_tokens: 4096,
  });

  return response.choices[0]?.message?.content || "";
}

export async function POST(request: NextRequest) {
  try {
    const { content, filename, apiKey, baseURL, model, provider, pdfStructure } =
      await request.json();

    if (!content || !filename) {
      return NextResponse.json({ error: "缺少文件内容" }, { status: 400 });
    }
    if (!apiKey) {
      return NextResponse.json({ error: "请先配置 API Key" }, { status: 400 });
    }
    if (content.length > 500_000) {
      return NextResponse.json({ error: "文档过大（最大500KB文本）" }, { status: 400 });
    }

    const parsed = parseDocument(content, filename, pdfStructure as PdfStructure | undefined);

    const sectionList = parsed.sections
      .map((s, i) => `${i + 1}. [${s.title}] (${s.content.length} chars)`)
      .join("\n");

    const prompt = `You are a document analysis assistant. Analyze the following document and produce a structured summary in JSON format.

Document title: "${parsed.title}"
${parsed.author ? `Author: ${parsed.author}` : ""}
Document has ${parsed.sections.length} identified sections:
${sectionList}

Full document content:
---
${parsed.rawContent}
---

Return a JSON object with this exact structure (no markdown fences, just raw JSON):
{
  "title": "document title",
  "overview": "2-3 sentence overview of the entire document",
  "sections": [
    {
      "title": "section title",
      "summary": "1-2 sentence summary of this section",
      "keyPoints": ["key point 1", "key point 2"]
    }
  ],
  "keywords": ["keyword1", "keyword2", "keyword3"],
  "readingTimeMinutes": estimated_reading_time_number
}

Important: Use the identified section titles above as section titles in your response. Generate a summary for each identified section.`;

    const text = await callLLM(
      { provider: provider || "doubao", apiKey, baseURL, model },
      prompt
    );

    let summary;
    try {
      summary = JSON.parse(text);
    } catch {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        summary = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error("无法解析AI返回的结果");
      }
    }

    return NextResponse.json({
      parsed: {
        title: parsed.title,
        author: parsed.author,
        sectionCount: parsed.sections.length,
        sections: parsed.sections.map((s) => s.title),
      },
      summary,
    });
  } catch (error) {
    console.error("Summarize error:", error);
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
