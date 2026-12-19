import crypto from "crypto";
import { PLAN_MAP, type PlanId } from "../src/config/monetization.ts";

const MP_API_BASE = "https://api.mercadopago.com";

export function getMercadoPagoConfigStatus(): {
  accessTokenConfigured: boolean;
  webhookSecretConfigured: boolean;
  readyForProduction: boolean;
} {
  const accessTokenConfigured = Boolean(
    process.env.MERCADOPAGO_ACCESS_TOKEN &&
      process.env.MERCADOPAGO_ACCESS_TOKEN.trim().length > 10
  );
  const webhookSecretConfigured = Boolean(
    process.env.MERCADOPAGO_WEBHOOK_SECRET &&
      process.env.MERCADOPAGO_WEBHOOK_SECRET.trim().length > 6
  );

  return {
    accessTokenConfigured,
    webhookSecretConfigured,
    readyForProduction: accessTokenConfigured && webhookSecretConfigured,
  };
}

function getAccessToken(): string {
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  if (!token) {
    throw new Error(
      "Credencial MERCADOPAGO_ACCESS_TOKEN não configurada no servidor. Adicione-a em Settings > Secrets para ativar o checkout real."
    );
  }
  return token;
}

export interface MercadoPagoPreferenceResult {
  id: string;
  init_point: string;
  sandbox_init_point?: string;
}

export async function createMercadoPagoPreference(params: {
  orderId: string;
  planId: PlanId;
  customerEmail: string;
  customerName: string;
  baseUrl: string;
}): Promise<MercadoPagoPreferenceResult> {
  const accessToken = getAccessToken();
  const plan = PLAN_MAP[params.planId];
  const cleanBaseUrl = params.baseUrl.replace(/\/+$/, "");

  const body = {
    items: [
      {
        id: plan.id,
        title: `Samara IA Marketing — ${plan.name} (${plan.durationLabel})`,
        description: `${plan.paymentTypeLabel} · ${plan.durationLabel} · ${plan.renewalPolicyLabel}`,
        quantity: 1,
        currency_id: "BRL",
        unit_price: plan.priceBRL,
      },
    ],
    payer: {
      name: params.customerName,
      email: params.customerEmail,
    },
    external_reference: params.orderId,
    notification_url: `${cleanBaseUrl}/api/webhooks/mercadopago`,
    back_urls: {
      success: `${cleanBaseUrl}/?mp_status=approved&ref=${encodeURIComponent(params.orderId)}`,
      pending: `${cleanBaseUrl}/?mp_status=pending&ref=${encodeURIComponent(params.orderId)}`,
      failure: `${cleanBaseUrl}/?mp_status=failure&ref=${encodeURIComponent(params.orderId)}`,
    },
    auto_return: "approved",
    statement_descriptor: "SAMARA IA MKT",
    metadata: {
      order_id: params.orderId,
      plan_id: plan.id,
      duration_days: plan.durationDays,
      recurring: false,
    },
  };

  const response = await fetch(`${MP_API_BASE}/checkout/preferences`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": params.orderId,
    },
    body: JSON.stringify(body),
  });

  const data = (await response.json()) as {
    id?: string;
    init_point?: string;
    sandbox_init_point?: string;
    message?: string;
    error?: string;
  };

  if (!response.ok || !data.id || !data.init_point) {
    console.error("[MercadoPago] Preference error:", response.status, data);
    throw new Error(
      data.message ||
        "O Mercado Pago recusou a criação do checkout. Verifique o Access Token de produção configurado no servidor."
    );
  }

  return {
    id: data.id,
    init_point: data.init_point,
    sandbox_init_point: data.sandbox_init_point,
  };
}

export interface MercadoPagoPaymentDetails {
  id: string;
  status: string;
  status_detail?: string;
  external_reference?: string;
  transaction_amount: number;
  currency_id: string;
  payment_method_id?: string;
  date_approved?: string | null;
}

