import { useState } from "react";

interface AboutSectionProps {
  onFocusAssistant: () => void;
}

const ARCHITECTURE_IMAGE_PATH =
  "/src/assets/images/editorial_strategy_architecture_1797598808631.jpg";

export function AboutSection({ onFocusAssistant }: AboutSectionProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <section id="sobre" className="border-b border-white/10 bg-[#000000] py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-center">
          {/* Editorial Architectural Photo */}
          <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0B0B0F] aspect-[4/3] lg:col-span-6">
            {!imgError ? (
              <img
                src={ARCHITECTURE_IMAGE_PATH}
                alt="Ambiente arquitetônico sofisticado em mármore preto, veludo roxo e detalhes dourados"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1A1030] to-[#000000] p-8">
                <span className="font-display text-2xl text-[#E5C76B]">
                  Samara IA Marketing
                </span>
              </div>
            )}
          </div>

          {/* Editorial Principles & Transparent Billing */}
          <div className="lg:col-span-6">
            <p className="text-sm font-medium text-[#E5C76B]">
              04. Sobre a Samara IA Marketing
            </p>
            <h2 className="headline-balance mt-2 font-display text-3xl font-semibold tracking-tight text-[#FAF7FF] sm:text-4xl">
              Pagamento único, transparência total e inteligência real para vendas.
            </h2>
            <p className="mt-5 text-base leading-[1.7] text-[#C8BEDC]">
              A Samara IA Marketing opera com planos claros de pagamento único via Mercado Pago:
              você escolhe livremente entre 7 ou 25 dias corridos, acompanha a validade na Área do
              Cliente e renova apenas quando quiser.
            </p>

            <div className="mt-8 space-y-5 border-t border-white/10 pt-6">
              <div>
                <h3 className="text-sm font-semibold text-[#FAF7FF]">
                  01. Geração real por texto, áudio enviado e voz natural em PT-BR
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#B2A6CB]">
                  Todas as respostas da assistente e das 10 ferramentas são processadas em tempo
                  real com voz natural em português brasileiro e suporte a mensagens gravadas ou
                  anexadas em áudio.
                </p>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#FAF7FF]">
                  02. Liberação automática via webhook autenticado do Mercado Pago
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#B2A6CB]">
                  Assim que o Mercado Pago aprova o pagamento, o servidor valida o valor e inicia a
                  contagem dos dias corridos de forma segura e sem duplicidades.
                </p>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#FAF7FF]">
                  03. Sem cobranças recorrentes ou renovação automática
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#B2A6CB]">
                  Ao término do prazo, o acesso pago é pausado automaticamente e você decide
                  livremente se e quando deseja contratar novamente.
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <a
                href="#planos"
                className="inline-flex items-center justify-center rounded-lg bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#0B0714] transition-colors hover:bg-[#E7CA6E]"
              >
                Conhecer os planos
              </a>
              <button
                type="button"
                onClick={onFocusAssistant}
                className="text-sm font-medium text-[#E5C76B] underline-offset-4 hover:underline cursor-pointer"
              >
                Ir para a Assistente IA
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
