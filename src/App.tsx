import { useRef, useState } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { SiteHeader } from "./components/SiteHeader";
import { HeroSection } from "./components/HeroSection";
import { PricingSection } from "./components/PricingSection";
import { AssistantSection } from "./components/AssistantSection";
import { MarketingToolsSection } from "./components/MarketingToolsSection";
import { SpecialtiesSection } from "./components/SpecialtiesSection";
import { ClientAreaSection } from "./components/ClientAreaSection";
import { AdminDashboardSection } from "./components/AdminDashboardSection";
import { AboutSection } from "./components/AboutSection";
import { SiteFooter } from "./components/SiteFooter";
import { AuthModal } from "./components/AuthModal";

function MercadoPagoReturnBanner() {
  const { pendingReturn, user, openAuthModal, clearPendingReturn } = useAuth();
  if (!pendingReturn) return null;

  return (
    <div className="border-b border-[#D4AF37]/40 bg-[#120F07] px-4 py-3 text-xs text-[#F4E3AC]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 sm:px-2">
        <span>
          {pendingReturn.status === "approved"
            ? user
              ? "Retorno do Mercado Pago recebido! Estamos confirmando seu pagamento no servidor."
              : "Retorno do Mercado Pago recebido! Entre na sua conta para confirmar a liberação do seu plano."
            : pendingReturn.status === "failure"
              ? "O pagamento não foi concluído no Mercado Pago. Você pode tentar novamente quando desejar."
              : "Pagamento em processamento no Mercado Pago. Assim que aprovado, o acesso é liberado automaticamente."}
        </span>
        <div className="flex items-center gap-3">
          {!user && (
            <button
              type="button"
              onClick={() => openAuthModal("login")}
              className="rounded-md bg-[#D4AF37] px-3 py-1 font-semibold text-[#0A0710] hover:bg-[#E7CA6E] cursor-pointer"
            >
              Entrar na conta
            </button>
          )}
          <button
            type="button"
            onClick={clearPendingReturn}
            className="text-[#C9B77B] hover:text-white cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

function SamaraWebsiteContent() {
  const [activeToolId, setActiveToolId] = useState<string>("legendas");
  const [pendingPrompt, setPendingPrompt] = useState<{ id: number; text: string } | null>(null);
  const assistantInputRef = useRef<HTMLTextAreaElement | null>(null);

  const scrollToAssistant = () => {
    const el = document.getElementById("assistente");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    setTimeout(() => {
      assistantInputRef.current?.focus();
    }, 450);
  };

  const scrollToPlans = () => {
    const el = document.getElementById("planos");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const sendPromptToAssistant = (promptText: string) => {
    setPendingPrompt({ id: Date.now(), text: promptText });
    const el = document.getElementById("assistente");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const selectToolAndScroll = (toolId: string) => {
    setActiveToolId(toolId);
    const el = document.getElementById("ferramentas");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="min-h-screen bg-[#000000] text-[#F5F2FA]">
      <SiteHeader onFocusAssistant={scrollToAssistant} />
      <MercadoPagoReturnBanner />

      <main>
        <HeroSection onFocusAssistant={scrollToAssistant} />

        <PricingSection />

        <AssistantSection
          pendingPrompt={pendingPrompt}
          onPendingPromptConsumed={() => setPendingPrompt(null)}
          inputRef={assistantInputRef}
        />

        <MarketingToolsSection
          activeToolId={activeToolId}
          onSelectTool={setActiveToolId}
          onContinueInChat={sendPromptToAssistant}
        />

        <ClientAreaSection onGoToPlans={scrollToPlans} />

        <AdminDashboardSection />

        <SpecialtiesSection onAskSpecialty={sendPromptToAssistant} />

        <AboutSection onFocusAssistant={scrollToAssistant} />
      </main>

      <SiteFooter onSelectToolAndScroll={selectToolAndScroll} />
      <AuthModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SamaraWebsiteContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
