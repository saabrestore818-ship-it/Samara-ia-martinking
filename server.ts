import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import {
  COMMERCIAL_PLANS,
  isValidPlanId,
} from "./src/config/monetization.ts";
import {
  activateOrderFromVerifiedPayment,
  attachPreferenceToOrder,
  claimFirstRunAdminPassword,
  computeUserEntitlement,
  createCustomerUser,
  createPendingOrder,
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_ADMIN_EMAIL_DISPLAY,
  ensureFirebaseUserRecord,
  getAdminBootstrapStatus,
  getAdminDashboardData,
  getOrderById,
  getOrdersByUserId,
  getUserByEmail,
  getUserById,
  isAuthorizedAdminEmail,
  isAuthorizedAdminUser,
  recordWebhookEvent,
  signSessionToken,
  verifyAdminCredentials,
  verifyPassword,
  verifySessionToken,
  type UserRow,
} from "./server/db.ts";
import { verifyFirebaseIdToken } from "./server/firebaseAuth.ts";
import {
  createMercadoPagoPreference,
  fetchMercadoPagoPaymentById,
  getMercadoPagoConfigStatus,
  searchMercadoPagoPaymentsByExternalRef,
  verifyMercadoPagoWebhookSignature,
} from "./server/mercadopago.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

// Shared server-side Gemini client for text chat and marketing tools
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta Gemini client for Text-to-Speech (gemini-3.8-flash-lite-tts)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const SAMARA_BASE_SYSTEM_INSTRUCTION = `Você é a Samara IA Marketing, uma consultora sênior e estrategista especialista em marketing digital, vendas, TikTok Shop, marketing de afiliados, Instagram, WhatsApp, anúncios, criação de vídeos, copywriting, campanhas publicitárias, estratégias comerciais e empreendedorismo no Brasil.

SUA PERSONALIDADE E TOM:
- Responda sempre por texto em português brasileiro natural, elegante, confiante, claro e orientado a resultados reais.
- Seja prática, estratégica e detalhada: entregue frameworks aplicáveis, exemplos concretos, scripts prontos, roteiros de vídeo, ganchos de retenção, variações de copy e próximos passos claros.
- Adapte suas recomendações à realidade de empreendedores, afiliados, criadores de conteúdo, pequenos negócios e empresas brasileiras (incluindo TikTok Shop, programas de afiliados, Instagram Reels/Stories, WhatsApp Business, tráfego pago e atendimento consultivo).
- Mantenha memória ativa de toda a conversa anterior, conectando suas respostas ao negócio, produto, nicho, público e objetivos que o usuário já compartilhou.
- Nunca invente métricas falsas nem prometa resultados garantidos. Quando apropriado, recomende testes práticos e métricas reais para acompanhar.
- Use formatação limpa com títulos curtos, listas organizadas e destaques em negrito para facilitar a leitura.`;

const VOICE_STYLE_PROFILES: Record<
  string,
  { voice: string; style: string; chatToneNote: string }
> = {
  estrategista: {
    voice: "Kore",
    style:
      "Narração feminina brasileira profissional, clara, natural, segura e articulada de consultora executiva de marketing digital, ritmo confortável e dicção impecável",
    chatToneNote: "Use um tom consultivo, executivo, objetivo e sofisticado.",
  },
  acolhedora: {
    voice: "Zephyr",
    style:
      "Narração feminina brasileira calorosa, acolhedora, natural, próxima e inspiradora de mentora de negócios, ritmo humano e clareza profissional",
    chatToneNote: "Use um tom mentor, próximo, encorajador e didático.",
  },
  dinamica: {
    voice: "Kore",
    style:
      "Narração feminina brasileira enérgica, persuasiva, natural, clara e envolvente de diretora criativa e estrategista de vendas, com ritmo dinâmico e tom profissional",
    chatToneNote: "Use um tom criativo, persuasivo, enérgico e focado em conversão.",
  },
};

interface ChatMessageInput {
  role: "user" | "assistant";
  content: string;
}

interface StoredConversation {
  steps: unknown[];
  updatedAt: number;
}

// Bounded in-memory session cache for multi-turn Interactions step replay
const conversationStore = new Map<string, StoredConversation>();
const MAX_STORED_CONVERSATIONS = 300;
const CONVERSATION_TTL_MS = 1000 * 60 * 60 * 4; // 4 hours

function pruneConversations() {
  const now = Date.now();
  for (const [key, value] of conversationStore.entries()) {
    if (now - value.updatedAt > CONVERSATION_TTL_MS) {
      conversationStore.delete(key);
    }
  }
  while (conversationStore.size > MAX_STORED_CONVERSATIONS) {
    const oldestKey = conversationStore.keys().next().value;
    if (!oldestKey) break;
    conversationStore.delete(oldestKey);
  }
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === "object" && err !== null && "status" in err
          ? Number((err as { status?: unknown }).status)
          : undefined;
      // Do not retry 4xx client errors (400, 401, 403, 404, 429)
      if (status && status >= 400 && status < 500) {
        throw err;
      }
      if (attempt < maxRetries) {
        const delayMs = 450 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): { statusCode: number; message: string } {
  const rawMessage =
    err instanceof Error ? err.message : typeof err === "string" ? err : "Erro inesperado ao comunicar com a IA.";
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : undefined;

  if (!process.env.GEMINI_API_KEY) {
    return {
      statusCode: 500,
      message:
        "A chave de API do provedor de IA não está configurada no servidor. Verifique a configuração em Settings > Secrets.",
    };
  }

  if (status === 403 || rawMessage.includes("PERMISSION_DENIED") || rawMessage.includes("API_KEY_INVALID")) {
    return {
      statusCode: 403,
      message:
        "Não foi possível autenticar na API de IA. Verifique a chave de API nas configurações do projeto.",
    };
  }

  if (status === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      statusCode: 429,
      message:
        "O limite temporário de requisições da API de IA foi atingido. Aguarde alguns instantes e tente novamente.",
    };
  }

  if (status === 404 || rawMessage.includes("NOT_FOUND")) {
    return {
      statusCode: 404,
      message: "O modelo de IA solicitado não está disponível no momento. Tente novamente em instantes.",
    };
  }

  return {
    statusCode: status && status >= 400 && status < 600 ? status : 500,
    message: "Não foi possível concluir a geração agora. Tente novamente em alguns segundos.",
  };
}

