import crypto from "crypto";
import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { PLAN_MAP, type PlanId } from "../src/config/monetization.ts";

const DATA_DIR = path.resolve(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, "samara-billing.db");
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer',
    active_plan_id TEXT,
    active_plan_name TEXT,
    active_amount_paid REAL,
    active_payment_status TEXT DEFAULT 'none',
    access_starts_at TEXT,
    access_expires_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    plan_id TEXT NOT NULL,
    plan_name TEXT NOT NULL,
    amount_brl REAL NOT NULL,
    duration_days INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    mp_preference_id TEXT,
    mp_payment_id TEXT UNIQUE,
    mp_payment_status TEXT,
    mp_payment_method TEXT,
    access_starts_at TEXT,
    access_expires_at TEXT,
    approved_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS webhook_events (
    id TEXT PRIMARY KEY,
    mp_payment_id TEXT,
    topic TEXT,
    processed_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
`);

export const DEFAULT_ADMIN_EMAIL_DISPLAY = (
  process.env.ADMIN_EMAIL || "Samarabrebda18@icloud.com"
).trim();

export const DEFAULT_ADMIN_EMAIL = DEFAULT_ADMIN_EMAIL_DISPLAY.toLowerCase();

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  if (typeof email !== "string") return false;
  return email.trim().toLowerCase() === DEFAULT_ADMIN_EMAIL;
}

export function isAuthorizedAdminUser(user: Pick<UserRow, "role" | "email"> | null | undefined): boolean {
  if (!user) return false;
  return user.role === "admin" && isAuthorizedAdminEmail(user.email);
}

// Enforce exclusive admin role in database: any non-authorized account is strictly 'customer'
db.prepare(
  `UPDATE users
   SET role = 'customer',
       active_payment_status = CASE WHEN active_payment_status = 'admin_free' THEN 'none' ELSE active_payment_status END,
       updated_at = ?
   WHERE role = 'admin' AND LOWER(email) != ?`
).run(new Date().toISOString(), DEFAULT_ADMIN_EMAIL);

// Ephemeral secure fallback if SESSION_SECRET is not provided in environment
const SESSION_SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString("hex");

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export interface SessionTokenPayload {
  uid: string;
  email: string;
  role: "admin" | "customer";
  exp: number;
}

export function signSessionToken(payload: Omit<SessionTokenPayload, "exp">): string {
  const full: SessionTokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionTokenPayload;
    if (!parsed || typeof parsed.uid !== "string" || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: "admin" | "customer";
  active_plan_id: string | null;
  active_plan_name: string | null;
  active_amount_paid: number | null;
  active_payment_status: string | null;
  access_starts_at: string | null;
  access_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderRow {
  id: string;
  user_id: string;
  plan_id: string;
  plan_name: string;
  amount_brl: number;
  duration_days: number;
  status: string;
  mp_preference_id: string | null;
  mp_payment_id: string | null;
  mp_payment_status: string | null;
  mp_payment_method: string | null;
  access_starts_at: string | null;
  access_expires_at: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export function getUserByEmail(email: string): UserRow | undefined {
  const normalized = email.trim().toLowerCase();
  return db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(normalized) as UserRow | undefined;
}

export function getUserById(id: string): UserRow | undefined {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
}

export function getAdminBootstrapStatus(): {
  adminEmail: string;
  envPasswordConfigured: boolean;
  needsFirstRunSetup: boolean;
} {
  const envPasswordConfigured = Boolean(
    process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0
  );
  const claimedSetting = db
    .prepare("SELECT value FROM system_settings WHERE key = 'admin_password_hash'")
    .get() as { value: string } | undefined;

  return {
    adminEmail: DEFAULT_ADMIN_EMAIL_DISPLAY,
    envPasswordConfigured,
    needsFirstRunSetup: !envPasswordConfigured && !claimedSetting,
  };
}

export function ensureAdminUserRecord(): UserRow {
  const existing = getUserByEmail(DEFAULT_ADMIN_EMAIL);
  const now = new Date().toISOString();
  if (existing) {
    if (existing.role !== "admin") {
      db.prepare("UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?").run(
        now,
        existing.id
      );
      return { ...existing, role: "admin", updated_at: now };
    }
    return existing;
  }

  const adminId = `adm_${crypto.randomUUID()}`;
  const placeholderHash = hashPassword(crypto.randomBytes(32).toString("hex"));
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, active_payment_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'admin', 'admin_free', ?, ?)`
  ).run(adminId, "Administrador Samara IA", DEFAULT_ADMIN_EMAIL, placeholderHash, now, now);

  return getUserById(adminId)!;
}