export async function fetchMercadoPagoPaymentById(
  paymentId: string
): Promise<MercadoPagoPaymentDetails> {
  const accessToken = getAccessToken();
  const safeId = paymentId.trim();
  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(safeId)) {
    throw new Error("Identificador de pagamento inválido.");
  }

  const response = await fetch(`${MP_API_BASE}/v1/payments/${encodeURIComponent(safeId)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
  });

  const data = (await response.json()) as {
    id?: string | number;
    status?: string;
    status_detail?: string;
    external_reference?: string;
    transaction_amount?: number;
    currency_id?: string;
    payment_method_id?: string;
    date_approved?: string | null;
    message?: string;
  };

  if (!response.ok || !data.id || !data.status) {
    throw new Error(
      data.message || "Não foi possível consultar o pagamento na API do Mercado Pago."
    );
  }

  return {
    id: String(data.id),
    status: data.status,
    status_detail: data.status_detail,
    external_reference: data.external_reference,
    transaction_amount: Number(data.transaction_amount || 0),
    currency_id: data.currency_id || "BRL",
    payment_method_id: data.payment_method_id,
    date_approved: data.date_approved ?? null,
  };
}

export async function searchMercadoPagoPaymentsByExternalRef(
  externalRef: string
): Promise<MercadoPagoPaymentDetails[]> {
  const accessToken = getAccessToken();
  const safeRef = externalRef.trim();
  if (!/^[a-zA-Z0-9_-]{6,80}$/.test(safeRef)) {
    throw new Error("Referência de pedido inválida.");
  }

  const url = `${MP_API_BASE}/v1/payments/search?external_reference=${encodeURIComponent(safeRef)}&sort=date_created&criteria=desc`;
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
  });

  const data = (await response.json()) as {
    results?: Array<{
      id?: string | number;
      status?: string;
      status_detail?: string;
      external_reference?: string;
      transaction_amount?: number;
      currency_id?: string;
      payment_method_id?: string;
      date_approved?: string | null;
    }>;
    message?: string;
  };

  if (!response.ok) {
    throw new Error(data.message || "Erro ao consultar pedidos no Mercado Pago.");
  }

  return (data.results || [])
    .filter((item) => item.id && item.status)
    .map((item) => ({
      id: String(item.id),
      status: item.status!,
      status_detail: item.status_detail,
      external_reference: item.external_reference,
      transaction_amount: Number(item.transaction_amount || 0),
      currency_id: item.currency_id || "BRL",
      payment_method_id: item.payment_method_id,
      date_approved: item.date_approved ?? null,
    }));
}

/**
 * Verifies official Mercado Pago webhook x-signature HMAC-SHA256 header.
 * Manifest format per Mercado Pago docs:
 * id:[data.id_url];request-id:[x-request-id_header];ts:[ts_header];
 */
export function verifyMercadoPagoWebhookSignature(params: {
  xSignatureHeader: string | undefined;
  xRequestIdHeader: string | undefined;
  dataIdFromQueryOrBody: string | undefined;
}): { valid: boolean; reason?: string } {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return {
      valid: false,
      reason: "MERCADOPAGO_WEBHOOK_SECRET não configurado no servidor.",
    };
  }

  if (!params.xSignatureHeader || !params.xRequestIdHeader) {
    return { valid: false, reason: "Cabeçalhos de assinatura ausentes." };
  }

  let ts = "";
  let v1 = "";
  for (const part of params.xSignatureHeader.split(",")) {
    const [k, v] = part.split("=").map((s) => s.trim());
    if (k === "ts") ts = v || "";
    if (k === "v1") v1 = v || "";
  }

  if (!ts || !v1 || !/^[a-fA-F0-9]{64}$/.test(v1)) {
    return { valid: false, reason: "Formato de x-signature inválido." };
  }

  // Lowercase alphanumeric data.id per official Mercado Pago webhook specification
  const normalizedDataId = params.dataIdFromQueryOrBody
    ? params.dataIdFromQueryOrBody.trim().toLowerCase()
    : "";

  const manifestParts: string[] = [];
  if (normalizedDataId) manifestParts.push(`id:${normalizedDataId}`);
  if (params.xRequestIdHeader) manifestParts.push(`request-id:${params.xRequestIdHeader.trim()}`);
  manifestParts.push(`ts:${ts}`);
  const manifest = `${manifestParts.join(";")};`;

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(manifest)
    .digest("hex");

  const actualBuf = Buffer.from(v1.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return { valid: false, reason: "Assinatura HMAC do webhook inválida." };
  }

  return { valid: true };
}
