import { useState } from "react";
import { Menu, X } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { useAuth } from "../context/AuthContext";

interface SiteHeaderProps {
  onFocusAssistant: () => void;
}

export function SiteHeader({ onFocusAssistant }: SiteHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, entitlement, openAuthModal } = useAuth();

  const navLinks = [
    { href: "#inicio", label: "Início" },
    { href: "#planos", label: "Planos" },
    { href: "#assistente", label: "Assistente IA" },
    { href: "#ferramentas", label: "Ferramentas" },
    user?.role === "admin"
      ? { href: "#admin", label: "Painel Admin" }
      : { href: "#minha-conta", label: "Área do Cliente" },
  ];

  const handlePrimaryAction = () => {
    setMobileOpen(false);
    if (!user) {
      openAuthModal("login");
      return;
    }
    if (entitlement?.hasAccess) {
      onFocusAssistant();
      return;
    }
    const planosEl = document.getElementById("planos");
    planosEl?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const primaryLabel = !user
    ? "Entrar / Criar conta"
    : entitlement?.isAdmin
      ? "Abrir Samara IA"
      : entitlement?.hasAccess
        ? "Abrir Samara IA"
        : "Contratar plano";

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#000000]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single brand wordmark */}
        <a
          href="#inicio"
          className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37] whitespace-nowrap shrink-0"
        >
          <BrandLogo compact />
        </a>

        {/* Zone 2: 5 clean single-line editorial navigation links */}
        <nav aria-label="Navegação principal" className="hidden lg:flex items-center gap-7">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-[#C8BEDC] transition-colors duration-150 hover:text-[#F3DC94] whitespace-nowrap shrink-0"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: 1 primary action + mobile drawer toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handlePrimaryAction}
            className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0B0714] transition-colors duration-150 hover:bg-[#E7CA6E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {primaryLabel}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={mobileOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-[#E6DEF5] transition-colors hover:border-[#D4AF37]/40 lg:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation panel */}
      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#060608] px-4 py-4 lg:hidden">
          <nav className="flex flex-col gap-1" aria-label="Navegação mobile">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#DDD4EE] transition-colors hover:bg-white/5 hover:text-[#F3DC94]"
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={handlePrimaryAction}
              className="mt-2 w-full rounded-lg bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#0B0714] transition-colors hover:bg-[#E7CA6E] cursor-pointer"
            >
              {primaryLabel}
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
