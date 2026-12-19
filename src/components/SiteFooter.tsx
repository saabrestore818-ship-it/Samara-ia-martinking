import { BrandLogo } from "./BrandLogo";
import { MARKETING_TOOLS } from "../data/marketingData";
import { useAuth } from "../context/AuthContext";

interface SiteFooterProps {
  onSelectToolAndScroll: (toolId: string) => void;
}

export function SiteFooter({ onSelectToolAndScroll }: SiteFooterProps) {
  const year = new Date().getFullYear();
  const { user, openAuthModal } = useAuth();

  return (
    <footer className="bg-[#000000] py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 border-b border-white/10 pb-12 md:grid-cols-12">
          {/* Brand Column */}
          <div className="md:col-span-5">
            <a href="#inicio" className="inline-block">
              <BrandLogo />
            </a>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#A397BE]">
              Plataforma comercial da Samara IA Marketing — consultoria inteligente em marketing
              digital, vendas, estratégias comerciais e criação de conteúdo com texto e áudio
              natural em português brasileiro.
            </p>
            <p className="mt-4 text-xs text-[#877CA3]">
              Pagamentos únicos processados oficialmente pelo Mercado Pago · Sem cobranças
              automáticas · Renovação 100% voluntária.
            </p>
          </div>

          {/* Site Navigation Mirror */}
          <div className="md:col-span-3">
            <h3 className="text-xs font-semibold text-[#E5C76B]">Navegação do site</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#BFB4D6]">
              <li>
                <a href="#inicio" className="transition-colors hover:text-[#F3DC94]">
                  Início
                </a>
              </li>
              <li>
                <a href="#planos" className="transition-colors hover:text-[#F3DC94]">
                  Planos e Preços
                </a>
              </li>
              <li>
                <a href="#assistente" className="transition-colors hover:text-[#F3DC94]">
                  Assistente Samara IA
                </a>
              </li>
              <li>
                <a href="#ferramentas" className="transition-colors hover:text-[#F3DC94]">
                  10 Ferramentas de Marketing
                </a>
              </li>
              <li>
                <a href="#minha-conta" className="transition-colors hover:text-[#F3DC94]">
                  Área do Cliente
                </a>
              </li>
              <li>
                {user?.role === "admin" ? (
                  <a href="#admin" className="transition-colors hover:text-[#F3DC94]">
                    Painel Administrativo
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => openAuthModal("admin")}
                    className="transition-colors hover:text-[#F3DC94] cursor-pointer"
                  >
                    Acesso Administrativo
                  </button>
                )}
              </li>
            </ul>
          </div>

          {/* Quick Tools Access */}
          <div className="md:col-span-4">
            <h3 className="text-xs font-semibold text-[#E5C76B]">Acesso rápido às ferramentas</h3>
            <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#BFB4D6]">
              {MARKETING_TOOLS.map((tool) => (
                <li key={tool.id}>
                  <button
                    type="button"
                    onClick={() => onSelectToolAndScroll(tool.id)}
                    className="text-left transition-colors hover:text-[#F3DC94] cursor-pointer"
                  >
                    {tool.number}. {tool.shortName}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-4 text-xs text-[#81769C] sm:flex-row sm:items-center">
          <p>© {year} Samara IA Marketing. Todos os direitos reservados.</p>
          <p>Português do Brasil · Pagamentos via Mercado Pago</p>
        </div>
      </div>
    </footer>
  );
}
