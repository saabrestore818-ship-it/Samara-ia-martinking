import React from "react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Ocorreu um erro inesperado na interface.",
    };
  }

  componentDidCatch(error: Error) {
    console.error("[ErrorBoundary]", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#000000] px-4 text-[#FAF7FF]">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#09090D] p-7 text-center">
            <p className="text-xs font-medium text-[#E5C76B]">Samara IA Marketing</p>
            <h1 className="mt-2 font-display text-2xl font-semibold text-white">
              Algo inesperado aconteceu
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#BFB4D6]">
              Não foi possível concluir a última operação. Recarregue a página para continuar usando
              a plataforma com segurança.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center justify-center rounded-lg bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#0A0710] hover:bg-[#E7CA6E] cursor-pointer"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