export function verifyAdminCredentials(email: string, password: string): UserRow | null {
  if (email.trim().toLowerCase() !== DEFAULT_ADMIN_EMAIL) {
    return null;
  }

  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass && envPass.length > 0) {
    const a = Buffer.from(password, "utf8");
    const b = Buffer.from(envPass, "utf8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return ensureAdminUserRecord();
    }
    return null;
  }

  const claimedSetting = db
    .prepare("SELECT value FROM system_settings WHERE key = 'admin_password_hash'")
    .get() as { value: string } | undefined;

  if (!claimedSetting) {
    return null;
  }

  if (verifyPassword(password, claimedSetting.value)) {
    return ensureAdminUserRecord();
  }
  return null;
}

export function claimFirstRunAdminPassword(password: string): {
  ok: boolean;
  error?: string;
  adminUser?: UserRow;
} {
  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0) {
    return {
      ok: false,
      error: "A senha de administrador já está configurada nas variáveis do servidor.",
    };
  }
  if (password.trim().length < 8) {
    return {
      ok: false,
      error: "Escolha uma senha de administrador com pelo menos 8 caracteres.",
    };
  }

  const now = new Date().toISOString();
  const hashed = hashPassword(password);

  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare("SELECT value FROM system_settings WHERE key = 'admin_password_hash'")
      .get() as { value: string } | undefined;

    if (existing) {
      db.exec("ROLLBACK");
      return {
        ok: false,
        error: "A senha inicial de administrador já foi definida anteriormente.",
      };
    }

    db.prepare(
      "INSERT INTO system_settings (key, value, updated_at) VALUES ('admin_password_hash', ?, ?)"
    ).run(hashed, now);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const adminUser = ensureAdminUserRecord();
  return { ok: true, adminUser };
}

export function createCustomerUser(name: string, email: string, password: string): UserRow {
  const normalizedEmail = email.trim().toLowerCase();
  const now = new Date().toISOString();
  const id = `usr_${crypto.randomUUID()}`;
  const passwordHash = hashPassword(password);

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, active_payment_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'customer', 'none', ?, ?)`
  ).run(id, name.trim(), normalizedEmail, passwordHash, now, now);

  return getUserById(id)!;
}

export function ensureFirebaseUserRecord(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}): UserRow {
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim().slice(0, 120) || "Usuário";
  const now = new Date().toISOString();

  // Verified platform administrator always gets permanent free admin record
  if (normalizedEmail === DEFAULT_ADMIN_EMAIL && params.emailVerified) {
    return ensureAdminUserRecord();
  }

  // Match existing customer by email first to preserve billing history
  const existingByEmail = getUserByEmail(normalizedEmail);
  if (existingByEmail) {
    if (existingByEmail.name !== cleanName && cleanName.length >= 2) {
      db.prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ?").run(
        cleanName,
        now,
        existingByEmail.id
      );
      return getUserById(existingByEmail.id)!;
    }
    return existingByEmail;
  }

  // Match by Firebase UID
  const existingByUid = getUserById(params.uid);
  if (existingByUid) {
    return existingByUid;
  }

  // Create new customer record linked to Firebase Auth (no local password login)
  const id = `fb_${params.uid.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80)}`;
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, active_payment_status, created_at, updated_at)
     VALUES (?, ?, ?, 'FIREBASE_AUTH_ONLY', 'customer', 'none', ?, ?)`
  ).run(id, cleanName, normalizedEmail, now, now);

  return getUserById(id)!;
}

