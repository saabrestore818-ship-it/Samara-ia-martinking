import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { formatBRL } from "../config/monetization";
import { useAuth } from "../context/AuthContext";

interface AdminMetrics {
  totalClients: number;
  totalSales: number;
  totalRevenueBRL: number;
  testePlansSold: number;
  avancadoPlansSold: number;
  activeClients: number;
  expiredClients: number;
  transactions: Array<{
    id: string;
    customerName: string;
    customerEmail: string;
    planId: string;
    planName: string;
    amountBRL: number;
    durationDays: number;
    status: string;
    mpPaymentId: string | null;
    mpPaymentMethod: string | null;
    approvedAt: string | null;
    accessExpiresAt: string | null;
    createdAt: string;
  }>;
}

interface AdminDashboardResponse {
  metrics: AdminMetrics;
  mercadoPago: {
    accessTokenConfigured: boolean;
    webhookSecretConfigured: boolean;
    readyForProduction: boolean;
  };
  webhookUrl: string;
  adminEmail: string;
}

function formatDateTime(iso: string | null): string {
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

function statusLabel(status: string): string {
  switch (status) {
    case "approved":
      return "Aprovado";
    case "pending":
      return "Pendente";
    case "rejected":
      return "Recusado";
    case "cancelled":
      return "Cancelado";
    default:
      return status;
  }
}

export function AdminDashboardSection() {
  const { user, authFetch } = useAuth();
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!user || user.role !== "admin") return;
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch("/api/admin/dashboard");
      const json = (await res.json()) as AdminDashboardResponse & { error?: string };
      if (!res.ok || !json.metrics) {
        throw new Error(json.error || "Não foi possível carregar o painel administrativo.");
      }
      setData(json);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Erro ao buscar dados administrativos."
      );
    } finally {
      setLoading(false);
    }
  }, [user, authFetch]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (!user || user.role !== "admin") {
    return null;
  }

  const metrics = data?.metrics;
  const filteredTransactions = (metrics?.transactions || []).filter((tx) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      tx.customerName.toLowerCase().includes(q) ||
      tx.customerEmail.toLowerCase().includes(q) ||
      tx.planName.toLowerCase().includes(q) ||
      tx.id.toLowerCase().includes(q) ||
      (tx.mpPaymentId || "").toLowerCase().includes(q)
    );
  });

  const handleCopyWebhook = async () => {
    if (!data?.webhookUrl) return;
    try {
      await navigator.clipboard.writeText(data.webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <section
      id="admin"
      className="border-b border-white/10 bg-[#000000] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#E5C76B]">
              Painel Administrativo · Acesso Exclusivo
            </p>
            <h2 className="headline-balance mt-2 font-display text-3xl font-semibold tracking-tight text-[#FAF7FF] sm:text-4xl">
              Gestão de vendas, clientes e pagamentos Mercado Pago.
            </h2>
          </div>

          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#0B0B0F] px-4 py-2.5 text-xs font-medium text-[#EAE2F7] transition-colors hover:border-[#D4AF37]/55 hover:text-white disabled:opacity-55 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4AF37]" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
            )}
            <span>Atualizar métricas</span>
          </button>
        </div>

        {error && (
          <div className="mt-6 flex items-center gap-2 rounded-xl border border-red-400/35 bg-red-950/35 px-4 py-3 text-sm text-red-100">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Mercado Pago Integration Status & Webhook URL */}
        {data && (
          <div className="mt-8 rounded-xl border border-white/10 bg-[#0B0B0F] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ShieldCheck className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                  <span>Status da integração real com Mercado Pago</span>
                </div>
                <p className="mt-2 text-xs text-[#C2B8D8]">
                  Access Token:{" "}
                  <strong className="text-white">
                    {data.mercadoPago.accessTokenConfigured ? "Configurado" : "Pendente"}
                  </strong>{" "}
                  · Webhook Secret:{" "}
                  <strong className="text-white">
                    {data.mercadoPago.webhookSecretConfigured ? "Configurado" : "Pendente"}
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded-lg border border-white/10 bg-[#040406] px-3 py-2 text-xs text-[#E5C76B]">
                  {data.webhookUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyWebhook()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#040406] px-3 py-2 text-xs font-medium text-[#E5DDF5] hover:border-[#D4AF37]/50 hover:text-white cursor-pointer"
                >
                  {copiedWebhook ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copiar URL do Webhook</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 7 Required Admin Metrics Cards */}
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
            <p className="text-xs text-[#9C91B8]">Total de clientes</p>
            <p className="mt-2 font-display text-3xl font-semibold text-white tabular-nums">
              {metrics?.totalClients ?? 0}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
            <p className="text-xs text-[#9C91B8]">Total de vendas aprovadas</p>
            <p className="mt-2 font-display text-3xl font-semibold text-white tabular-nums">
              {metrics?.totalSales ?? 0}
            </p>
          </div>

          <div className="rounded-xl border border-[#D4AF37]/40 bg-[#0E0B14] p-5 sm:col-span-2">
            <p className="text-xs text-[#E5C76B]">Valores recebidos</p>
            <p className="mt-2 font-display text-3xl font-semibold text-[#F4DE9A] tabular-nums">
              {formatBRL(metrics?.totalRevenueBRL ?? 0)}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
            <p className="text-xs text-[#9C91B8]">Planos Teste vendidos</p>
            <p className="mt-2 font-display text-3xl font-semibold text-white tabular-nums">
              {metrics?.testePlansSold ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-[#8E84A8]">R$ 59,99 · 7 dias</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
            <p className="text-xs text-[#9C91B8]">Planos Avançado vendidos</p>
            <p className="mt-2 font-display text-3xl font-semibold text-white tabular-nums">
              {metrics?.avancadoPlansSold ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-[#8E84A8]">R$ 299,99 · 25 dias</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
            <p className="text-xs text-[#9C91B8]">Clientes ativos</p>
            <p className="mt-2 font-display text-3xl font-semibold text-[#E5C76B] tabular-nums">
              {metrics?.activeClients ?? 0}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5">
            <p className="text-xs text-[#9C91B8]">Clientes com acesso expirado</p>
            <p className="mt-2 font-display text-3xl font-semibold text-white tabular-nums">
              {metrics?.expiredClients ?? 0}
            </p>
          </div>
        </div>

        {/* Full Transaction History */}
        <div className="mt-8 overflow-hidden rounded-xl border border-white/10 bg-[#0B0B0F]">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Histórico de transações</h3>
              <p className="mt-0.5 text-xs text-[#9C91B8]">
                Registro completo de pedidos criados e pagamentos confirmados via Mercado Pago
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8E84A8]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar cliente, e-mail ou ID..."
                className="w-full rounded-lg border border-white/15 bg-[#040406] py-2 pr-3 pl-9 text-xs text-white placeholder:text-[#7D7690] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="px-6 py-10 text-sm text-[#9C91B8]">
              Nenhuma transação encontrada até o momento.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 bg-[#050507] text-[#A499BD]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Data</th>
                    <th className="px-5 py-3 font-medium">Cliente</th>
                    <th className="px-5 py-3 font-medium">Plano</th>
                    <th className="px-5 py-3 font-medium">Valor</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium">Vencimento</th>
                    <th className="px-5 py-3 font-medium">ID Mercado Pago</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 text-[#E2DAF2]">
                  {filteredTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-3.5 tabular-nums whitespace-nowrap">
                        {formatDateTime(tx.createdAt)}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="block font-medium text-white">{tx.customerName}</span>
                        <span className="text-[11px] text-[#9C91B8]">{tx.customerEmail}</span>
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {tx.planName} ({tx.durationDays}d)
                      </td>
                      <td className="px-5 py-3.5 font-medium tabular-nums text-[#E5C76B] whitespace-nowrap">
                        {formatBRL(tx.amountBRL)}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">{statusLabel(tx.status)}</td>
                      <td className="px-5 py-3.5 tabular-nums whitespace-nowrap">
                        {formatDateTime(tx.accessExpiresAt)}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-[11px] text-[#A499BD] whitespace-nowrap">
                        {tx.mpPaymentId || tx.id}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
