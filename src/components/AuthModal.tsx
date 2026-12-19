import { useEffect, useState } from "react";
import { AlertCircle, KeyRound, Loader2, ShieldCheck, X } from "lucide-react";
import { useAuth, type AuthModalMode } from "../context/AuthContext";

export function AuthModal() {
  const {
    authModalOpen,
    authModalMode,
    closeAuthModal,
    loginWithGoogle,
    login,
    register,
    claimAdminPassword,
    bootstrapStatus,
  } = useAuth();

  const [mode, setMode] = useState<AuthModalMode>(authModalMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authModalOpen) {
      setMode(authModalMode);
      setError(null);
      setPassword("");
      setConfirmPassword("");
      if (authModalMode === "admin" && bootstrapStatus?.adminEmail) {
        setEmail(bootstrapStatus.adminEmail);
      } else if (authModalMode !== "admin" && email === bootstrapStatus?.adminEmail) {
        setEmail("");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authModalOpen, authModalMode]);

  if (!authModalOpen) return null;

  const isFirstRunAdminSetup =
    mode === "admin" && Boolean(bootstrapStatus?.needsFirstRunSetup);

  const handleGoogleSignIn = async () => {
    if (googleLoading || loading) return;
    setError(null);
    setGoogleLoading(true);
    const res = await loginWithGoogle();
    setGoogleLoading(false);
    if (!res.ok && res.error) {
      setError(res.error);
    }
  };

  const handleModeChange = (next: AuthModalMode) => {
    setMode(next);
    setError(null);
    setPassword("");
    setConfirmPassword("");
    if (next === "admin" && bootstrapStatus?.adminEmail) {
      setEmail(bootstrapStatus.adminEmail);
    } else if (next !== "admin" && email === bootstrapStatus?.adminEmail) {
      setEmail("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || googleLoading) return;
    setError(null);

    if (isFirstRunAdminSetup) {
      if (password.length < 8) {
        setError("Escolha uma senha de administrador com pelo menos 8 caracteres.");
        return;
      }
      if (password !== confirmPassword) {
        setError("As senhas digitadas não coincidem.");
        return;
      }
      setLoading(true);
      const res = await claimAdminPassword(email, password);
      setLoading(false);
      if (!res.ok) {
        setError(res.error || "Não foi possível configurar o acesso administrativo.");
      }
      return;
    }

    if (mode === "register") {
      if (name.trim().length < 2) {
        setError("Informe seu nome completo.");
        return;
      }
      if (password.length < 6) {
        setError("A senha deve ter pelo menos 6 caracteres.");
        return;
      }
      setLoading(true);
      const res = await register(name, email, password);
      setLoading(false);
      if (!res.ok) {
        setError(res.error || "Erro ao criar conta.");
      }
      return;
    }

    setLoading(true);
    const res = await login(email, password);
    setLoading(false);
    if (!res.ok) {
      setError(res.error || "E-mail ou senha inválidos.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-white/15 bg-[#09090D] p-6 sm:p-7">
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Fechar janela de acesso"
          className="absolute top-4 right-4 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-[#BFB4D6] transition-colors hover:border-[#D4AF37]/50 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <p className="text-xs font-medium text-[#E5C76B]">Samara IA Marketing</p>
        <h2
          id="auth-modal-title"
          className="mt-1 font-display text-2xl font-semibold text-[#FAF7FF]"
        >
          {mode === "register"
            ? "Criar conta de cliente"
            : mode === "admin"
              ? isFirstRunAdminSetup
                ? "Configurar senha do Administrador"
                : "Acesso do Administrador"
              : "Entrar na sua conta"}
        </h2>

        {/* Segmented mode selector */}
        <div className="mt-5 grid grid-cols-3 gap-1 rounded-lg bg-[#030305] p-1">
          <button
            type="button"
            onClick={() => handleModeChange("login")}
            className={`rounded-md px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === "login" ? "bg-[#7C3AED] text-white" : "text-[#B6ABD0] hover:text-white"
            }`}
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => handleModeChange("register")}
            className={`rounded-md px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === "register" ? "bg-[#7C3AED] text-white" : "text-[#B6ABD0] hover:text-white"
            }`}
          >
            Criar conta
          </button>
          <button
            type="button"
            onClick={() => handleModeChange("admin")}
            className={`rounded-md px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === "admin" ? "bg-[#D4AF37] text-[#0A0710]" : "text-[#B6ABD0] hover:text-white"
            }`}
          >
            Administrador
          </button>
        </div>

        {/* Google Sign-In for customers (Firebase Auth) */}
        {mode !== "admin" && (
          <div className="mt-4">
            <button
              type="button"
              disabled={googleLoading || loading}
              onClick={() => void handleGoogleSignIn()}
              className="inline-flex w-full items-center justify-center gap-2.5 rounded-lg border border-white/20 bg-white px-4 py-2.5 text-sm font-semibold text-[#0A0710] transition-colors hover:bg-[#F3EFFA] disabled:opacity-60 cursor-pointer"
            >
              {googleLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#7C3AED]" aria-hidden="true" />
              ) : (
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
              )}
              <span>{googleLoading ? "Conectando com Google..." : "Continuar com Google"}</span>
            </button>

            <div className="mt-4 flex items-center gap-3 text-[11px] text-[#7F7694]">
              <span className="h-px flex-1 bg-white/10" />
              <span>ou use e-mail e senha</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>
          </div>
        )}

        {isFirstRunAdminSetup && (
          <div className="mt-4 rounded-lg border border-[#D4AF37]/35 bg-[#120F07] p-3.5 text-xs leading-relaxed text-[#EAD89C]">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
              <p>
                Primeiro acesso administrativo: defina sua senha pessoal para liberar o painel de
                vendas e acesso gratuito permanente. Você também pode definir{" "}
                <strong className="font-semibold text-white">ADMIN_PASSWORD</strong> em Settings
                &gt; Secrets.
              </p>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          {mode === "register" && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1.5 block text-xs font-medium text-[#E0D8F0]"
              >
                Nome completo
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Mariana Silva"
                className="w-full rounded-lg border border-white/15 bg-[#040406] px-3.5 py-2.5 text-sm text-white placeholder:text-[#787487] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-xs font-medium text-[#E0D8F0]"
            >
              E-mail
            </label>
            <input
              id="auth-email"
              type="email"
              required
              readOnly={mode === "admin" && Boolean(bootstrapStatus?.adminEmail)}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seuemail@exemplo.com"
              className="w-full rounded-lg border border-white/15 bg-[#040406] px-3.5 py-2.5 text-sm text-white placeholder:text-[#787487] focus:border-[#D4AF37] focus:outline-none read-only:opacity-80"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-xs font-medium text-[#E0D8F0]"
            >
              {isFirstRunAdminSetup ? "Nova senha de administrador (mín. 8 caracteres)" : "Senha"}
            </label>
            <input
              id="auth-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-white/15 bg-[#040406] px-3.5 py-2.5 text-sm text-white placeholder:text-[#787487] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          {isFirstRunAdminSetup && (
            <div>
              <label
                htmlFor="auth-password-confirm"
                className="mb-1.5 block text-xs font-medium text-[#E0D8F0]"
              >
                Confirmar senha de administrador
              </label>
              <input
                id="auth-password-confirm"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-white/15 bg-[#040406] px-3.5 py-2.5 text-sm text-white placeholder:text-[#787487] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-400/35 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-100">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-3 text-sm font-semibold text-[#0A0710] transition-colors hover:bg-[#E7CA6E] disabled:opacity-55 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Verificando...</span>
              </>
            ) : (
              <>
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isFirstRunAdminSetup
                    ? "Definir senha e acessar como Administrador"
                    : mode === "register"
                      ? "Criar conta e escolher plano"
                      : mode === "admin"
                        ? "Entrar como Administrador"
                        : "Entrar na minha conta"}
                </span>
              </>
            )}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-[#948AA8]">
          {mode === "admin"
            ? "O administrador tem acesso gratuito permanente a todas as funções e métricas de vendas."
            : "Sua conta vincula seus pedidos e o controle de validade dos planos contratados no Mercado Pago."}
        </p>
      </div>
    </div>
  );
}
