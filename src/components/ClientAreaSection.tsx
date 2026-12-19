import { useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { formatBRL } from "../config/monetization";
import { useAuth } from "../context/AuthContext";

interface ClientAreaSectionProps {
  onGoToPlans: () => void;
}

function formatDateBR(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function translatePaymentStatus(status: string): string {
  switch (status) {
    case "approved":
      return "Pagamento aprovado";
    case "pending":
      return "Aguardando pagamento";
    case "rejected":
      return "Pagamento recusado";
    case "cancelled":
      return "Cancelado";
    case "admin_free":
      return "Acesso administrativo gratuito";
    default:
      return "Sem plano ativo";
  }
}

export function ClientAreaSection({ onGoToPlans }: ClientAreaSectionProps) {
  const {
    user,
    firebaseUid,
    entitlement,
    orders,
    savedGenerations,
    removeSavedGeneration,
    openAuthModal,
    logout,
    syncPayment,
    pendingReturn,
    clearPendingReturn,
  } = useAuth();

  const [verifying, setVerifying] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [copiedSavedId, setCopiedSavedId] = useState<string | null>(null);

  const handleSyncLatest = async () => {
    setVerifying(true);
    setStatusFeedback(null);
    const res = await syncPayment({
      orderId: pendingReturn?.ref,
      paymentId: pendingReturn?.paymentId,
    });
    setVerifying(false);
    setStatusFeedback(res.message || res.error || "Verificação concluída.");
    if (res.activated && pendingReturn) {
      clearPendingReturn();
    }
  };

  return (
    <section
      id="minha-conta"
      className="border-b border-white/10 bg-[#040406] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#E5C76B]">Área do Cliente</p>
            <h2 className="headline-balance mt-2 font-display text-3xl font-semibold tracking-tight text-[#FAF7FF] sm:text-4xl">
              Acompanhe seu plano, validade de acesso e histórico de compras.
            </h2>
          </div>

          {user && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-[#B3A8CC]">
                Conectado como <strong className="text-white">{user.email}</strong>
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#D6CDE8] transition-colors hover:border-[#D4AF37]/50 hover:text-white cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sair</span>
              </button>
            </div>
          )}
        </div>

        {!user ? (
          <div className="mt-10 rounded-2xl border border-white/10 bg-[#0B0B0F] p-8 sm:p-10">
            <h3 className="font-display text-2xl font-semibold text-white">
              Entre na sua conta para acompanhar seu plano
            </h3>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#C2B8D8]">
              Na Área do Cliente você visualiza o nome do plano contratado, valor pago, status da
              aprovação no Mercado Pago, datas de início e vencimento, dias restantes e todo o
              histórico de compras.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openAuthModal("login")}
                className="inline-flex items-center justify-center rounded-lg bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#0A0710] transition-colors hover:bg-[#E7CA6E] cursor-pointer"
              >
                Entrar na minha conta
              </button>
              <button
                type="button"
                onClick={() => openAuthModal("register")}
                className="inline-flex items-center justify-center rounded-lg border border-white/15 px-5 py-2.5 text-sm font-medium text-[#E5DDF5] transition-colors hover:border-[#D4AF37]/55 hover:text-white cursor-pointer"
              >
                Criar conta agora
              </button>
              <button
                type="button"
                onClick={() => openAuthModal("admin")}
                className="inline-flex items-center justify-center px-3 py-2.5 text-xs font-medium text-[#E5C76B] underline-offset-4 hover:underline cursor-pointer"
              >
                Acesso do Administrador
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-10 space-y-8">
            {/* Expiring soon / expired / admin / active alerts */}
            {entitlement?.status === "expiring_soon" && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#D4AF37]/60 bg-[#151106] px-5 py-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-[#FAF0CA]">
                      Seu plano está próximo do fim ({entitlement.daysRemaining}{" "}
                      {entitlement.daysRemaining === 1 ? "dia restante" : "dias restantes"})
                    </p>
                    <p className="mt-0.5 text-xs text-[#DFC989]">
                      Não fazemos cobranças automáticas. Caso queira continuar usando sem
                      interrupção, clique em RENOVAR MEU ACESSO.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onGoToPlans}
                  className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0A0710] hover:bg-[#E7CA6E] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  RENOVAR MEU ACESSO
                </button>
              </div>
            )}

            {entitlement?.status === "expired" && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-400/40 bg-red-950/35 px-5 py-4">
                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-red-300" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-red-100">
                      Seu acesso pago venceu em {formatDateBR(entitlement.expiresAt)}
                    </p>
                    <p className="mt-0.5 text-xs text-red-200/85">
                      O acesso à IA foi bloqueado automaticamente. Você pode comprar novamente
                      qualquer plano quando desejar.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onGoToPlans}
                  className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0A0710] hover:bg-[#E7CA6E] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  RENOVAR MEU ACESSO
                </button>
              </div>
            )}

            {entitlement?.isAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#D4AF37]/45 bg-[#100C18] px-5 py-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Acesso Administrativo Gratuito Ativo
                    </p>
                    <p className="mt-0.5 text-xs text-[#C7BDDD]">
                      Você possui acesso permanente sem necessidade de contratar planos e controle
                      total do Painel Administrativo abaixo.
                    </p>
                  </div>
                </div>
                <a
                  href="#admin"
                  className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0A0710] hover:bg-[#E7CA6E] whitespace-nowrap shrink-0"
                >
                  Ir para Painel Administrativo
                </a>
              </div>
            )}

            {/* Account Summary Grid */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
                <p className="text-xs text-[#9C91B8]">Nome do plano contratado</p>
                <p className="mt-2 font-display text-xl font-semibold text-white">
                  {entitlement?.planName || "Nenhum plano contratado"}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
                <p className="text-xs text-[#9C91B8]">Valor pago</p>
                <p className="mt-2 font-display text-xl font-semibold text-[#E5C76B] tabular-nums">
                  {entitlement?.isAdmin
                    ? "Gratuito (Admin)"
                    : entitlement?.amountPaid != null
                      ? formatBRL(entitlement.amountPaid)
                      : "—"}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
                <p className="text-xs text-[#9C91B8]">Status do pagamento</p>
                <p className="mt-2 flex items-center gap-2 text-base font-semibold text-white">
                  {entitlement?.hasAccess && (
                    <CheckCircle2 className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                  )}
                  <span>{translatePaymentStatus(entitlement?.paymentStatus || "none")}</span>
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
                <p className="text-xs text-[#9C91B8]">Data da contratação / início</p>
                <p className="mt-2 text-sm font-medium text-[#ECE5F8] tabular-nums">
                  {formatDateBR(entitlement?.startsAt || null)}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
                <p className="text-xs text-[#9C91B8]">Data de vencimento</p>
                <p className="mt-2 text-sm font-medium text-[#ECE5F8] tabular-nums">
                  {entitlement?.isAdmin
                    ? "Sem vencimento"
                    : formatDateBR(entitlement?.expiresAt || null)}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
                <p className="text-xs text-[#9C91B8]">Quantidade de dias restantes</p>
                <p className="mt-2 font-display text-2xl font-semibold text-[#FAF7FF] tabular-nums">
                  {entitlement?.isAdmin
                    ? "Ilimitado (Admin)"
                    : entitlement?.hasAccess
                      ? `${entitlement.daysRemaining} ${entitlement.daysRemaining === 1 ? "dia" : "dias"}`
                      : "0 dias"}
                </p>
              </div>
            </div>

            {/* Action Row */}
            {!entitlement?.isAdmin && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onGoToPlans}
                  className="inline-flex items-center justify-center rounded-lg bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#0A0710] transition-colors hover:bg-[#E7CA6E] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  RENOVAR MEU ACESSO
                </button>

                <button
                  type="button"
                  onClick={() => void handleSyncLatest()}
                  disabled={verifying}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#0B0B0F] px-4 py-3 text-xs font-medium text-[#E4DCF4] transition-colors hover:border-[#D4AF37]/55 hover:text-white disabled:opacity-55 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {verifying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4AF37]" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                  )}
                  <span>Verificar pagamento no Mercado Pago</span>
                </button>
              </div>
            )}

            {statusFeedback && (
              <p className="text-xs text-[#E5C76B]">{statusFeedback}</p>
            )}

            {/* Purchase History Table */}
            <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B0B0F]">
              <div className="border-b border-white/10 px-6 py-4">
                <h3 className="text-sm font-semibold text-white">Histórico de compras</h3>
                <p className="mt-0.5 text-xs text-[#9C91B8]">
                  Todas as contratações e renovações voluntárias registradas nesta conta
                </p>
              </div>

              {orders.length === 0 ? (
                <div className="px-6 py-10 text-sm text-[#9C91B8]">
                  Nenhuma compra registrada até o momento. Escolha um plano acima para iniciar.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-white/10 bg-[#050507] text-xs text-[#A398BC]">
                      <tr>
                        <th className="px-6 py-3 font-medium">Data</th>
                        <th className="px-6 py-3 font-medium">Plano</th>
                        <th className="px-6 py-3 font-medium">Valor</th>
                        <th className="px-6 py-3 font-medium">Status</th>
                        <th className="px-6 py-3 font-medium">Vencimento</th>
                        <th className="px-6 py-3 font-medium">ID Pagamento</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10 text-xs text-[#E0D8F0]">
                      {orders.map((order) => (
                        <tr key={order.id} className="hover:bg-white/[0.02]">
                          <td className="px-6 py-3.5 tabular-nums whitespace-nowrap">
                            {formatDateBR(order.created_at)}
                          </td>
                          <td className="px-6 py-3.5 font-medium text-white whitespace-nowrap">
                            {order.plan_name} ({order.duration_days}d)
                          </td>
                          <td className="px-6 py-3.5 tabular-nums text-[#E5C76B] whitespace-nowrap">
                            {formatBRL(order.amount_brl)}
                          </td>
                          <td className="px-6 py-3.5 whitespace-nowrap">
                            {translatePaymentStatus(order.status)}
                          </td>
                          <td className="px-6 py-3.5 tabular-nums whitespace-nowrap">
                            {formatDateBR(order.access_expires_at)}
                          </td>
                          <td className="px-6 py-3.5 font-mono text-[11px] text-[#A499BD] whitespace-nowrap">
                            {order.mp_payment_id || order.id}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Cloud Library (Firestore) */}
            {firebaseUid && (
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B0B0F]">
                <div className="flex items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Bookmark className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                      <span>Biblioteca Salva na Nuvem</span>
                    </h3>
                    <p className="mt-0.5 text-xs text-[#9C91B8]">
                      Legendas, anúncios, roteiros e campanhas salvos na sua conta Google
                    </p>
                  </div>
                  <span className="text-xs text-[#9C91B8] tabular-nums">
                    {savedGenerations.length}{" "}
                    {savedGenerations.length === 1 ? "item" : "itens"}
                  </span>
                </div>

                {savedGenerations.length === 0 ? (
                  <div className="px-6 py-8 text-sm text-[#9C91B8]">
                    Nenhum material salvo ainda. Gere conteúdos nas ferramentas acima e clique em{" "}
                    <strong className="font-medium text-[#E5C76B]">Salvar na nuvem</strong> para
                    manter seu acervo sincronizado.
                  </div>
                ) : (
                  <div className="divide-y divide-white/10">
                    {savedGenerations.map((item) => (
                      <div key={item.id} className="px-6 py-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-white">{item.toolTitle}</p>
                            <p className="mt-0.5 text-xs text-[#A398BC]">
                              {item.promptSummary} · {formatDateBR(item.createdAtIso)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(item.resultText);
                                  setCopiedSavedId(item.id);
                                  setTimeout(
                                    () =>
                                      setCopiedSavedId((curr) =>
                                        curr === item.id ? null : curr
                                      ),
                                    2000
                                  );
                                } catch {
                                  // Clipboard unavailable
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1 text-xs text-[#E0D8F0] hover:border-[#D4AF37]/50 hover:text-white cursor-pointer"
                            >
                              {copiedSavedId === item.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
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
                              onClick={() => void removeSavedGeneration(item.id)}
                              aria-label="Excluir material salvo"
                              className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs text-[#A398BC] hover:border-red-400/40 hover:text-red-200 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <p className="mt-2.5 line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-[#C7BDDD]">
                          {item.resultText}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
