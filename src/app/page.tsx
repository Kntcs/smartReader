"use client";

import { useState, useCallback, useEffect } from "react";

interface SectionSummary {
  title: string;
  summary: string;
  keyPoints: string[];
}

interface Summary {
  title: string;
  overview: string;
  sections: SectionSummary[];
  keywords: string[];
  readingTimeMinutes: number;
}

interface Result {
  parsed: { title: string; sectionCount: number };
  summary: Summary;
}

type Provider = "doubao" | "gemini" | "custom";

interface ApiConfig {
  provider: Provider;
  apiKey: string;
  baseURL: string;
  model: string;
}

const STORAGE_KEY = "smartread_api_config";
const ACCEPTED_EXTS = ["md", "markdown", "txt", "pdf"];

const PROVIDERS: {
  id: Provider;
  label: string;
  desc: string;
  placeholder: string;
  guideUrl: string;
  guideText: string;
  steps: string[];
}[] = [
  {
    id: "doubao",
    label: "豆包",
    desc: "字节跳动豆包大模型，国内直连，每日免费额度",
    placeholder: "ark-...",
    guideUrl: "https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey",
    guideText: "火山方舟控制台",
    steps: [
      "注册/登录火山引擎账号",
      "进入火山方舟控制台，创建 API Key",
      "粘贴到下方输入框",
    ],
  },
  {
    id: "gemini",
    label: "Gemini",
    desc: "Google Gemini，免费额度充足（需海外网络）",
    placeholder: "AIzaSy...",
    guideUrl: "https://aistudio.google.com/apikey",
    guideText: "Google AI Studio",
    steps: [
      "访问 Google AI Studio 获取 API Key（无需绑卡）",
      "粘贴到下方输入框",
    ],
  },
  {
    id: "custom",
    label: "自定义",
    desc: "任何兼容 OpenAI 接口的服务（Claude代理、硅基流动等）",
    placeholder: "sk-...",
    guideUrl: "",
    guideText: "",
    steps: [],
  },
];

function loadConfig(): ApiConfig {
  if (typeof window === "undefined")
    return { provider: "doubao", apiKey: "", baseURL: "", model: "" };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { provider: "doubao", apiKey: "", baseURL: "", model: "" };
}

