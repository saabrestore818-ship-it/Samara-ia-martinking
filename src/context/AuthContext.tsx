import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from "firebase/auth";
import { COMMERCIAL_PLANS, type CommercialPlan, type PlanId } from "../config/monetization";
import { auth, googleProvider } from "../lib/firebase";
import {
  deleteSavedGenerationFromFirestore,
  listSavedGenerationsFromFirestore,
  saveGenerationToFirestore,
  syncUserProfileToFirestore,
  type SavedMarketingGeneration,
} from "../lib/firestoreStore";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "customer";
  createdAt: string;
  photoURL?: string;
}

export interface UserEntitlement {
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

export interface UserOrder {
  id: string;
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
}

export interface MercadoPagoStatus {
  accessTokenConfigured: boolean;
  webhookSecretConfigured: boolean;
  readyForProduction: boolean;
}

export interface AdminBootstrapStatus {
  adminEmail: string;
  envPasswordConfigured: boolean;
  needsFirstRunSetup: boolean;
}

export interface CheckoutSessionInfo {
  orderId: string;
  preferenceId: string;
  checkoutUrl: string;
  planId: PlanId;
  planName: string;
  amountBRL: number;
  durationDays: number;
}

export type AuthModalMode = "login" | "register" | "admin";

interface PendingReturnInfo {
  status: string;
  ref?: string;
  paymentId?: string;
}

interface AuthContextValue {
  authReady: boolean;
  token: string | null;
  firebaseUid: string | null;
  user: AuthUser | null;
  entitlement: UserEntitlement | null;
  orders: UserOrder[];
  savedGenerations: SavedMarketingGeneration[];
  plans: CommercialPlan[];
  mercadoPagoStatus: MercadoPagoStatus;
  webhookUrl: string;
  bootstrapStatus: AdminBootstrapStatus | null;
  pendingReturn: PendingReturnInfo | null;
  clearPendingReturn: () => void;
  authModalOpen: boolean;
  authModalMode: AuthModalMode;
  openAuthModal: (mode?: AuthModalMode) => void;
  closeAuthModal: () => void;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  loginWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  claimAdminPassword: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  saveMarketingGeneration: (params: {
    toolId: string;
    toolTitle: string;
    promptSummary: string;
    resultText: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  removeSavedGeneration: (generationId: string) => Promise<void>;
  startCheckout: (
    planId: PlanId
  ) => Promise<{ ok: boolean; checkout?: CheckoutSessionInfo; error?: string }>;
  syncPayment: (params?: {
    orderId?: string;
    paymentId?: string;
  }) => Promise<{ ok: boolean; activated?: boolean; message?: string; error?: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  // Session token held strictly in memory (never stored in localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [entitlement, setEntitlement] = useState<UserEntitlement | null>(null);
  const [orders, setOrders] = useState<UserOrder[]>([]);
  const [savedGenerations, setSavedGenerations] = useState<SavedMarketingGeneration[]>([]);
  const [plans, setPlans] = useState<CommercialPlan[]>(COMMERCIAL_PLANS);
  const [mercadoPagoStatus, setMercadoPagoStatus] = useState<MercadoPagoStatus>({
    accessTokenConfigured: false,
    webhookSecretConfigured: false,
    readyForProduction: false,
  });
  const [webhookUrl, setWebhookUrl] = useState<string>("");
  const [bootstrapStatus, setBootstrapStatus] = useState<AdminBootstrapStatus | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>("login");
  const [pendingReturn, setPendingReturn] = useState<PendingReturnInfo | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const mpStatus = params.get("mp_status") || params.get("collection_status");
    const ref = params.get("ref") || params.get("external_reference") || undefined;
    const paymentId = params.get("payment_id") || params.get("collection_id") || undefined;
    if (mpStatus || ref || paymentId) {
      return { status: mpStatus || "pending", ref, paymentId };
    }
    return null;
  });

  const usingLocalSessionRef = useRef(false);

  // Load public plans catalog and admin bootstrap status
  useEffect(() => {
    void (async () => {
      try {
        const [plansRes, bootRes] = await Promise.all([
          fetch("/api/plans"),
          fetch("/api/auth/bootstrap-status"),
        ]);
        if (plansRes.ok) {
          const data = (await plansRes.json()) as {
            plans?: CommercialPlan[];
            mercadoPago?: MercadoPagoStatus;
            webhookUrl?: string;
          };
          if (Array.isArray(data.plans) && data.plans.length > 0) {
            setPlans(data.plans);
          }
          if (data.mercadoPago) {
            setMercadoPagoStatus(data.mercadoPago);
          }
          if (data.webhookUrl) {
            setWebhookUrl(data.webhookUrl);
          }
        }
        if (bootRes.ok) {
          const boot = (await bootRes.json()) as AdminBootstrapStatus;
          setBootstrapStatus(boot);
        }
      } catch {
        // Non-blocking startup metadata load
      }
    })();
  }, []);

  // Firebase Auth Readiness Gate & Cloud Firestore Profile/Library Sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);

      if (!fbUser) {
        if (!usingLocalSessionRef.current) {
          setToken(null);
          setUser(null);
          setEntitlement(null);
          setOrders([]);
          setSavedGenerations([]);
        }
        setAuthReady(true);
        return;
      }

      usingLocalSessionRef.current = false;
      try {
        const idToken = await fbUser.getIdToken();
        setToken(idToken);

        // Fetch authoritative server entitlement + orders using verified Firebase ID Token
        const meRes = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (meRes.ok) {
          const meData = (await meRes.json()) as {
            user?: AuthUser;
            entitlement?: UserEntitlement;
            orders?: UserOrder[];
          };
          if (meData.user) {
            setUser({
              ...meData.user,
              photoURL: fbUser.photoURL || undefined,
            });
          }
          if (meData.entitlement) setEntitlement(meData.entitlement);
          if (Array.isArray(meData.orders)) setOrders(meData.orders);
        }

        // Sync user profile & cloud library with Firestore (gated strictly on verified auth)
        if (fbUser.email && fbUser.emailVerified) {
          await syncUserProfileToFirestore({
            uid: fbUser.uid,
            displayName: fbUser.displayName || fbUser.email.split("@")[0] || "Usuário",
            email: fbUser.email,
            photoURL: fbUser.photoURL,
          });
          const savedList = await listSavedGenerationsFromFirestore(fbUser.uid);
          setSavedGenerations(savedList);
        }
      } catch (err) {
        console.error("[AuthContext] Firebase sync error:", err);
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  const resolveActiveBearerToken = useCallback(async (): Promise<string | null> => {
    if (auth.currentUser) {
      try {
        const freshToken = await auth.currentUser.getIdToken();
        setToken(freshToken);
        return freshToken;
      } catch {
        return token;
      }
    }
    return token;
  }, [token]);

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers || {});
      const activeToken = await resolveActiveBearerToken();
      if (activeToken) {
        headers.set("Authorization", `Bearer ${activeToken}`);
      }
      return fetch(input, { ...init, headers });
    },
    [resolveActiveBearerToken]
  );