export interface ComputedEntitlement {
  hasAccess: boolean;
  isAdmin: boolean;
  status: "admin_free" | "active" | "expiring_soon" | "expired" | "none";
  planId: string | null;
  planName: string | null;
  amountPaid: number | null;
  paymentStatus: string;
  startsAt: string | null;
  expiresAt: string | null;
  daysRemaining: number;
  hoursRemaining: number;
}

export function computeUserEntitlement(user: UserRow): ComputedEntitlement {
  if (isAuthorizedAdminUser(user)) {
    return {
      hasAccess: true,
      isAdmin: true,
      status: "admin_free",
      planId: "admin",
      planName: "Acesso Administrativo Gratuito e Ilimitado",
      amountPaid: 0,
      paymentStatus: "admin_free",
      startsAt: user.created_at,
      expiresAt: null,
      daysRemaining: 9999,
      hoursRemaining: 99999,
    };
  }

  const nowMs = Date.now();
  const expiresMs = user.access_expires_at ? Date.parse(user.access_expires_at) : NaN;

  if (!user.access_expires_at || Number.isNaN(expiresMs)) {
    return {
      hasAccess: false,
      isAdmin: false,
      status: "none",
      planId: user.active_plan_id,
      planName: user.active_plan_name,
      amountPaid: user.active_amount_paid,
      paymentStatus: user.active_payment_status || "none",
      startsAt: user.access_starts_at,
      expiresAt: null,
      daysRemaining: 0,
      hoursRemaining: 0,
    };
  }

  const diffMs = expiresMs - nowMs;
  if (diffMs <= 0) {
    return {
      hasAccess: false,
      isAdmin: false,
      status: "expired",
      planId: user.active_plan_id,
      planName: user.active_plan_name,
      amountPaid: user.active_amount_paid,
      paymentStatus: user.active_payment_status || "approved",
      startsAt: user.access_starts_at,
      expiresAt: user.access_expires_at,
      daysRemaining: 0,
      hoursRemaining: 0,
    };
  }

  const hoursRemaining = Math.ceil(diffMs / (1000 * 60 * 60));
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  const isExpiringSoon = daysRemaining <= 3;

  return {
    hasAccess: true,
    isAdmin: false,
    status: isExpiringSoon ? "expiring_soon" : "active",
    planId: user.active_plan_id,
    planName: user.active_plan_name,
    amountPaid: user.active_amount_paid,
    paymentStatus: user.active_payment_status || "approved",
    startsAt: user.access_starts_at,
    expiresAt: user.access_expires_at,
    daysRemaining,
    hoursRemaining,
  };
}