function saveConfig(config: ApiConfig) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [config, setConfig] = useState<ApiConfig>({
    provider: "doubao",
    apiKey: "",
    baseURL: "",
    model: "",
  });
  const [configLoaded, setConfigLoaded] = useState(false);

  useEffect(() => {
    const saved = loadConfig();
    setConfig(saved);
    setConfigLoaded(true);
    if (!saved.apiKey) setShowSettings(true);
  }, []);

  const currentProvider = PROVIDERS.find((p) => p.id === config.provider) || PROVIDERS[0];

  const handleFile = useCallback((f: File) => {
    const ext = f.name.split(".").pop()?.toLowerCase();
    if (!ACCEPTED_EXTS.includes(ext || "")) {
      setError("支持 .md / .txt / .pdf 格式");
      return;
    }
    if (f.size > 10_000_000) {
      setError("文件过大，最大支持 10MB");
      return;
    }
    setFile(f);
    setError(null);
    setResult(null);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const f = e.dataTransfer.files[0];
      if (f) handleFile(f);
    },
    [handleFile]
  );

  const handleSubmit = async () => {
    if (!file) return;
    if (!config.apiKey) {
      setShowSettings(true);
      setError("请先配置 API Key");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      let content: string;
      const ext = file.name.split(".").pop()?.toLowerCase();

      let pdfStructure = undefined;
      if (ext === "pdf") {
        const { extractPdf } = await import("@/lib/pdf");
        const buffer = await file.arrayBuffer();
        const pdfResult = await extractPdf(buffer);
        content = pdfResult.text;
        pdfStructure = {
          text: pdfResult.text,
          title: pdfResult.title,
          author: pdfResult.author,
          outline: pdfResult.outline,
        };
        if (!content.trim()) {
          throw new Error("PDF 未提取到文本内容（可能是扫描件/图片PDF）");
        }
      } else {
        content = await file.text();
      }

      const res = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          filename: file.name,
          provider: config.provider,
          apiKey: config.apiKey,
          baseURL: config.baseURL || undefined,
          model: config.model || undefined,
          pdfStructure,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "请求失败");
      }

      const data = await res.json();
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "未知错误");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setResult(null);
    setError(null);
  };

  const handleSaveConfig = () => {
    saveConfig(config);
    setShowSettings(false);
    setError(null);
  };

  if (!configLoaded) return null;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-gray-200 dark:border-gray-800">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
          <h1 className="text-xl font-bold">SmartRead</h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-500 hidden sm:inline">
              AI智能文档精读
            </span>
            <button
              onClick={() => setShowSettings(!showSettings)}
              className={`text-sm px-3 py-1 rounded-md transition-colors ${
                config.apiKey
                  ? "text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                  : "text-orange-600 bg-orange-50 dark:bg-orange-950"
              }`}
            >
              {config.apiKey ? "设置" : "开始配置"}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-10">
        {/* Settings Panel */}
        {showSettings && (
          <div className="mb-8 border border-gray-200 dark:border-gray-800 rounded-xl p-6 bg-gray-50 dark:bg-gray-900">
            {/* Provider Tabs */}
            <div className="flex gap-2 mb-5">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  onClick={() =>
                    setConfig({ ...config, provider: p.id, apiKey: "", baseURL: "", model: "" })
                  }
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    config.provider === p.id
                      ? "bg-blue-600 text-white"
                      : "bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <p className="text-sm text-gray-500 mb-4">{currentProvider.desc}</p>

            {/* Guide */}
            {currentProvider.steps.length > 0 && (
              <div className="p-4 bg-blue-50 dark:bg-blue-950 rounded-lg text-sm text-gray-700 dark:text-gray-300 mb-4">
                <ol className="list-decimal list-inside space-y-1">
                  {currentProvider.steps.map((step, i) =>
                    i === 0 && currentProvider.guideUrl ? (
                      <li key={i}>
                        {step.split(currentProvider.guideText)[0]}
                        <a
                          href={currentProvider.guideUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 underline"
                        >
                          {currentProvider.guideText}
                        </a>
                        {step.split(currentProvider.guideText)[1]}
                      </li>
                    ) : (
                      <li key={i}>{step}</li>
                    )
                  )}
                </ol>
              </div>
            )}

            {/* API Key */}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">API Key</label>
                <input
                  type="password"
                  value={config.apiKey}
                  onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
                  placeholder={currentProvider.placeholder}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-sm"
                />
              </div>

              {/* Custom provider extra fields */}
              {config.provider === "custom" && (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Base URL
                    </label>
                    <input
                      type="text"
                      value={config.baseURL}
                      onChange={(e) => setConfig({ ...config, baseURL: e.target.value })}
                      placeholder="https://api.example.com/v1"
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      模型名称
                    </label>
                    <input
                      type="text"
                      value={config.model}
                      onChange={(e) => setConfig({ ...config, model: e.target.value })}
                      placeholder="模型名称或 endpoint ID"
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-sm"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-3 mt-5">
              <button
                onClick={handleSaveConfig}
                disabled={!config.apiKey}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                保存
              </button>
              {config.apiKey && (
                <button
                  onClick={() => setShowSettings(false)}
                  className="px-4 py-2 text-gray-500 text-sm hover:text-gray-700 transition-colors"
                >
                  取消
                </button>
              )}
              <span className="text-xs text-gray-400">
                密钥仅保存在你的浏览器本地
              </span>
            </div>
          </div>
        )}

        {!result ? (
          <>
            {/* Hero */}
            <section className="text-center mb-12">
              <h2 className="text-3xl font-bold mb-4">
                上传文档，AI帮你
                <span className="text-blue-600">3分钟</span>读完
              </h2>
              <p className="text-gray-600 dark:text-gray-400 text-lg max-w-2xl mx-auto">
                自动识别文档结构，生成章节摘要、关键要点与阅读时间预估。
                <br />
                支持 Markdown、TXT、PDF 格式。
              </p>
            </section>

            {/* Upload Area */}
            <section className="mb-8 relative">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={`relative border-2 border-dashed rounded-xl p-12 text-center transition-colors ${
                  dragOver
                    ? "border-blue-500 bg-blue-50 dark:bg-blue-950"
                    : "border-gray-300 dark:border-gray-700 hover:border-gray-400"
                }`}
              >
                {file ? (
                  <div>
                    <p className="text-lg font-medium mb-1">{file.name}</p>
                    <p className="text-sm text-gray-500">
                      {(file.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-lg mb-2">拖拽文件到这里，或点击选择</p>
                    <p className="text-sm text-gray-500">
                      支持 .md / .txt / .pdf 格式，最大 10MB
                    </p>
                  </div>
                )}
                <input
                  type="file"
                  accept=".md,.markdown,.txt,.pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </div>
            </section>

            {/* Submit Button */}
            <div className="text-center mb-8">
              <button
                onClick={handleSubmit}
                disabled={!file || loading}
                className="px-8 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? "分析中..." : "开始分析"}
              </button>
              {file && !loading && (
                <button
                  onClick={handleReset}
                  className="ml-4 px-4 py-3 text-gray-500 hover:text-gray-700 transition-colors"
                >
                  重新选择
                </button>
              )}
            </div>

            {/* Loading indicator */}
            {loading && (
              <div className="text-center text-gray-500">
                <div className="inline-block w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mb-2" />
                <p>AI正在分析文档结构并生成摘要，通常需要10-30秒...</p>
              </div>
            )}

            {/* Features */}
            <section className="grid md:grid-cols-3 gap-6 mt-16">
              {[
                {
                  title: "章节识别",
                  desc: "自动解析文档结构，识别标题层级与内容分区",
                },
                {
                  title: "智能摘要",
                  desc: "为每个章节生成简明摘要和关键要点",
                },
                {
                  title: "快速阅读",
                  desc: "将长文档压缩为结构化报告，节省80%阅读时间",
                },
              ].map((f) => (
                <div
                  key={f.title}
                  className="border border-gray-200 dark:border-gray-800 rounded-lg p-6"
                >
                  <h3 className="font-semibold mb-2">{f.title}</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {f.desc}
                  </p>
                </div>
              ))}
            </section>
          </>
        ) : (
          /* Results Display */
          <div>
            <button
              onClick={handleReset}
              className="mb-6 text-blue-600 hover:underline"
            >
              &larr; 分析新文档
            </button>

            {/* Overview Card */}
            <div className="bg-blue-50 dark:bg-blue-950 rounded-xl p-6 mb-8">
              <h2 className="text-2xl font-bold mb-2">
                {result.summary.title}
              </h2>
              <p className="text-gray-700 dark:text-gray-300 mb-4">
                {result.summary.overview}
              </p>
              <div className="flex flex-wrap gap-4 text-sm text-gray-600 dark:text-gray-400">
                <span>{result.parsed.sectionCount} 个章节</span>
                <span>
                  预计阅读 {result.summary.readingTimeMinutes} 分钟
                </span>
              </div>
            </div>

            {/* Keywords */}
            {result.summary.keywords?.length > 0 && (
              <div className="mb-8">
                <h3 className="font-semibold mb-3">关键词</h3>
                <div className="flex flex-wrap gap-2">
                  {result.summary.keywords.map((kw) => (
                    <span
                      key={kw}
                      className="px-3 py-1 bg-gray-100 dark:bg-gray-800 rounded-full text-sm"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Section Summaries */}
            <div>
              <h3 className="font-semibold mb-4">章节摘要</h3>
              <div className="space-y-4">
                {result.summary.sections.map((section, i) => (
                  <div
                    key={i}
                    className="border border-gray-200 dark:border-gray-800 rounded-lg p-5"
                  >
                    <h4 className="font-medium mb-2">{section.title}</h4>
                    <p className="text-gray-600 dark:text-gray-400 text-sm mb-3">
                      {section.summary}
                    </p>
                    {section.keyPoints?.length > 0 && (
                      <ul className="list-disc list-inside text-sm space-y-1">
                        {section.keyPoints.map((point, j) => (
                          <li
                            key={j}
                            className="text-gray-700 dark:text-gray-300"
                          >
                            {point}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div className="mt-6 p-4 bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-400 rounded-lg text-center">
            {error}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-200 dark:border-gray-800 py-6">
        <div className="max-w-4xl mx-auto px-6 text-center text-sm text-gray-500">
          SmartRead &copy; 2026 &middot; AI智能文档精读工具
        </div>
      </footer>
    </div>
  );
}
