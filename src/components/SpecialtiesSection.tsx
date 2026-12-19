import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { SPECIALTY_PILLARS } from "../data/marketingData";

interface SpecialtiesSectionProps {
  onAskSpecialty: (prompt: string) => void;
}

const EDITORIAL_IMAGE_PATH =
  "/src/assets/images/editorial_content_atelier_1797598808701.jpg";

export function SpecialtiesSection({ onAskSpecialty }: SpecialtiesSectionProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <section
      id="especialidades"
      className="border-b border-white/10 bg-[#040406] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
          {/* Editorial Intro + Visual Anchor */}
          <div className="flex flex-col justify-between gap-8 lg:col-span-5">
            <div>
              <p className="text-sm font-medium text-[#E5C76B]">
                03. Especialidades Estratégicas
              </p>
              <h2 className="headline-balance mt-2 font-display text-3xl font-semibold tracking-tight text-[#FAF7FF] sm:text-4xl">
                Quinze frentes de marketing e vendas reunidas em uma única consultora.
              </h2>
              <p className="mt-4 text-base leading-[1.7] text-[#C8BEDC]">
                Da construção da identidade de marca à quebra de objeções no WhatsApp, cada
                especialidade orienta as respostas da Samara IA para pequenos empreendedores,
                criadores e negócios em expansão.
              </p>
            </div>

            <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0B0B0F] aspect-[4/3]">
              {!imgError ? (
                <img
                  src={EDITORIAL_IMAGE_PATH}
                  alt="Mesa editorial de produção de conteúdo e estratégia criativa em pedra escura e dourado"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-end bg-gradient-to-br from-[#1A1030] to-[#000000] p-6">
                  <span className="font-display text-lg text-[#E5C76B]">
                    Ateliê de Estratégia e Conteúdo
                  </span>
                </div>
              )}
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#000000]/80 via-transparent to-transparent"
                aria-hidden="true"
              />
              <p className="absolute bottom-4 left-5 right-5 text-xs text-[#E5DDF4]">
                Direção criativa, copywriting persuasivo e planejamento orientado a conversão.
              </p>
            </div>
          </div>

          {/* Asymmetric Bento Grid of 5 Strategic Pillars covering all 15 specialties */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:col-span-7">
            {SPECIALTY_PILLARS.map((pillar, index) => {
              const spanFull = index === 0;
              return (
                <article
                  key={pillar.number}
                  className={`flex flex-col justify-between rounded-xl border border-white/10 bg-[#0B0B0F] p-6 transition-colors duration-150 hover:border-[#D4AF37]/45 ${
                    spanFull ? "sm:col-span-2" : ""
                  }`}
                >
                  <div>
                    <p className="text-xs font-medium text-[#E5C76B] tabular-nums">
                      {pillar.number}. Especialidade
                    </p>
                    <h3 className="mt-2 font-display text-xl font-semibold text-[#FAF7FF]">
                      {pillar.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#C4BAD9]">
                      {pillar.summary}
                    </p>

                    {/* Unboxed inline metadata separators */}
                    <p className="mt-4 text-xs leading-relaxed text-[#A397BE]">
                      {pillar.topics.join(" · ")}
                    </p>
                  </div>

                  <div className="mt-5 border-t border-white/10 pt-4">
                    <button
                      type="button"
                      onClick={() => onAskSpecialty(pillar.prompt)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5C76B] transition-colors hover:text-[#F4DE9A] cursor-pointer"
                    >
                      <span>Consultar a Samara sobre este tema</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