export function createPendingOrder(userId: string, planId: PlanId): OrderRow {
  const plan = PLAN_MAP[planId];
  const id = `samara_ord_${crypto.randomUUID().replace(/-/g, "").slice(0, 18)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO orders (
      id, user_id, plan_id, plan_name, amount_brl, duration_days, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).run(id, userId, plan.id, plan.name, plan.priceBRL, plan.durationDays, now, now);

  return db.prepare("SELECT * FROM orders WHERE id = ?").get(id) as unknown as OrderRow;
}

export function attachPreferenceToOrder(orderId: string, preferenceId: string): void {
  db.prepare("UPDATE orders SET mp_preference_id = ?, updated_at = ? WHERE id = ?").run(
    preferenceId,
    new Date().toISOString(),
    orderId
  );
}

export function getOrderById(orderId: string): OrderRow | undefined {
  return db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as OrderRow | undefined;
}

export function getOrdersByUserId(userId: string): OrderRow[] {
  return db
    .prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50")
    .all(userId) as unknown as OrderRow[];
}

export interface PaymentActivationResult {
  activated: boolean;
  alreadyProcessed: boolean;
  reason?: string;
  order?: OrderRow;
}

/**
 * Atomically verifies idempotency and activates customer access ONLY after
 * Mercado Pago confirms an approved payment matching the authoritative server price.
 */
export function activateOrderFromVerifiedPayment(params: {
  orderId: string;
  mpPaymentId: string;
  mpStatus: string;
  mpStatusDetail?: string;
  mpPaymentMethod?: string;
  transactionAmount: number;
  currencyId: string;
  dateApproved?: string | null;
}): PaymentActivationResult {
  const nowIso = new Date().toISOString();

  db.exec("BEGIN IMMEDIATE");
  try {
    // 1. Check idempotency by Mercado Pago payment ID
    const existingByPayment = db
      .prepare("SELECT * FROM orders WHERE mp_payment_id = ?")
      .get(params.mpPaymentId) as OrderRow | undefined;

    if (existingByPayment && existingByPayment.status === "approved") {
      db.exec("COMMIT");
      return {
        activated: false,
        alreadyProcessed: true,
        order: existingByPayment,
      };
    }

    // 2. Lookup authoritative order
    const order = db
      .prepare("SELECT * FROM orders WHERE id = ?")
      .get(params.orderId) as OrderRow | undefined;

    if (!order) {
      db.exec("ROLLBACK");
      return {
        activated: false,
        alreadyProcessed: false,
        reason: "Pedido não encontrado para este pagamento.",
      };
    }

    if (order.status === "approved") {
      db.exec("COMMIT");
      return {
        activated: false,
        alreadyProcessed: true,
        order,
      };
    }

    // 3. Record non-approved status updates without unlocking access
    if (params.mpStatus !== "approved") {
      const mappedStatus =
        params.mpStatus === "rejected" || params.mpStatus === "cancelled"
          ? params.mpStatus
          : "pending";
      db.prepare(
        `UPDATE orders
         SET status = ?, mp_payment_id = COALESCE(mp_payment_id, ?), mp_payment_status = ?, mp_payment_method = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        mappedStatus,
        params.mpPaymentId,
        params.mpStatus,
        params.mpPaymentMethod || null,
        nowIso,
        order.id
      );
      db.exec("COMMIT");
      return {
        activated: false,
        alreadyProcessed: false,
        reason: `Pagamento ainda com status: ${params.mpStatus}`,
        order: getOrderById(order.id),
      };
    }

    // 4. Verify authoritative amount and currency
    if (params.currencyId.toUpperCase() !== "BRL") {
      db.exec("ROLLBACK");
      return {
        activated: false,
        alreadyProcessed: false,
        reason: "Moeda do pagamento divergente de BRL.",
      };
    }

    if (params.transactionAmount + 0.01 < order.amount_brl) {
      db.exec("ROLLBACK");
      return {
        activated: false,
        alreadyProcessed: false,
        reason: "Valor pago inferior ao valor oficial do plano.",
      };
    }

    // 5. Compute start & expiration date (countdown starts at approval; voluntary early renewal extends cleanly)
    const user = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(order.user_id) as UserRow | undefined;

    if (!user) {
      db.exec("ROLLBACK");
      return {
        activated: false,
        alreadyProcessed: false,
        reason: "Usuário associado ao pedido não encontrado.",
      };
    }

    const approvedMs =
      params.dateApproved && !Number.isNaN(Date.parse(params.dateApproved))
        ? Date.parse(params.dateApproved)
        : Date.now();
    const approvedIso = new Date(approvedMs).toISOString();

    const currentExpiresMs =
      user.access_expires_at && !Number.isNaN(Date.parse(user.access_expires_at))
        ? Date.parse(user.access_expires_at)
        : 0;

    // If user voluntarily buys again while still active, preserve remaining time + add new plan days
    const baseStartMs = currentExpiresMs > approvedMs ? currentExpiresMs : approvedMs;
    const newExpiresIso = new Date(
      baseStartMs + order.duration_days * 24 * 60 * 60 * 1000
    ).toISOString();
    const accessStartsIso = currentExpiresMs > approvedMs && user.access_starts_at
      ? user.access_starts_at
      : approvedIso;

    db.prepare(
      `UPDATE orders
       SET status = 'approved',
           mp_payment_id = ?,
           mp_payment_status = ?,
           mp_payment_method = ?,
           access_starts_at = ?,
           access_expires_at = ?,
           approved_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      params.mpPaymentId,
      params.mpStatus,
      params.mpPaymentMethod || null,
      approvedIso,
      newExpiresIso,
      approvedIso,
      nowIso,
      order.id
    );

    if (user.role !== "admin") {
      db.prepare(
        `UPDATE users
         SET active_plan_id = ?,
             active_plan_name = ?,
             active_amount_paid = ?,
             active_payment_status = 'approved',
             access_starts_at = ?,
             access_expires_at = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        order.plan_id,
        order.plan_name,
        order.amount_brl,
        accessStartsIso,
        newExpiresIso,
        nowIso,
        user.id
      );
    }

    db.exec("COMMIT");
    return {
      activated: true,
      alreadyProcessed: false,
      order: getOrderById(order.id),
    };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function recordWebhookEvent(eventId: string, paymentId: string | null, topic: string): void {
  db.prepare(
    `INSERT OR IGNORE INTO webhook_events (id, mp_payment_id, topic, processed_at)
     VALUES (?, ?, ?, ?)`
  ).run(eventId, paymentId, topic, new Date().toISOString());
}

