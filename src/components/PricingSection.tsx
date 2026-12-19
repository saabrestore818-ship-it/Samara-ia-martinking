import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { formatBRL, type PlanId } from "../config/monetization";
import { useAuth, type CheckoutSessionInfo } from "../context/AuthContext";

export function PricingSection() {
  const {
    user,
    entitlement,
    plans,
    mercadoPagoStatus,
    openAuthModal,
    startCheckout,
    syncPayment,
  } = useAuth();

  const [selectedPendingPlan, setSelectedPendingPlan] = useState<PlanId | null>(null);
  const [loadingPlanId, setLoadingPlanId] = useState<PlanId | null>(null);
  const [checkoutInfo, setCheckoutInfo] = useState<CheckoutSessionInfo | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const handleSelectPlan = async (planId: PlanId) => {
    setCheckoutError(null);
    setSyncNotice(null);

    if (!user) {
      setSelectedPendingPlan(planId);
      openAuthModal("register");
      return;
    }

    if (user.role === "admin") {
      setSyncNotice(
        "Você está conectado como Administrador — seu acesso completo à Samara IA Marketing é gratuito e permanente."
      );
      return;
    }

    setLoadingPlanId(planId);
    const res = await startCheckout(planId);
    setLoadingPlanId(null);

    if (!res.ok || !res.checkout) {
      setCheckoutError(res.error || "Não foi possível gerar o checkout do Mercado Pago.");
      return;
    }

    setCheckoutInfo(res.checkout);
  };

  // If user chose a plan before signing in, continue checkout right after authentication
  useEffect(() => {
    if (user && user.role === "customer" && selectedPendingPlan) {
      const planToStart = selectedPendingPlan;
      setSelectedPendingPlan(null);
      void handleSelectPlan(planToStart);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, selectedPendingPlan]);

  const handleVerifyPayment = async () => {
    if (!checkoutInfo || syncing) return;
    setSyncing(true);
    setCheckoutError(null);
    const res = await syncPayment({ orderId: checkoutInfo.orderId });
    setSyncing(false);

    if (!res.ok) {
      setCheckoutError(res.error || "Não foi possível verificar o pagamento.");
      return;
    }

    setSyncNotice(res.message || "Verificação concluída.");
    if (res.activated) {
      setCheckoutInfo(null);
    }
  };

  return (
    <section
      id="planos"
      className="border-b border-white/10 bg-[#000000] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-sm font-medium text-[#E5C76B]">
            Contratação de Planos · Pagamento Seguro via Mercado Pago
          </p>
          <h2 className="headline-balance mt-2 font-display text-3xl font-semibold tracking-tight text-[#FAF7FF] sm:text-4xl">
            Escolha o plano ideal e libere acesso completo à Samara IA Marketing.
          </h2>
          <p className="mt-4 text-base leading-[1.7] text-[#C8BEDC]">
            Pagamento único sem assinatura, sem surpresas e sem renovação automática. A contagem
            dos dias corridos só começa após a confirmação oficial do pagamento pelo Mercado Pago.
          </p>
        </div>

        {/* Active Mercado Pago Checkout Panel */}
        {checkoutInfo && (
          <div className="mt-8 rounded-2xl border border-[#D4AF37]/65 bg-[#0C0B10] p-6 sm:p-7">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
              <div>
                <p className="text-xs font-medium text-[#E5C76B]">
                  Checkout oficial do Mercado Pago gerado
                </p>
                <h3 className="mt-1 font-display text-2xl font-semibold text-white">
                  {checkoutInfo.planName} — {formatBRL(checkoutInfo.amountBRL)}
                </h3>
                <p className="mt-1.5 text-sm text-[#C8BEDC]">
                  Validade de {checkoutInfo.durationDays} dias corridos após aprovação · Pedido{" "}
                  <span className="font-mono text-xs text-[#E5C76B]">{checkoutInfo.orderId}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={checkoutInfo.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#0A0710] transition-colors hover:bg-[#E7CA6E] whitespace-nowrap shrink-0"
                >
                  <span>Pagar no Mercado Pago</span>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>

                <button
                  type="button"
                  onClick={() => void handleVerifyPayment()}
                  disabled={syncing}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#050507] px-4 py-3 text-xs font-medium text-[#EAE2F7] transition-colors hover:border-[#D4AF37]/55 hover:text-white disabled:opacity-55 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {syncing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4AF37]" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                  )}
                  <span>Já paguei — verificar liberação</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {checkoutError && (
          <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-red-400/35 bg-red-950/35 px-4 py-3.5 text-sm text-red-100">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
            <span>{checkoutError}</span>
          </div>
        )}

        {syncNotice && (
          <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-[#D4AF37]/40 bg-[#120F07] px-4 py-3.5 text-sm text-[#F3E2AA]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
            <span>{syncNotice}</span>
          </div>
        )}

        {/* Two Plans Grid */}
        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-2">
          {plans.map((plan) => {
            const isBusy = loadingPlanId === plan.id;
            const isFeatured = plan.featured;
            const dailyCost = formatBRL(plan.priceBRL / plan.durationDays);

            return (
              <article
                key={plan.id}
                className={`flex flex-col justify-between rounded-2xl border p-7 sm:p-9 ${
                  isFeatured
                    ? "border-[#D4AF37]/75 bg-[#0D0A14]"
                    : "border-white/12 bg-[#09090D]"
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#E5C76B]">
                      {isFeatured ? "Mais escolhido · Melhor custo por dia" : "Acesso inicial completo"}
                    </span>
                    <span className="text-[#A499BD] tabular-nums">
                      {plan.durationLabel} · {plan.paymentTypeLabel}
                    </span>
                  </div>

                  <h3 className="mt-3 font-display text-3xl font-semibold text-[#FAF7FF]">
                    {plan.name}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#C2B8D8]">
                    {plan.tagline}
                  </p>

                  <div className="mt-7 border-y border-white/10 py-6">
                    <div className="flex items-baseline gap-3">
                      <span className="font-display text-4xl font-semibold tracking-tight text-[#FAF7FF] tabular-nums sm:text-5xl">
                        {plan.priceFormatted}
                      </span>
                      <span className="text-sm text-[#B3A8CC]">
                        / {plan.durationLabel}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#9D92B8] tabular-nums">
                      {plan.paymentTypeLabel} · {plan.renewalPolicyLabel} · Equivale a {dailyCost}/dia
                    </p>
                  </div>

                  <ul className="mt-6 space-y-3">
                    {plan.benefits.map((benefit) => (
                      <li key={benefit} className="flex items-start gap-3 text-sm text-[#E0D8F0]">
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                          aria-hidden="true"
                        />
                        <span>{benefit}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-4">
                  <button
                    type="button"
                    disabled={Boolean(loadingPlanId)}
                    onClick={() => void handleSelectPlan(plan.id)}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-6 py-3.5 text-sm font-semibold transition-colors disabled:opacity-55 cursor-pointer ${
                      isFeatured
                        ? "bg-[#D4AF37] text-[#0A0710] hover:bg-[#E7CA6E]"
                        : "border border-[#D4AF37]/55 bg-[#120D1E] text-[#F5E4AE] hover:border-[#D4AF37] hover:bg-[#1B132E]"
                    }`}
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Conectando ao Mercado Pago...</span>
                      </>
                    ) : (
                      <span>
                        {entitlement?.hasAccess && !entitlement.isAdmin
                          ? `Renovar com ${plan.name}`
                          : `Contratar ${plan.name}`}
                      </span>
                    )}
                  </button>

                  <p className="mt-3 text-center text-xs text-[#8D83A6]">
                    Checkout oficial Mercado Pago (Pix, Cartão de Crédito e meios disponíveis)
                  </p>
                </div>
              </article>
            );
          })}
        </div>

        {/* Honest gateway readiness indicator for the site owner if env vars are pending */}
        {!mercadoPagoStatus.readyForProduction && (
          <div className="mt-8 rounded-xl border border-white/10 bg-[#08080C] p-5 text-xs leading-relaxed text-[#B6ABD0]">
            <p className="font-semibold text-[#E5C76B]">
              Configuração necessária para ativar cobranças reais em produção:
            </p>
            <p className="mt-1">
              Adicione suas credenciais oficiais{" "}
              <strong className="text-white">MERCADOPAGO_ACCESS_TOKEN</strong> e{" "}
              <strong className="text-white">MERCADOPAGO_WEBHOOK_SECRET</strong> em{" "}
              <strong className="text-white">Settings &gt; Secrets</strong> e cadastre o webhook no
              painel de desenvolvedores do Mercado Pago. Nenhum pagamento fictício ou simulado é
              utilizado.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