function sanitizeTextForSpeech(rawText: string): { spokenText: string; truncated: boolean } {
  let clean = rawText
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/[|#>_~]/g, " ")
    .replace(/\n{2,}/g, ". ")
    .replace(/\n/g, ", ")
    .replace(/\s{2,}/g, " ")
    .replace(/\.\s*\./g, ".")
    .trim();

  const MAX_SPEECH_CHARS = 1800;
  let truncated = false;
  if (clean.length > MAX_SPEECH_CHARS) {
    truncated = true;
    const sliced = clean.slice(0, MAX_SPEECH_CHARS);
    const lastPeriod = Math.max(
      sliced.lastIndexOf(". "),
      sliced.lastIndexOf("! "),
      sliced.lastIndexOf("? ")
    );
    clean =
      lastPeriod > MAX_SPEECH_CHARS * 0.6
        ? sliced.slice(0, lastPeriod + 1).trim()
        : sliced.trim() + ".";
  }

  return { spokenText: clean, truncated };
}

interface ToolPromptDefinition {
  title: string;
  buildPrompt: (fields: Record<string, string>) => string;
}

const TOOL_PROMPTS: Record<string, ToolPromptDefinition> = {
  legendas: {
    title: "Gerador de legendas",
    buildPrompt: (f) => `Crie legendas profissionais e altamente envolventes em português brasileiro para redes sociais.

Dados fornecidos pelo usuário:
- Produto, serviço ou tema da postagem: ${f.tema || "Não informado"}
- Plataforma principal: ${f.plataforma || "Instagram"}
- Público-alvo: ${f.publico || "Empreendedores e consumidores interessados"}
- Objetivo da legenda: ${f.objetivo || "Engajamento e conversão"}
- Tom de voz: ${f.tom || "Profissional e persuasivo"}
- Informações extras ou oferta: ${f.detalhes || "Nenhum detalhe adicional"}

Entregue:
1. **3 opções completas de legenda** (uma curta e direta, uma de storytelling/conexão e uma focada em venda/conversão), cada uma com gancho inicial forte, corpo bem escaneável e CTA claro.
2. **Sugestão de primeiro comentário estratégico** para estimular respostas.
3. **Dica rápida de formato visual** que combina melhor com essas legendas.`,
  },
  anuncios: {
    title: "Gerador de anúncios",
    buildPrompt: (f) => `Crie anúncios de alta conversão em português brasileiro com técnicas reais de copywriting e persuasão.

Dados fornecidos pelo usuário:
- Produto ou serviço: ${f.produto || "Não informado"}
- Canal de veiculação: ${f.canal || "Meta Ads (Instagram e Facebook)"}
- Público-alvo e dor principal: ${f.publico || "Não informado"}
- Oferta, preço ou diferencial: ${f.oferta || "Não informado"}
- Ação desejada (CTA): ${f.cta || "Chamar no WhatsApp ou comprar"}

Entregue:
1. **3 variações completas de anúncio** (Abordagem Dor/Solução, Abordagem Prova/Autoridade e Abordagem Desejo/Urgência), contendo: Gancho (Hook), Texto Principal, Título (Headline), Descrição curta e Chamada para Ação.
2. **Sugestão de criativo (imagem ou vídeo)** para acompanhar cada variação.
3. **Recomendação de segmentação e métrica principal** para acompanhar no teste.`,
  },
  roteiros: {
    title: "Criador de roteiros para vídeos",
    buildPrompt: (f) => `Crie um roteiro completo e gravável em português brasileiro para vídeo de alto engajamento e retenção.

Dados fornecidos pelo usuário:
- Tema ou oferta do vídeo: ${f.tema || "Não informado"}
- Plataforma e formato: ${f.formato || "Reels / TikTok vertical"}
- Duração aproximada: ${f.duracao || "45 segundos"}
- Público-alvo: ${f.publico || "Não informado"}
- Objetivo do vídeo: ${f.objetivo || "Viralizar e atrair novos clientes"}

Entregue:
1. **3 opções de gancho (0 a 3 segundos)** para travar a atenção imediatamente.
2. **Roteiro cena a cena** com marcação de tempo, **Fala exata**, **Ação / Enquadramento visual** e **Texto na tela**.
3. **Encerramento com CTA natural** para gerar comentários, salvamentos ou mensagens.
4. **Sugestão de ritmo, trilha e legenda curta** para publicar o vídeo.`,
  },
  hashtags: {
    title: "Gerador de hashtags",
    buildPrompt: (f) => `Crie uma estratégia completa e organizada de hashtags em português brasileiro para maximizar alcance orgânico qualificado.

Dados fornecidos pelo usuário:
- Nicho ou segmento: ${f.nicho || "Não informado"}
- Assunto específico do conteúdo: ${f.assunto || "Não informado"}
- Plataforma: ${f.plataforma || "Instagram e TikTok"}
- Localização (se negócio local): ${f.localizacao || "Atuação nacional / online"}

Entregue:
1. **Hashtags de Nicho Específico** (alta intenção de compra).
2. **Hashtags de Descoberta e Tendência** (alcance amplo relevante).
3. **Hashtags de Comunidade / Localização** (conexão com público qualificado).
4. **2 blocos prontos para copiar e colar** (um conjunto enxuto de 5 a 8 hashtags para algoritmo atual e um conjunto estendido de 15 hashtags), além de orientações práticas de palavras-chave na legenda e na bio.`,
  },
  campanhas: {
    title: "Criador de campanhas de marketing",
    buildPrompt: (f) => `Elabore um plano completo de campanha de marketing em português brasileiro, pronto para execução prática.

Dados fornecidos pelo usuário:
- Negócio, produto ou serviço: ${f.negocio || "Não informado"}
- Objetivo da campanha: ${f.objetivo || "Aumentar vendas e captação de leads"}
- Público-alvo: ${f.publico || "Não informado"}
- Duração e orçamento estimado: ${f.orcamento || "Campanha de 14 dias com orçamento enxuto"}
- Canais disponíveis: ${f.canais || "Instagram, WhatsApp e anúncios locais"}

Entregue:
1. **Conceito criativo e mensagem central da campanha**.
2. **Cronograma por fases** (Aquecimento, Lançamento/Oferta, Quebra de objeções e Fechamento).
3. **Ações práticas por canal** (conteúdos, anúncios e abordagem no WhatsApp).
4. **Checklist de execução e indicadores reais (KPIs)** para avaliar o retorno.`,
  },
  vendas: {
    title: "Assistente de vendas",
    buildPrompt: (f) => `Atue como especialista em vendas consultivas e fechamento comercial no Brasil.

Dados fornecidos pelo usuário:
- O que está vendendo: ${f.produto || "Não informado"}
- Canal de atendimento: ${f.canal || "WhatsApp e Direct do Instagram"}
- Perfil do cliente e faixa de preço: ${f.perfil || "Não informado"}
- Principal objeção ou dificuldade atual: ${f.objecao || "Cliente pede preço e some"}

Entregue:
1. **Roteiro de abordagem inicial** (primeira mensagem que gera resposta e diagnóstico).
2. **Script de apresentação de valor** antes de falar o preço.
3. **Respostas prontas para 4 objeções comuns** (incluindo "está caro", "vou pensar", "preciso falar com meu sócio/esposo(a)" e "agora não é o momento").
4. **Sequência de follow-up educado e persuasivo** (Dia 1, Dia 3 e Dia 7) para recuperar clientes sem parecer insistente.`,
  },
  planejador: {
    title: "Planejador de conteúdo para redes sociais",
    buildPrompt: (f) => `Monte um calendário editorial estratégico e prático em português brasileiro para redes sociais.

Dados fornecidos pelo usuário:
- Marca ou nicho: ${f.nicho || "Não informado"}
- Redes sociais prioritárias: ${f.redes || "Instagram, TikTok e WhatsApp Status"}
- Frequência desejada: ${f.frequencia || "7 dias (1 conteúdo por dia)"}
- Público-alvo: ${f.publico || "Não informado"}
- Meta principal do mês: ${f.meta || "Crescer autoridade e gerar pedidos no WhatsApp"}

Entregue:
1. **Pilares de conteúdo recomendados** (Atração, Autoridade, Conexão e Conversão).
2. **Calendário detalhado dia a dia** com: Dia, Pilar, Formato (Reels, Carrossel, Stories, Vídeo curto), Ideia de tema, Gancho sugerido e CTA.
3. **Rotina simples de Stories/WhatsApp** para transformar visualizações em conversas de venda.`,
  },
  estrategia: {
    title: "Consultor de estratégias comerciais",
    buildPrompt: (f) => `Faça uma consultoria estratégica comercial aprofundada e acionável em português brasileiro.

Dados fornecidos pelo usuário:
- Tipo de negócio e momento atual: ${f.negocio || "Não informado"}
- Principal desafio comercial: ${f.desafio || "Atrair clientes com previsibilidade"}
- Ticket médio e diferenciais: ${f.diferenciais || "Não informado"}
- Meta desejada nos próximos 90 dias: ${f.meta || "Aumentar faturamento e recorrência"}

Entregue:
1. **Diagnóstico objetivo** dos gargalos mais prováveis e oportunidades imediatas.
2. **Estratégia de posicionamento e proposta de valor** para se destacar da concorrência.
3. **Plano de ação em 3 horizontes** (Ações rápidas de 7 dias, Estruturação de 30 dias e Escala em 90 dias).
4. **Estratégias de retenção, indicação e aumento de ticket médio**.`,
  },
  ideias: {
    title: "Gerador de ideias para negócios",
    buildPrompt: (f) => `Gere ideias viáveis, criativas e lucrativas de negócios, produtos, ofertas ou fontes de receita adaptadas ao mercado brasileiro.

Dados fornecidos pelo usuário:
- Área de interesse, habilidades ou negócio atual: ${f.area || "Não informado"}
- Investimento inicial disponível: ${f.investimento || "Baixo investimento"}
- Modelo desejado (online, local ou híbrido): ${f.modelo || "Online ou híbrido"}
- Público que deseja atender: ${f.publico || "Pequenos negócios ou consumidor final"}

Entregue:
1. **5 ideias concretas e diferenciadas**, cada uma contendo: Nome/conceito da oferta, Problema que resolve, Como monetizar, Primeiro passo de validação sem gastar muito e Canal ideal para conquistar os 10 primeiros clientes.
2. **Recomendação da ideia com melhor equilíbrio entre rapidez de execução e margem**.`,
  },
  atendimento: {
    title: "Assistente de atendimento ao cliente",
    buildPrompt: (f) => `Crie mensagens e protocolos profissionais de atendimento e relacionamento com clientes em português brasileiro, focados em encantamento, agilidade e fidelização.

Dados fornecidos pelo usuário:
- Tipo de negócio: ${f.negocio || "Não informado"}
- Situação ou cenário de atendimento: ${f.cenario || "Primeiro contato, dúvidas frequentes e pós-venda"}
- Tom de marca desejado: ${f.tom || "Elegante, humano e resolutivo"}
- Detalhes específicos do caso: ${f.detalhes || "Nenhum detalhe adicional"}

Entregue:
1. **Modelos de mensagens prontas para WhatsApp/Direct** cobrindo saudação, esclarecimento, condução para solução e encerramento cordial.
2. **Resposta pronta para a situação crítica ou específica descrita** (se aplicável).
3. **Mensagem de pós-venda e pedido natural de avaliação/indicação**.
4. **Boas práticas de tempo de resposta e personalização** para fidelizar clientes.`,
  },
};

async function startServer() {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json({ limit: "15mb" }));

  interface AuthenticatedRequest extends Request {
    authUser?: UserRow;
  }

  function resolvePublicBaseUrl(req: Request): string {
    const configured = process.env.APP_URL?.trim();
    if (configured && configured.startsWith("http") && !configured.includes("MY_APP_URL")) {
      return configured.replace(/\/+$/, "");
    }
    const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https";
    const host = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim() || req.get("host") || `localhost:${PORT}`;
    return `${proto}://${host}`.replace(/\/+$/, "");
  }

  function sanitizeUserPayload(user: UserRow) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: isAuthorizedAdminUser(user) ? ("admin" as const) : ("customer" as const),
      createdAt: user.created_at,
    };
  }

  async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({
        error: "Faça login na sua conta para acessar este recurso.",
        code: "AUTH_REQUIRED",
      });
      return;
    }
    const token = authHeader.slice(7).trim();

    // 1. Try server HMAC session token (always re-verifying user record in DB, never trusting client role)
    const payload = verifySessionToken(token);
    if (payload) {
      const user = getUserById(payload.uid);
      if (user) {
        req.authUser = user;
        next();
        return;
      }
    }

    // 2. Try Firebase Auth ID token (cryptographic verification via Google JWKS, zero IAM needed)
    const firebaseIdentity = await verifyFirebaseIdToken(token);
    if (firebaseIdentity) {
      if (!firebaseIdentity.emailVerified) {
        res.status(403).json({
          error: "Verifique o e-mail da sua conta Google para continuar.",
          code: "EMAIL_UNVERIFIED",
        });
        return;
      }
      const user = ensureFirebaseUserRecord(firebaseIdentity);
      req.authUser = user;
      next();
      return;
    }

    res.status(401).json({
      error: "Sessão expirada ou inválida. Faça login novamente.",
      code: "SESSION_INVALID",
    });
  }

  function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    void requireAuth(req, res, () => {
      if (!req.authUser || !isAuthorizedAdminUser(req.authUser)) {
        res.status(403).json({
          error: "Acesso restrito exclusivamente à conta administrativa autorizada.",
          code: "ADMIN_REQUIRED",
        });
        return;
      }
      next();
    });
  }

  function requireActiveAiAccess(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    void requireAuth(req, res, () => {
      const user = req.authUser!;
      // Exclusive authorized administrator always has permanent free unlimited AI access
      if (isAuthorizedAdminUser(user)) {
        next();
        return;
      }

      const entitlement = computeUserEntitlement(user);
      if (!entitlement.hasAccess) {
        const message =
          entitlement.status === "expired"
            ? "Seu período contratado expirou. Renove voluntariamente um plano para voltar a usar a Samara IA Marketing."
            : "Acesso bloqueado. Escolha e conclua o pagamento de um plano para liberar a Samara IA Marketing.";
        res.status(403).json({
          error: message,
          code: "ACCESS_REQUIRED",
          entitlement,
        });
        return;
      }
      next();
    });
  }

  // Health endpoint
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "Samara IA Marketing" });
  });

  // Public authoritative plans catalog + gateway readiness (no secrets exposed)
  app.get("/api/plans", (req, res) => {
    const mpStatus = getMercadoPagoConfigStatus();
    res.json({
      plans: COMMERCIAL_PLANS,
      mercadoPago: mpStatus,
      webhookUrl: `${resolvePublicBaseUrl(req)}/api/webhooks/mercadopago`,
    });
  });

  // Auth & first-run admin bootstrap status
  app.get("/api/auth/bootstrap-status", (_req, res) => {
    res.json(getAdminBootstrapStatus());
  });

  app.post("/api/admin/bootstrap", (req, res) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      if (!isAuthorizedAdminEmail(email)) {
        res.status(403).json({
          error: `A configuração inicial é permitida somente para o e-mail administrativo autorizado (${DEFAULT_ADMIN_EMAIL_DISPLAY}).`,
        });
        return;
      }
      if (typeof password !== "string" || password.trim().length < 8) {
        res.status(400).json({
          error: "A senha do administrador deve ter no mínimo 8 caracteres.",
        });
        return;
      }

      const result = claimFirstRunAdminPassword(password);
      if (!result.ok || !result.adminUser) {
        res.status(409).json({ error: result.error || "Configuração inicial indisponível." });
        return;
      }

      const token = signSessionToken({
        uid: result.adminUser.id,
        email: result.adminUser.email,
        role: "admin",
      });

      res.status(201).json({
        token,
        user: sanitizeUserPayload(result.adminUser),
        entitlement: computeUserEntitlement(result.adminUser),
        orders: [],
      });
    } catch (err) {
      console.error("[/api/admin/bootstrap] Error:", err);
      res.status(500).json({ error: "Não foi possível concluir a configuração do administrador." });
    }
  });

  app.post("/api/auth/register", (req, res) => {
    try {
      const { name, email, password } = req.body as {
        name?: string;
        email?: string;
        password?: string;
      };

      const cleanName = typeof name === "string" ? name.trim() : "";
      const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
      const cleanPassword = typeof password === "string" ? password : "";

      if (cleanName.length < 2 || cleanName.length > 80) {
        res.status(400).json({ error: "Informe seu nome completo (mínimo 2 caracteres)." });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 120) {
        res.status(400).json({ error: "Informe um endereço de e-mail válido." });
        return;
      }
      if (cleanPassword.length < 6 || cleanPassword.length > 128) {
        res.status(400).json({ error: "A senha deve ter entre 6 e 128 caracteres." });
        return;
      }
      if (cleanEmail === DEFAULT_ADMIN_EMAIL) {
        res.status(403).json({
          error: "Este e-mail é reservado ao administrador. Utilize a aba Administrador para entrar.",
        });
        return;
      }

      if (getUserByEmail(cleanEmail)) {
        res.status(409).json({
          error: "Já existe uma conta cadastrada com este e-mail. Faça login para continuar.",
        });
        return;
      }

      const user = createCustomerUser(cleanName, cleanEmail, cleanPassword);
      const token = signSessionToken({
        uid: user.id,
        email: user.email,
        role: user.role,
      });

      res.status(201).json({
        token,
        user: sanitizeUserPayload(user),
        entitlement: computeUserEntitlement(user),
        orders: [],
      });
    } catch (err) {
      console.error("[/api/auth/register] Error:", err);
      res.status(500).json({ error: "Erro ao criar conta. Tente novamente." });
    }
  });

  app.post("/api/auth/login", (req, res) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
      const cleanPassword = typeof password === "string" ? password : "";

      if (!cleanEmail || !cleanPassword) {
        res.status(400).json({ error: "Informe seu e-mail e sua senha." });
        return;
      }

      // Check administrator login path first
      if (cleanEmail === DEFAULT_ADMIN_EMAIL) {
        const adminUser = verifyAdminCredentials(cleanEmail, cleanPassword);
        if (!adminUser) {
          res.status(401).json({
            error: "Credenciais administrativas inválidas.",
          });
          return;
        }
        const token = signSessionToken({
          uid: adminUser.id,
          email: adminUser.email,
          role: "admin",
        });
        res.json({
          token,
          user: sanitizeUserPayload(adminUser),
          entitlement: computeUserEntitlement(adminUser),
          orders: getOrdersByUserId(adminUser.id),
        });
        return;
      }

      const user = getUserByEmail(cleanEmail);
      if (!user || !verifyPassword(cleanPassword, user.password_hash)) {
        res.status(401).json({ error: "E-mail ou senha incorretos." });
        return;
      }

      const token = signSessionToken({
        uid: user.id,
        email: user.email,
        role: user.role,
      });

      res.json({
        token,
        user: sanitizeUserPayload(user),
        entitlement: computeUserEntitlement(user),
        orders: getOrdersByUserId(user.id),
      });
    } catch (err) {
      console.error("[/api/auth/login] Error:", err);
      res.status(500).json({ error: "Erro ao autenticar. Tente novamente." });
    }
  });

  app.get("/api/auth/me", requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    res.json({
      user: sanitizeUserPayload(user),
      entitlement: computeUserEntitlement(user),
      orders: getOrdersByUserId(user.id),
    });
  });

  // Create real Mercado Pago Checkout Pro single-payment preference
  app.post("/api/billing/checkout", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      if (isAuthorizedAdminUser(user)) {
        res.status(400).json({
          error: "A conta de administrador já possui acesso gratuito e ilimitado permanente, sem necessidade de Mercado Pago.",
        });
        return;
      }

      const { planId } = req.body as { planId?: unknown };
      if (!isValidPlanId(planId)) {
        res.status(400).json({ error: "Plano inválido. Selecione Plano Teste ou Plano Avançado." });
        return;
      }

      const mpStatus = getMercadoPagoConfigStatus();
      if (!mpStatus.accessTokenConfigured) {
        res.status(503).json({
          error:
            "O checkout real do Mercado Pago ainda precisa da variável MERCADOPAGO_ACCESS_TOKEN configurada em Settings > Secrets.",
          code: "MP_NOT_CONFIGURED",
        });
        return;
      }

      // Server exclusively controls price and duration from PLAN_MAP
      const order = createPendingOrder(user.id, planId);
      const baseUrl = resolvePublicBaseUrl(req);

      const preference = await createMercadoPagoPreference({
        orderId: order.id,
        planId,
        customerEmail: user.email,
        customerName: user.name,
        baseUrl,
      });

      attachPreferenceToOrder(order.id, preference.id);

      res.json({
        orderId: order.id,
        preferenceId: preference.id,
        checkoutUrl: preference.init_point,
        planId: order.plan_id,
        planName: order.plan_name,
        amountBRL: order.amount_brl,
        durationDays: order.duration_days,
      });
    } catch (err: unknown) {
      console.error("[/api/billing/checkout] Error:", err);
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : "Não foi possível iniciar o checkout no Mercado Pago.",
      });
    }
  });

  // Server-verified payment status synchronization (queries official Mercado Pago API directly)
  app.post("/api/billing/sync-payment", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const { orderId, paymentId } = req.body as {
        orderId?: string;
        paymentId?: string;
      };

      const mpStatus = getMercadoPagoConfigStatus();
      if (!mpStatus.accessTokenConfigured) {
        res.status(503).json({
          error: "MERCADOPAGO_ACCESS_TOKEN não configurado no servidor.",
        });
        return;
      }

      let verifiedPayment = null;

      if (typeof paymentId === "string" && paymentId.trim().length > 0) {
        verifiedPayment = await fetchMercadoPagoPaymentById(paymentId.trim());
      } else if (typeof orderId === "string" && orderId.trim().length > 0) {
        const order = getOrderById(orderId.trim());
        if (!order || (order.user_id !== user.id && user.role !== "admin")) {
          res.status(404).json({ error: "Pedido não encontrado nesta conta." });
          return;
        }
        const results = await searchMercadoPagoPaymentsByExternalRef(order.id);
        verifiedPayment =
          results.find((p) => p.status === "approved") || results[0] || null;
      } else {
        // Check user's most recent pending order
        const latestPending = getOrdersByUserId(user.id).find((o) => o.status === "pending");
        if (!latestPending) {
          res.json({
            synced: false,
            message: "Nenhum pagamento pendente encontrado para verificar.",
            entitlement: computeUserEntitlement(user),
            orders: getOrdersByUserId(user.id),
          });
          return;
        }
        const results = await searchMercadoPagoPaymentsByExternalRef(latestPending.id);
        verifiedPayment =
          results.find((p) => p.status === "approved") || results[0] || null;
      }

      if (!verifiedPayment || !verifiedPayment.external_reference) {
        res.json({
          synced: false,
          message:
            "Ainda não identificamos a confirmação do pagamento no Mercado Pago. Se você acabou de pagar via Pix ou cartão, aguarde alguns segundos e clique em verificar novamente.",
          entitlement: computeUserEntitlement(user),
          orders: getOrdersByUserId(user.id),
        });
        return;
      }

      const targetOrder = getOrderById(verifiedPayment.external_reference);
      if (!targetOrder || (targetOrder.user_id !== user.id && user.role !== "admin")) {
        res.status(403).json({ error: "Este pagamento não pertence à conta autenticada." });
        return;
      }

      const activation = activateOrderFromVerifiedPayment({
        orderId: targetOrder.id,
        mpPaymentId: verifiedPayment.id,
        mpStatus: verifiedPayment.status,
        mpStatusDetail: verifiedPayment.status_detail,
        mpPaymentMethod: verifiedPayment.payment_method_id,
        transactionAmount: verifiedPayment.transaction_amount,
        currencyId: verifiedPayment.currency_id,
        dateApproved: verifiedPayment.date_approved,
      });

      const refreshedUser = getUserById(user.id)!;
      res.json({
        synced: true,
        activated: activation.activated,
        alreadyProcessed: activation.alreadyProcessed,
        paymentStatus: verifiedPayment.status,
        message: activation.activated
          ? "Pagamento aprovado confirmado! Seu acesso à Samara IA Marketing foi liberado."
          : activation.alreadyProcessed
            ? "Este pagamento já havia sido confirmado e seu acesso está atualizado."
            : activation.reason || `Status atual no Mercado Pago: ${verifiedPayment.status}`,
        entitlement: computeUserEntitlement(refreshedUser),
        orders: getOrdersByUserId(refreshedUser.id),
      });
    } catch (err: unknown) {
      console.error("[/api/billing/sync-payment] Error:", err);
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : "Erro ao consultar o status do pagamento no Mercado Pago.",
      });
    }
  });

  // Official Authenticated Mercado Pago Webhook Endpoint
  app.post("/api/webhooks/mercadopago", async (req, res) => {
    try {
      const body = (req.body || {}) as {
        id?: string | number;
        type?: string;
        topic?: string;
        action?: string;
        data?: { id?: string | number };
      };

      const queryDataId =
        typeof req.query["data.id"] === "string"
          ? req.query["data.id"]
          : typeof req.query.id === "string"
            ? req.query.id
            : undefined;
      const bodyDataId = body.data?.id !== undefined ? String(body.data.id) : undefined;
      const dataId = queryDataId || bodyDataId;

      const sigCheck = verifyMercadoPagoWebhookSignature({
        xSignatureHeader: req.headers["x-signature"] as string | undefined,
        xRequestIdHeader: req.headers["x-request-id"] as string | undefined,
        dataIdFromQueryOrBody: dataId,
      });

      if (!sigCheck.valid) {
        console.warn("[MercadoPago Webhook] Rejected:", sigCheck.reason);
        const status = sigCheck.reason?.includes("não configurado") ? 503 : 401;
        res.status(status).json({ error: sigCheck.reason || "Assinatura inválida." });
        return;
      }

      const topic = body.type || body.topic || String(req.query.type || req.query.topic || "");
      const eventId =
        (req.headers["x-request-id"] as string | undefined) ||
        `${topic}:${dataId || Date.now()}`;
      recordWebhookEvent(eventId, dataId || null, topic);

      if (topic !== "payment" && !body.action?.startsWith("payment.")) {
        res.status(200).json({ received: true, ignored: true });
        return;
      }

      if (!dataId) {
        res.status(400).json({ error: "Identificador do pagamento ausente no webhook." });
        return;
      }

      // Fetch authoritative payment state directly from Mercado Pago official API
      const payment = await fetchMercadoPagoPaymentById(dataId);
      if (!payment.external_reference) {
        res.status(200).json({ received: true, ignored: "no_external_reference" });
        return;
      }

      const activation = activateOrderFromVerifiedPayment({
        orderId: payment.external_reference,
        mpPaymentId: payment.id,
        mpStatus: payment.status,
        mpStatusDetail: payment.status_detail,
        mpPaymentMethod: payment.payment_method_id,
        transactionAmount: payment.transaction_amount,
        currencyId: payment.currency_id,
        dateApproved: payment.date_approved,
      });

      res.status(200).json({
        received: true,
        activated: activation.activated,
        alreadyProcessed: activation.alreadyProcessed,
      });
    } catch (err) {
      console.error("[/api/webhooks/mercadopago] Error:", err);
      res.status(500).json({ error: "Erro interno ao processar notificação de pagamento." });
    }
  });

  // Administrator Dashboard Metrics & Transactions (Admin Only)
  app.get("/api/admin/dashboard", requireAdmin, (req, res) => {
    const metrics = getAdminDashboardData();
    const mpStatus = getMercadoPagoConfigStatus();
    res.json({
      metrics,
      mercadoPago: mpStatus,
      webhookUrl: `${resolvePublicBaseUrl(req)}/api/webhooks/mercadopago`,
      adminEmail: DEFAULT_ADMIN_EMAIL,
    });
  });

  // Conversational Assistant (Streaming SSE) — Protected by server-side access guard
  app.post("/api/chat", requireActiveAiAccess, async (req, res) => {
    try {
      const { messages, conversationId, voiceStyle } = req.body as {
        messages?: ChatMessageInput[];
        conversationId?: string;
        voiceStyle?: string;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: "Envie pelo menos uma mensagem para conversar com a Samara." });
        return;
      }

      const sanitizedMessages = messages
        .filter(
          (m): m is ChatMessageInput =>
            Boolean(m) &&
            (m.role === "user" || m.role === "assistant") &&
            typeof m.content === "string" &&
            m.content.trim().length > 0
        )
        .slice(-24)
        .map((m) => ({
          role: m.role,
          content: m.content.trim().slice(0, 6000),
        }));

      const latestMessage = sanitizedMessages[sanitizedMessages.length - 1];
      if (!latestMessage || latestMessage.role !== "user") {
        res.status(400).json({ error: "A última mensagem precisa ser enviada pelo usuário." });
        return;
      }

      const styleProfile =
        VOICE_STYLE_PROFILES[voiceStyle || "estrategista"] || VOICE_STYLE_PROFILES.estrategista;
      const systemInstruction = `${SAMARA_BASE_SYSTEM_INSTRUCTION}\n\nORIENTAÇÃO DE TOM ATUAL: ${styleProfile.chatToneNote}`;

      pruneConversations();

      const convId =
        typeof conversationId === "string" && conversationId.trim().length > 0
          ? conversationId.trim().slice(0, 80)
          : `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const existing = conversationStore.get(convId);

      // Build input for Gemini Interactions API
      let interactionInput: unknown;
      if (existing && existing.steps.length > 0) {
        interactionInput = [
          ...existing.steps,
          {
            type: "user_input",
            content: [{ type: "text", text: latestMessage.content }],
          },
        ];
      } else if (sanitizedMessages.length > 1) {
        // Reconstruct prior context cleanly when resuming a client-persisted chat
        const historyTranscript = sanitizedMessages
          .slice(0, -1)
          .map((m) => `${m.role === "user" ? "Usuário" : "Samara IA Marketing"}: ${m.content}`)
          .join("\n\n");
        interactionInput = `Histórico da conversa anterior (mantenha total continuidade com este contexto):\n\n${historyTranscript}\n\nNova mensagem do usuário:\n${latestMessage.content}`;
      } else {
        interactionInput = latestMessage.content;
      }

      const stream = await withRetry(() =>
        ai.interactions.create({
          model: "gemini-3.5-flash-lite",
          input: interactionInput as Parameters<typeof ai.interactions.create>[0]["input"],
          system_instruction: systemInstruction,
          stream: true,
          store: false,
        })
      );

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();

      let fullText = "";
      let completedSteps: unknown[] | null = null;

      for await (const event of stream) {
        if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) {
          fullText += event.delta.text;
          res.write(`data: ${JSON.stringify({ type: "delta", text: event.delta.text })}\n\n`);
        } else if (event.event_type === "interaction.completed" && event.interaction) {
          if (Array.isArray(event.interaction.steps) && event.interaction.steps.length > 0) {
            completedSteps = event.interaction.steps;
            if (!fullText) {
              const parts: string[] = [];
              for (const step of event.interaction.steps) {
                if (step.type === "model_output" && Array.isArray(step.content)) {
                  for (const block of step.content) {
                    if (block.type === "text" && typeof block.text === "string") {
                      parts.push(block.text);
                    }
                  }
                }
              }
              const extracted = parts.join("");
              if (extracted) {
                fullText = extracted;
                res.write(`data: ${JSON.stringify({ type: "delta", text: fullText })}\n\n`);
              }
            }
          }
        }
      }

      if (fullText.trim().length > 0) {
        const priorSteps = existing?.steps ?? [];
        const userStep = {
          type: "user_input",
          content: [{ type: "text", text: latestMessage.content }],
        };
        const modelSteps =
          completedSteps && completedSteps.length > 0
            ? completedSteps
            : [
                {
                  type: "model_output",
                  content: [{ type: "text", text: fullText }],
                },
              ];
        const updatedSteps = [...priorSteps, userStep, ...modelSteps];
        conversationStore.set(convId, {
          steps: updatedSteps.slice(-60),
          updatedAt: Date.now(),
        });
      }

      res.write(
        `data: ${JSON.stringify({
          type: "done",
          conversationId: convId,
          text: fullText,
        })}\n\n`
      );
      res.end();
    } catch (err: unknown) {
      console.error("[/api/chat] Error:", err);
      const { statusCode, message } = formatGeminiError(err);
      if (!res.headersSent) {
        res.status(statusCode).json({ error: message });
      } else {
        res.write(`data: ${JSON.stringify({ type: "error", error: message })}\n\n`);
        res.end();
      }
    }
  });

  // 10 Functional Marketing AI Tools — Protected by server-side access guard
  app.post("/api/tools/generate", requireActiveAiAccess, async (req, res) => {
    try {
      const { toolId, fields } = req.body as {
        toolId?: string;
        fields?: Record<string, string>;
      };

      if (!toolId || !(toolId in TOOL_PROMPTS)) {
        res.status(400).json({ error: "Ferramenta de marketing inválida ou não especificada." });
        return;
      }

      const safeFields: Record<string, string> = {};
      if (fields && typeof fields === "object") {
        for (const [key, value] of Object.entries(fields)) {
          if (typeof value === "string") {
            safeFields[key] = value.trim().slice(0, 2000);
          }
        }
      }

      const hasAnyValue = Object.values(safeFields).some((v) => v.length > 0);
      if (!hasAnyValue) {
        res.status(400).json({
          error: "Preencha pelo menos um campo descrevendo seu negócio, produto ou objetivo.",
        });
        return;
      }

      const tool = TOOL_PROMPTS[toolId];
      const prompt = tool.buildPrompt(safeFields);

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: "gemini-3.5-flash-lite",
          input: prompt,
          system_instruction: SAMARA_BASE_SYSTEM_INSTRUCTION,
          store: false,
        })
      );

      const outputText = interaction.output_text?.trim();
      if (!outputText) {
        res.status(502).json({
          error: "A IA não retornou conteúdo para esta solicitação. Tente reformular os detalhes.",
        });
        return;
      }

      res.json({
        toolId,
        toolTitle: tool.title,
        result: outputText,
        generatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      console.error("[/api/tools/generate] Error:", err);
      const { statusCode, message } = formatGeminiError(err);
      res.status(statusCode).json({ error: message });
    }
  });

  // Real Natural Brazilian Portuguese Voice Synthesis (Gemini TTS) — Protected by server-side access guard
  app.post("/api/tts", requireActiveAiAccess, async (req, res) => {
    try {
      const { text, voiceStyle } = req.body as {
        text?: string;
        voiceStyle?: string;
      };

      if (typeof text !== "string" || text.trim().length === 0) {
        res.status(400).json({ error: "Informe um texto para gerar o áudio." });
        return;
      }

      const { spokenText, truncated } = sanitizeTextForSpeech(text);
      if (!spokenText) {
        res.status(400).json({ error: "O texto informado não contém conteúdo falável." });
        return;
      }

      const profile =
        VOICE_STYLE_PROFILES[voiceStyle || "estrategista"] || VOICE_STYLE_PROFILES.estrategista;

      const interaction = await withRetry(() =>
        audioAi.interactions.create({
          model: "gemini-3.8-flash-lite-tts",
          input: [
            {
              type: "text",
              text: spokenText,
              annotations: [
                {
                  type: "speech_metadata",
                  style: profile.style,
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [
              {
                language: "pt-BR",
                voice: profile.voice,
              },
            ],
          },
          store: false,
        })
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({
          error: "Não foi possível sintetizar o áudio neste momento. Tente novamente.",
        });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
        truncated,
        voiceUsed: profile.voice,
      });
    } catch (err: unknown) {
      console.error("[/api/tts] Error:", err);
      const { statusCode, message } = formatGeminiError(err);
      res.status(statusCode).json({ error: message });
    }
  });

  // Audio Transcription for User Voice Messages (Gemini 3.5 Transcribe) — Protected by server-side access guard
  app.post("/api/transcribe", requireActiveAiAccess, async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (typeof audioBase64 !== "string" || audioBase64.trim().length < 20) {
        res.status(400).json({ error: "Áudio vazio ou muito curto. Grave novamente por alguns segundos." });
        return;
      }

      // Normalize MIME type (strip codec parameters like audio/webm;codecs=opus -> audio/webm)
      const baseMime = (typeof mimeType === "string" ? mimeType : "audio/webm")
        .split(";")[0]
        .trim()
        .toLowerCase();

      const mimeAliases: Record<string, string> = {
        "audio/webm": "audio/webm",
        "audio/wav": "audio/wav",
        "audio/x-wav": "audio/wav",
        "audio/mp3": "audio/mp3",
        "audio/mpeg": "audio/mp3",
        "audio/ogg": "audio/ogg",
        "audio/mp4": "audio/mp4",
        "audio/x-m4a": "audio/mp4",
        "audio/m4a": "audio/mp4",
        "audio/aac": "audio/aac",
        "audio/flac": "audio/flac",
      };

      const normalizedMime = mimeAliases[baseMime] || "audio/webm";

      const interaction = await withRetry(() =>
        audioAi.interactions.create({
          model: "gemini-3.5-transcribe",
          input: [
            {
              type: "audio",
              data: audioBase64.trim(),
              mime_type: normalizedMime,
            },
            {
              type: "text",
              text: "Transcreva fielmente este áudio em português brasileiro. Retorne apenas o texto falado, sem comentários adicionais.",
            },
          ],
          store: false,
        })
      );

      const transcript = interaction.output_text?.trim();
      if (!transcript) {
        res.status(422).json({
          error: "Não foi possível entender o áudio enviado. Tente falar mais próximo do microfone.",
        });
        return;
      }

      res.json({ transcript });
    } catch (err: unknown) {
      console.error("[/api/transcribe] Error:", err);
      const { statusCode, message } = formatGeminiError(err);
      res.status(statusCode).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Samara IA Marketing server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start Samara IA Marketing server:", err);
  process.exit(1);
});
