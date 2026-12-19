import { useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  Loader2,
  Lock,
  RotateCcw,
  Wand2,
} from "lucide-react";
import { MARKETING_TOOLS, type MarketingToolDefinition } from "../data/marketingData";
import { useAuth } from "../context/AuthContext";
import { RichTextRenderer } from "./RichTextRenderer";
import { VoiceAudioPlayer } from "./VoiceAudioPlayer";

interface MarketingToolsSectionProps {
  onContinueInChat: (promptText: string) => void;
  activeToolId: string;
  onSelectTool: (toolId: string) => void;
}

export function MarketingToolsSection({
  onContinueInChat,
  activeToolId,
  onSelectTool,
}: MarketingToolsSectionProps) {
  const { authFetch, user, firebaseUid, entitlement, openAuthModal, saveMarketingGeneration } =
    useAuth();
  const hasAiAccess = Boolean(entitlement?.hasAccess);
  const activeTool: MarketingToolDefinition =
    MARKETING_TOOLS.find((t) => t.id === activeToolId) || MARKETING_TOOLS[0];

  const [formValuesByTool, setFormValuesByTool] = useState<
    Record<string, Record<string, string>>
  >(() => {
    const initial: Record<string, Record<string, string>> = {};
    for (const tool of MARKETING_TOOLS) {
      initial[tool.id] = {};
      for (const field of tool.fields) {
        if (field.type === "select" && field.options && field.options.length > 0) {
          initial[tool.id][field.key] = field.options[0];
        } else {
          initial[tool.id][field.key] = "";
        }
      }
    }
    return initial;
  });

  const [resultsByTool, setResultsByTool] = useState<Record<string, string>>({});
  const [loadingToolId, setLoadingToolId] = useState<string | null>(null);
  const [errorByTool, setErrorByTool] = useState<Record<string, string>>({});
  const [copiedTool, setCopiedTool] = useState(false);
  const [savingToCloud, setSavingToCloud] = useState(false);
  const [savedToCloudByTool, setSavedToCloudByTool] = useState<Record<string, boolean>>({});

  const currentValues = formValuesByTool[activeTool.id] || {};
  const currentResult = resultsByTool[activeTool.id] || "";
  const currentError = errorByTool[activeTool.id] || "";
  const isLoading = loadingToolId === activeTool.id;

  const updateField = (key: string, value: string) => {
    setFormValuesByTool((prev) => ({
      ...prev,
      [activeTool.id]: {
        ...(prev[activeTool.id] || {}),
        [key]: value,
      },
    }));
    if (errorByTool[activeTool.id]) {
      setErrorByTool((prev) => ({ ...prev, [activeTool.id]: "" }));
    }
  };

  const handleFillExample = () => {
    setFormValuesByTool((prev) => ({
      ...prev,
      [activeTool.id]: { ...activeTool.exampleValues },
    }));
    setErrorByTool((prev) => ({ ...prev, [activeTool.id]: "" }));
  };

  const handleClearFields = () => {
    const reset: Record<string, string> = {};
    for (const field of activeTool.fields) {
      reset[field.key] =
        field.type === "select" && field.options?.length ? field.options[0] : "";
    }
    setFormValuesByTool((prev) => ({ ...prev, [activeTool.id]: reset }));
    setErrorByTool((prev) => ({ ...prev, [activeTool.id]: "" }));
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isLoading) return;

    const requiredField = activeTool.fields.find((f) => f.required);
    if (requiredField && !(currentValues[requiredField.key] || "").trim()) {
      setErrorByTool((prev) => ({
        ...prev,
        [activeTool.id]: `Preencha o campo "${requiredField.label}" para gerar um resultado personalizado.`,
      }));
      return;
    }

    if (!hasAiAccess) {
      setErrorByTool((prev) => ({
        ...prev,
        [activeTool.id]: !user
          ? "Faça login ou crie sua conta e contrate um plano para gerar conteúdos nas ferramentas."
          : "Seu plano não está ativo ou venceu. Contrate ou renove na seção de Planos para liberar as 10 ferramentas.",
      }));
      return;
    }

    setLoadingToolId(activeTool.id);
    setErrorByTool((prev) => ({ ...prev, [activeTool.id]: "" }));

    try {
      const response = await authFetch("/api/tools/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          toolId: activeTool.id,
          fields: currentValues,
        }),
      });

      const data = (await response.json()) as {
        result?: string;
        error?: string;
      };

      if (!response.ok || !data.result) {
        throw new Error(data.error || "Não foi possível gerar o conteúdo agora.");
      }

      setResultsByTool((prev) => ({
        ...prev,
        [activeTool.id]: data.result!,
      }));
      setSavedToCloudByTool((prev) => ({
        ...prev,
        [activeTool.id]: false,
      }));
    } catch (err: unknown) {
      setErrorByTool((prev) => ({
        ...prev,
        [activeTool.id]:
          err instanceof Error
            ? err.message
            : "Erro ao gerar conteúdo com a IA. Tente novamente.",
      }));
    } finally {
      setLoadingToolId((curr) => (curr === activeTool.id ? null : curr));
    }
  };

  const handleCopyResult = async () => {
    if (!currentResult) return;
    try {
      await navigator.clipboard.writeText(currentResult);
      setCopiedTool(true);
      setTimeout(() => setCopiedTool(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleDownloadTxt = () => {
    if (!currentResult) return;
    const blob = new Blob([`${activeTool.name} — Samara IA Marketing\n\n${currentResult}`], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `samara-${activeTool.id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleContinueInChatClick = () => {
    if (!currentResult) return;
    const summaryExcerpt = currentResult.slice(0, 1400);
    onContinueInChat(
      `Acabei de usar a ferramenta "${activeTool.name}" da Samara IA e gerei o material abaixo. Quero refinar e criar o próximo passo estratégico com base nisso:\n\n${summaryExcerpt}`
    );
  };

  return (
    <section
      id="ferramentas"
      className="border-b border-white/10 bg-[#000000] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Editorial Heading */}
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <p className="text-sm font-medium text-[#E5C76B]">
              02. Estúdio de Ferramentas de Marketing com IA
            </p>
            <h2 className="headline-balance mt-2 font-display text-3xl font-semibold tracking-tight text-[#FAF7FF] sm:text-4xl">
              Dez ferramentas especializadas prontas para produzir resultados reais.
            </h2>
            <p className="mt-4 text-base leading-[1.7] text-[#C8BEDC]">
              Selecione qualquer ferramenta abaixo, informe os dados do seu negócio e gere
              materiais prontos para publicar, anunciar ou vender — com áudio em português e
              continuidade direta na conversa com a Samara.
            </p>
          </div>
          <p className="text-xs text-[#9E93BA] tabular-nums">
            {hasAiAccess
              ? "10 de 10 ferramentas liberadas no seu plano"
              : "10 ferramentas completas · Liberadas após pagamento aprovado"}
          </p>
        </div>

        {/* 10 Tools Selector Bar (2-row responsive grid of clean functional buttons) */}
        <div
          role="tablist"
          aria-label="Ferramentas de marketing com IA"
          className="mt-10 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
        >
          {MARKETING_TOOLS.map((tool) => {
            const isSelected = tool.id === activeTool.id;
            const hasResult = Boolean(resultsByTool[tool.id]);
            return (
              <button
                key={tool.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => onSelectTool(tool.id)}
                className={`group flex flex-col justify-between rounded-xl border px-4 py-3.5 text-left transition-colors duration-150 cursor-pointer ${
                  isSelected
                    ? "border-[#D4AF37]/80 bg-[#151022] text-[#FAF7FF]"
                    : "border-white/10 bg-[#0A0A0D] text-[#CFC5E3] hover:border-[#7C3AED]/55 hover:bg-[#111018]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                  <span className={isSelected ? "font-semibold text-[#E5C76B]" : "text-[#9A8EB6]"}>
                    {tool.number}. {tool.category}
                  </span>
                  {hasResult && (
                    <span className="text-[10px] font-medium text-[#E5C76B]">Pronto</span>
                  )}
                </div>
                <span className="mt-2 block text-sm font-semibold leading-snug">
                  {tool.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Tool Interactive Workspace */}
        <div className="mt-8 grid grid-cols-1 gap-8 rounded-2xl border border-white/10 bg-[#0B0B0F] p-6 sm:p-8 lg:grid-cols-12">
          {/* Left: Tool Form */}
          <div className="lg:col-span-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#E5C76B] tabular-nums">
                  Ferramenta {activeTool.number} · {activeTool.category}
                </p>
                <h3 className="mt-1 font-display text-2xl font-semibold text-[#FAF7FF]">
                  {activeTool.name}
                </h3>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-[#C4BAD9]">
              {activeTool.description}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-4 text-xs">
              <button
                type="button"
                onClick={handleFillExample}
                className="font-medium text-[#E5C76B] underline-offset-4 hover:underline cursor-pointer"
              >
                Preencher exemplo real
              </button>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <button
                type="button"
                onClick={handleClearFields}
                className="text-[#A89CC3] transition-colors hover:text-white cursor-pointer"
              >
                Limpar campos
              </button>
            </div>

            <form onSubmit={(e) => void handleGenerate(e)} className="mt-6 space-y-4">
              {activeTool.fields.map((field) => {
                const value = currentValues[field.key] ?? "";
                const fieldId = `tool-${activeTool.id}-${field.key}`;

                return (
                  <div key={field.key}>
                    <label
                      htmlFor={fieldId}
                      className="mb-1.5 block text-xs font-medium text-[#E2DAF2]"
                    >
                      {field.label}
                      {field.required && <span className="ml-1 text-[#E5C76B]">*</span>}
                    </label>

                    {field.type === "textarea" ? (
                      <textarea
                        id={fieldId}
                        rows={3}
                        value={value}
                        onChange={(e) => updateField(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        className="w-full rounded-lg border border-white/15 bg-[#050507] px-3.5 py-2.5 text-sm text-[#F7F3FF] placeholder:text-[#7B778A] focus:border-[#D4AF37] focus:outline-none"
                      />
                    ) : field.type === "select" ? (
                      <select
                        id={fieldId}
                        value={value}
                        onChange={(e) => updateField(field.key, e.target.value)}
                        className="w-full rounded-lg border border-white/15 bg-[#050507] px-3.5 py-2.5 text-sm text-[#F7F3FF] focus:border-[#D4AF37] focus:outline-none"
                      >
                        {field.options?.map((opt) => (
                          <option key={opt} value={opt} className="bg-[#0B0B0F] text-[#F7F3FF]">
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={fieldId}
                        type="text"
                        value={value}
                        onChange={(e) => updateField(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        className="w-full rounded-lg border border-white/15 bg-[#050507] px-3.5 py-2.5 text-sm text-[#F7F3FF] placeholder:text-[#7B778A] focus:border-[#D4AF37] focus:outline-none"
                      />
                    )}
                  </div>
                );
              })}

              {currentError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-400/35 bg-red-950/40 px-3.5 py-3 text-xs text-red-100">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
                  <span>{currentError}</span>
                </div>
              )}

              {!hasAiAccess && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D4AF37]/35 bg-[#120F07] px-3.5 py-2.5 text-xs text-[#EEDB9D]">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                    <span>{!user ? "Entre ou contrate um plano para gerar." : "Plano ativo necessário para gerar."}</span>
                  </span>
                  <div className="flex items-center gap-3">
                    <a href="#planos" className="font-semibold text-[#E5C76B] hover:underline">
                      Ver planos
                    </a>
                    {!user && (
                      <button
                        type="button"
                        onClick={() => openAuthModal("login")}
                        className="font-semibold text-white hover:underline cursor-pointer"
                      >
                        Entrar
                      </button>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-3 text-sm font-semibold text-[#0B0714] transition-colors hover:bg-[#E7CA6E] disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Gerando com inteligência artificial...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" aria-hidden="true" />
                    <span>Gerar {activeTool.shortName.toLowerCase()} com IA</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Right: Generated Result Panel */}
          <div className="flex flex-col rounded-xl border border-white/10 bg-[#050507] p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <h4 className="text-sm font-semibold text-[#FAF7FF]">
                  Resultado gerado pela Samara IA
                </h4>
                <p className="mt-0.5 text-xs text-[#9C91B8]">
                  Conteúdo criado em tempo real para {activeTool.name.toLowerCase()}
                </p>
              </div>

              {currentResult && !isLoading && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyResult()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#E5DDF5] transition-colors hover:border-[#D4AF37]/50 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedTool ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#E5C76B]" aria-hidden="true" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadTxt}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#E5DDF5] transition-colors hover:border-[#D4AF37]/50 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                    <span>Baixar TXT</span>
                  </button>

                  {firebaseUid && (
                    <button
                      type="button"
                      disabled={savingToCloud || Boolean(savedToCloudByTool[activeTool.id])}
                      onClick={async () => {
                        if (!currentResult || savingToCloud) return;
                        setSavingToCloud(true);
                        const summary = Object.values(currentValues)
                          .map((v) => v.trim())
                          .filter(Boolean)
                          .slice(0, 3)
                          .join(" · ");
                        const res = await saveMarketingGeneration({
                          toolId: activeTool.id,
                          toolTitle: activeTool.name,
                          promptSummary: summary || activeTool.name,
                          resultText: currentResult,
                        });
                        setSavingToCloud(false);
                        if (res.ok) {
                          setSavedToCloudByTool((prev) => ({
                            ...prev,
                            [activeTool.id]: true,
                          }));
                        } else if (res.error) {
                          setErrorByTool((prev) => ({
                            ...prev,
                            [activeTool.id]: res.error!,
                          }));
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-medium text-[#F4E3AC] transition-colors hover:border-[#D4AF37] hover:bg-[#D4AF37]/20 disabled:opacity-70 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {savingToCloud ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4AF37]" aria-hidden="true" />
                      ) : savedToCloudByTool[activeTool.id] ? (
                        <BookmarkCheck className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                      ) : (
                        <BookmarkPlus className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                      )}
                      <span>
                        {savedToCloudByTool[activeTool.id] ? "Salvo na nuvem" : "Salvar na nuvem"}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#E5DDF5] transition-colors hover:border-[#7C3AED]/70 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Nova versão</span>
                  </button>
                </div>
              )}
            </div>

            <div className="mt-5 flex-1">
              {isLoading ? (
                <div className="flex min-h-[320px] flex-col items-center justify-center text-center">
                  <Loader2 className="h-7 w-7 animate-spin text-[#D4AF37]" aria-hidden="true" />
                  <p className="mt-4 text-sm font-medium text-[#F1EBF9]">
                    Elaborando {activeTool.name.toLowerCase()} sob medida...
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-[#9C91B8]">
                    A inteligência artificial está analisando seus dados para entregar um material
                    pronto para aplicação imediata.
                  </p>
                </div>
              ) : currentResult ? (
                <div className="space-y-6">
                  <div className="max-h-[460px] overflow-y-auto pr-2">
                    <RichTextRenderer content={currentResult} />
                  </div>

                  {/* Audio synthesis + Chat handoff footer */}
                  <div className="space-y-3 border-t border-white/10 pt-4">
                    <VoiceAudioPlayer
                      text={currentResult}
                      fileNamePrefix={`samara-${activeTool.id}`}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-[#9D92B8]">
                        Deseja adaptar ou aprofundar este resultado?
                      </span>
                      <button
                        type="button"
                        onClick={handleContinueInChatClick}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5C76B] transition-colors hover:text-[#F5E09D] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Continuar na conversa com a Samara</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-[320px] flex-col items-start justify-center px-2 sm:px-6">
                  <p className="font-display text-xl text-[#E8E0F5]">
                    Pronto para criar com a ferramenta {activeTool.number}
                  </p>
                  <p className="mt-2 max-w-md text-sm leading-relaxed text-[#A89DC2]">
                    Preencha os campos ao lado com informações do seu negócio ou clique em{" "}
                    <strong className="font-medium text-[#E5C76B]">Preencher exemplo real</strong>{" "}
                    para testar imediatamente a geração com inteligência artificial.
                  </p>
                  <div className="mt-6 border-t border-white/10 pt-5 text-xs text-[#8F84AA]">
                    Sem modelos prontos engessados · Resposta gerada em tempo real · Opção de ouvir
                    e baixar o áudio em WAV
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