export interface AdminDashboardMetrics {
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

export function getAdminDashboardData(): AdminDashboardMetrics {
  const customers = db
    .prepare("SELECT * FROM users WHERE role = 'customer'")
    .all() as unknown as UserRow[];

  let activeClients = 0;
  let expiredClients = 0;

  for (const c of customers) {
    const ent = computeUserEntitlement(c);
    if (ent.status === "active" || ent.status === "expiring_soon") {
      activeClients++;
    } else if (ent.status === "expired") {
      expiredClients++;
    }
  }

  const salesAgg = db
    .prepare(
      `SELECT
         COUNT(*) AS totalSales,
         COALESCE(SUM(amount_brl), 0) AS totalRevenue,
         SUM(CASE WHEN plan_id = 'teste' THEN 1 ELSE 0 END) AS testeCount,
         SUM(CASE WHEN plan_id = 'avancado' THEN 1 ELSE 0 END) AS avancadoCount
       FROM orders
       WHERE status = 'approved'`
    )
    .get() as {
    totalSales: number;
    totalRevenue: number;
    testeCount: number | null;
    avancadoCount: number | null;
  };

  const rawTransactions = db
    .prepare(
      `SELECT
         o.id,
         u.name AS customerName,
         u.email AS customerEmail,
         o.plan_id AS planId,
         o.plan_name AS planName,
         o.amount_brl AS amountBRL,
         o.duration_days AS durationDays,
         o.status,
         o.mp_payment_id AS mpPaymentId,
         o.mp_payment_method AS mpPaymentMethod,
         o.approved_at AS approvedAt,
         o.access_expires_at AS accessExpiresAt,
         o.created_at AS createdAt
       FROM orders o
       JOIN users u ON u.id = o.user_id
       ORDER BY o.created_at DESC
       LIMIT 150`
    )
    .all() as unknown as AdminDashboardMetrics["transactions"];

  return {
    totalClients: customers.length,
    totalSales: Number(salesAgg?.totalSales || 0),
    totalRevenueBRL: Number(salesAgg?.totalRevenue || 0),
    testePlansSold: Number(salesAgg?.testeCount || 0),
    avancadoPlansSold: Number(salesAgg?.avancadoCount || 0),
    activeClients,
    expiredClients,
    transactions: rawTransactions,
  };
}