  const openAuthModal = useCallback((mode: AuthModalMode = "login") => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const clearPendingReturn = useCallback(() => {
    setPendingReturn(null);
    if (typeof window !== "undefined") {
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, "", cleanUrl);
    }
  }, []);

  const applyLocalAuthPayload = (data: {
    token: string;
    user: AuthUser;
    entitlement: UserEntitlement;
    orders?: UserOrder[];
  }) => {
    usingLocalSessionRef.current = true;
    setToken(data.token);
    setUser(data.user);
    setEntitlement(data.entitlement);
    setOrders(Array.isArray(data.orders) ? data.orders : []);
    setAuthModalOpen(false);
  };

  const loginWithGoogle = useCallback(async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (!result.user) {
        return { ok: false, error: "Não foi possível autenticar com o Google." };
      }
      setAuthModalOpen(false);
      return { ok: true };
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        return { ok: false, error: "Login com Google cancelado." };
      }
      return {
        ok: false,
        error: "Não foi possível abrir o login com Google. Verifique se pop-ups estão liberados.",
      };
    }
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        entitlement?: UserEntitlement;
        orders?: UserOrder[];
        error?: string;
      };
      if (!res.ok || !data.token || !data.user || !data.entitlement) {
        return { ok: false, error: data.error || "Não foi possível entrar na sua conta." };
      }
      applyLocalAuthPayload({
        token: data.token,
        user: data.user,
        entitlement: data.entitlement,
        orders: data.orders,
      });
      return { ok: true };
    } catch {
      return { ok: false, error: "Erro de conexão ao tentar entrar." };
    }
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        entitlement?: UserEntitlement;
        orders?: UserOrder[];
        error?: string;
      };
      if (!res.ok || !data.token || !data.user || !data.entitlement) {
        return { ok: false, error: data.error || "Não foi possível criar sua conta." };
      }
      applyLocalAuthPayload({
        token: data.token,
        user: data.user,
        entitlement: data.entitlement,
        orders: data.orders,
      });
      return { ok: true };
    } catch {
      return { ok: false, error: "Erro de conexão ao criar conta." };
    }
  }, []);

  const claimAdminPassword = useCallback(async (email: string, password: string) => {
    try {
      const res = await fetch("/api/admin/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        entitlement?: UserEntitlement;
        orders?: UserOrder[];
        error?: string;
      };
      if (!res.ok || !data.token || !data.user || !data.entitlement) {
        return { ok: false, error: data.error || "Não foi possível definir a senha inicial." };
      }
      setBootstrapStatus((prev) => (prev ? { ...prev, needsFirstRunSetup: false } : null));
      applyLocalAuthPayload({
        token: data.token,
        user: data.user,
        entitlement: data.entitlement,
        orders: data.orders,
      });
      return { ok: true };
    } catch {
      return { ok: false, error: "Erro de conexão ao configurar o acesso administrativo." };
    }
  }, []);

  const logout = useCallback(async () => {
    usingLocalSessionRef.current = false;
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch {
      // Ignore signOut errors
    }
    setToken(null);
    setUser(null);
    setEntitlement(null);
    setOrders([]);
    setSavedGenerations([]);
  }, []);

  const refreshAccount = useCallback(async () => {
    const activeToken = await resolveActiveBearerToken();
    if (!activeToken) return;
    try {
      const res = await fetch("/api/auth/me", {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (res.status === 401) {
        await logout();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        user?: AuthUser;
        entitlement?: UserEntitlement;
        orders?: UserOrder[];
      };
      if (data.user) {
        setUser({
          ...data.user,
          photoURL: firebaseUser?.photoURL || undefined,
        });
      }
      if (data.entitlement) setEntitlement(data.entitlement);
      if (Array.isArray(data.orders)) setOrders(data.orders);
    } catch {
      // Ignore transient network errors
    }
  }, [resolveActiveBearerToken, logout, firebaseUser]);

  const saveMarketingGeneration = useCallback(
    async (params: {
      toolId: string;
      toolTitle: string;
      promptSummary: string;
      resultText: string;
    }) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        return {
          ok: false,
          error: "Entre com sua conta Google para salvar conteúdos na biblioteca em nuvem.",
        };
      }
      try {
        const created = await saveGenerationToFirestore({
          uid: firebaseUser.uid,
          toolId: params.toolId,
          toolTitle: params.toolTitle,
          promptSummary: params.promptSummary,
          resultText: params.resultText,
        });
        setSavedGenerations((prev) => [created, ...prev].slice(0, 25));
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: "Não foi possível salvar este conteúdo na nuvem agora.",
        };
      }
    },
    [firebaseUser]
  );

  const removeSavedGeneration = useCallback(
    async (generationId: string) => {
      if (!firebaseUser) return;
      await deleteSavedGenerationFromFirestore(firebaseUser.uid, generationId);
      setSavedGenerations((prev) => prev.filter((item) => item.id !== generationId));
    },
    [firebaseUser]
  );

  const startCheckout = useCallback(
    async (planId: PlanId) => {
      const activeToken = await resolveActiveBearerToken();
      if (!activeToken) {
        return { ok: false, error: "Faça login ou crie sua conta antes de contratar um plano." };
      }
      try {
        const res = await fetch("/api/billing/checkout", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${activeToken}`,
          },
          body: JSON.stringify({ planId }),
        });
        const data = (await res.json()) as CheckoutSessionInfo & { error?: string };
        if (!res.ok || !data.checkoutUrl) {
          return { ok: false, error: data.error || "Erro ao criar checkout no Mercado Pago." };
        }
        await refreshAccount();
        return { ok: true, checkout: data };
      } catch {
        return { ok: false, error: "Falha de conexão ao iniciar o checkout no Mercado Pago." };
      }
    },
    [resolveActiveBearerToken, refreshAccount]
  );

  const syncPayment = useCallback(
    async (params?: { orderId?: string; paymentId?: string }) => {
      const activeToken = await resolveActiveBearerToken();
      if (!activeToken) {
        return { ok: false, error: "Faça login na sua conta para verificar seu pagamento." };
      }
      try {
        const res = await fetch("/api/billing/sync-payment", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${activeToken}`,
          },
          body: JSON.stringify(params || {}),
        });
        const data = (await res.json()) as {
          activated?: boolean;
          message?: string;
          entitlement?: UserEntitlement;
          orders?: UserOrder[];
          error?: string;
        };
        if (!res.ok) {
          return { ok: false, error: data.error || "Não foi possível consultar o pagamento." };
        }
        if (data.entitlement) setEntitlement(data.entitlement);
        if (Array.isArray(data.orders)) setOrders(data.orders);
        return {
          ok: true,
          activated: Boolean(data.activated),
          message: data.message,
        };
      } catch {
        return { ok: false, error: "Erro de conexão ao verificar pagamento." };
      }
    },
    [resolveActiveBearerToken]
  );

  // Automatically sync returning Mercado Pago payment once authenticated
  useEffect(() => {
    if (token && pendingReturn && (pendingReturn.paymentId || pendingReturn.ref)) {
      void (async () => {
        await syncPayment({
          orderId: pendingReturn.ref,
          paymentId: pendingReturn.paymentId,
        });
      })();
    }
  }, [token, pendingReturn, syncPayment]);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        token,
        firebaseUid: firebaseUser?.uid ?? null,
        user,
        entitlement,
        orders,
        savedGenerations,
        plans,
        mercadoPagoStatus,
        webhookUrl,
        bootstrapStatus,
        pendingReturn,
        clearPendingReturn,
        authModalOpen,
        authModalMode,
        openAuthModal,
        closeAuthModal,
        authFetch,
        loginWithGoogle,
        login,
        register,
        claimAdminPassword,
        logout,
        refreshAccount,
        saveMarketingGeneration,
        removeSavedGeneration,
        startCheckout,
        syncPayment,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth deve ser usado dentro de AuthProvider.");
  }
  return ctx;
}
