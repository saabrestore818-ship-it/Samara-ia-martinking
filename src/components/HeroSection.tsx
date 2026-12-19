import { useState } from "react";
import { ArrowDownRight } from "lucide-react";
import { useAuth } from "../context/AuthContext";

interface HeroSectionProps {
  onFocusAssistant: () => void;
}

const HERO_IMAGE_PATH = "/src/assets/images/hero_samara_studio_1797598808595.jpg";

export function HeroSection({ onFocusAssistant }: HeroSectionProps) {
  const [imgError, setImgError] = useState(false);
  const { entitlement } = useAuth();

  return (
    <section
      id="inicio"
      className="relative overflow-hidden border-b border-white/10 bg-[#000000]"
    >
      {/* Full-bleed architectural studio photograph with measured editorial scrim */}
      <div className="absolute inset-0">
        {!imgError ? (
          <img
            src={HERO_IMAGE_PATH}
            alt="Estúdio executivo de marketing estratégico da Samara IA Marketing em preto, roxo e dourado"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover object-center opacity-50"
          />
        ) : (
          <div className="h-full w-full bg-[radial-gradient(ellipse_at_top_right,_rgba(124,58,237,0.22),_rgba(0,0,0,1)_65%)]" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#000000] via-[#000000]/92 to-[#000000]/45"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#000000] via-transparent to-[#000000]/40"
          aria-hidden="true"
        />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8 lg:py-32">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-[#E5C76B]">
            Consultoria estratégica de marketing com inteligência artificial
          </p>

          <h1 className="headline-balance mt-4 font-display text-[clamp(2.35rem,4.4vw,4rem)] font-semibold leading-[1.08] tracking-tight text-[#FAF7FF]">
            Estratégias de marketing, vendas e conteúdo criadas sob medida para o seu negócio.
          </h1>

          <p className="mt-6 max-w-xl text-base leading-[1.7] text-[#CFC7DF] sm:text-lg">
            Converse com a Samara IA Marketing em português brasileiro por texto, microfone e áudio
            natural, e utilize nossas 10 ferramentas profissionais para gerar anúncios, roteiros,
            legendas, campanhas e scripts comerciais em segundos.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-6">
            {entitlement?.hasAccess ? (
              <button
                type="button"
                onClick={onFocusAssistant}
                className="inline-flex items-center justify-center rounded-lg bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#0B0714] transition-colors duration-150 hover:bg-[#E7CA6E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Iniciar conversa com a Samara
              </button>
            ) : (
              <a
                href="#planos"
                className="inline-flex items-center justify-center rounded-lg bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#0B0714] transition-colors duration-150 hover:bg-[#E7CA6E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] whitespace-nowrap shrink-0"
              >
                Ver planos e liberar acesso
              </a>
            )}

            <a
              href="#ferramentas"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#E8DFC3] transition-colors duration-150 hover:text-[#F3DC94] whitespace-nowrap shrink-0"
            >
              <span>Explorar as 10 ferramentas</span>
              <ArrowDownRight className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
            </a>
          </div>

          {/* Unboxed typographic metadata separator line (zero pills) */}
          <div className="mt-12 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/10 pt-6 text-xs text-[#ADA2C7]">
            <span>Plano Teste R$ 59,99 (7 dias)</span>
            <span aria-hidden="true">·</span>
            <span>Plano Avançado R$ 299,99 (25 dias)</span>
            <span aria-hidden="true">·</span>
            <span>Pagamento único no Mercado Pago sem renovação automática</span>
          </div>
        </div>
      </div>
    </section>
  );
}
