export type PlanId = "teste" | "avancado";

export interface CommercialPlan {
  id: PlanId;
  name: string;
  tagline: string;
  priceBRL: number;
  priceFormatted: string;
  durationDays: number;
  durationLabel: string;
  paymentTypeLabel: string;
  renewalPolicyLabel: string;
  featured: boolean;
  benefits: string[];
}

export const COMMERCIAL_PLANS: CommercialPlan[] = [
  {
    id: "teste",
    name: "Plano Teste",
    tagline: "Ideal para experimentar todo o potencial estratégico da Samara IA no seu negócio.",
    priceBRL: 59.99,
    priceFormatted: "R$ 59,99",
    durationDays: 7,
    durationLabel: "7 dias corridos",
    paymentTypeLabel: "Pagamento único",
    renewalPolicyLabel: "Sem renovação automática",
    featured: false,
    benefits: [
      "Acesso completo à assistente Samara IA em português brasileiro",
      "Conversas contínuas por texto, gravação de microfone e envio de áudio",
      "Respostas com geração de voz natural em PT-BR e download em WAV",
      "Uso liberado das 10 ferramentas de marketing, vendas e conteúdo",
      "Contagem iniciada somente após aprovação do pagamento",
      "Sem cobranças recorrentes ou renovação automática",
    ],
  },
  {
    id: "avancado",
    name: "Plano Avançado",
    tagline: "Mais tempo e melhor custo-benefício para planejar campanhas e escalar suas vendas.",
    priceBRL: 299.99,
    priceFormatted: "R$ 299,99",
    durationDays: 25,
    durationLabel: "25 dias corridos",
    paymentTypeLabel: "Pagamento único",
    renewalPolicyLabel: "Sem renovação automática",
    featured: true,
    benefits: [
      "25 dias corridos de acesso integral a toda a plataforma Samara IA",
      "Assistente virtual completa com memória de contexto, áudio e voz PT-BR",
      "Todas as 10 ferramentas profissionais de anúncios, roteiros e vendas",
      "Painel do cliente com acompanhamento de validade e histórico de compras",
      "Contagem iniciada apenas após pagamento aprovado no Mercado Pago",
      "Renovação 100% voluntária — nenhuma cobrança sem sua autorização",
    ],
  },
];

export const PLAN_MAP: Record<PlanId, CommercialPlan> = {
  teste: COMMERCIAL_PLANS[0],
  avancado: COMMERCIAL_PLANS[1],
};

export function isValidPlanId(value: unknown): value is PlanId {
  return value === "teste" || value === "avancado";
}

export function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}
