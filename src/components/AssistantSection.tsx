import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  History,
  Loader2,
  Lock,
  MessageSquarePlus,
  Mic,
  RotateCcw,
  SendHorizontal,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import {
  CHAT_STARTER_PROMPTS,
  VOICE_STYLE_OPTIONS,
  type VoiceStyleId,
} from "../data/marketingData";
import { useAuth } from "../context/AuthContext";
import { RichTextRenderer } from "./RichTextRenderer";
import { VoiceAudioPlayer } from "./VoiceAudioPlayer";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  sentAsAudio?: boolean;
  userAudioUrl?: string;
}

export interface ConversationThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

interface AssistantSectionProps {
  pendingPrompt: { id: number; text: string } | null;
  onPendingPromptConsumed: () => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}

const STORAGE_KEY_THREADS = "samara_ia_chat_threads_v2";
const STORAGE_KEY_ACTIVE_ID = "samara_ia_active_thread_id_v2";
const LEGACY_STORAGE_KEY_MESSAGES = "samara_ia_chat_messages_v1";
const LEGACY_STORAGE_KEY_CONV_ID = "samara_ia_chat_conv_id_v1";
const MAX_SAVED_THREADS = 25;

function createWelcomeMessage(): ChatMessage {
  return {
    id: "welcome-samara",
    role: "assistant",
    content:
      "Olá! Eu sou a **Samara IA Marketing**. Estou pronta para ajudar você com estratégias de **marketing digital, vendas, TikTok Shop, marketing de afiliados, Instagram, WhatsApp, anúncios, criação de vídeos, copywriting, campanhas publicitárias e empreendedorismo**.\n\nDigite sua mensagem ou grave uma pergunta pelo microfone — respondo sempre por texto em português brasileiro, e você pode clicar em **Gerar áudio** abaixo de qualquer resposta quando quiser ouvi-la.",
    createdAt: new Date().toISOString(),
  };
}

function createConversationId(): string {
  return `conv_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function createNewThread(): ConversationThread {
  return {
    id: createConversationId(),
    title: "Nova conversa",
    updatedAt: new Date().toISOString(),
    messages: [createWelcomeMessage()],
  };
}

function deriveThreadTitle(messages: ChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user" && m.content.trim().length > 0);
  if (!firstUser) return "Nova conversa";
  const clean = firstUser.content.replace(/\s+/g, " ").trim();
  return clean.length > 48 ? clean.slice(0, 48).trim() + "…" : clean;
}

function formatThreadTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function stripTransientFields(messages: ChatMessage[]): ChatMessage[] {
  return messages.slice(-40).map(({ userAudioUrl: _u, ...rest }) => rest);
}

function loadInitialThreads(): { threads: ConversationThread[]; activeId: string } {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_THREADS);
    if (saved) {
      const parsed = JSON.parse(saved) as ConversationThread[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const savedActive = localStorage.getItem(STORAGE_KEY_ACTIVE_ID);
        const validActive =
          savedActive && parsed.some((t) => t.id === savedActive)
            ? savedActive
            : parsed[0].id;
        return { threads: parsed, activeId: validActive };
      }
    }

    // Migrate legacy single-conversation storage seamlessly if present
    const legacyMsgsRaw = localStorage.getItem(LEGACY_STORAGE_KEY_MESSAGES);
    if (legacyMsgsRaw) {
      const legacyMsgs = JSON.parse(legacyMsgsRaw) as ChatMessage[];
      if (Array.isArray(legacyMsgs) && legacyMsgs.length > 0) {
        const legacyId =
          localStorage.getItem(LEGACY_STORAGE_KEY_CONV_ID) || createConversationId();
        const migrated: ConversationThread = {
          id: legacyId,
          title: deriveThreadTitle(legacyMsgs),
          updatedAt: new Date().toISOString(),
          messages: legacyMsgs,
        };
        return { threads: [migrated], activeId: migrated.id };
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const initial = createNewThread();
  return { threads: [initial], activeId: initial.id };
}

export function AssistantSection({
  pendingPrompt,
  onPendingPromptConsumed,
  inputRef,
}: AssistantSectionProps) {
  const { authFetch, user, entitlement, openAuthModal } = useAuth();
  const hasAiAccess = Boolean(entitlement?.hasAccess);

  const [initialState] = useState(loadInitialThreads);
  const [threads, setThreads] = useState<ConversationThread[]>(initialState.threads);
  const [activeThreadId, setActiveThreadId] = useState<string>(initialState.activeId);
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);

  const activeThread =
    threads.find((t) => t.id === activeThreadId) || threads[0] || createNewThread();
  const messages = activeThread.messages;
  const conversationId = activeThread.id;

  const [inputValue, setInputValue] = useState("");
  const [voiceStyle, setVoiceStyle] = useState<VoiceStyleId>("estrategista");
  const [isStreaming, setIsStreaming] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef(false);
  const threadsRef = useRef<ConversationThread[]>(threads);
  threadsRef.current = threads;
  const activeIdRef = useRef<string>(activeThreadId);
  activeIdRef.current = activeThreadId;

  // Persist conversation history to localStorage without transient blob URLs
  useEffect(() => {
    try {
      const serializable: ConversationThread[] = threads
        .slice(0, MAX_SAVED_THREADS)
        .map((t) => ({
          ...t,
          messages: stripTransientFields(t.messages),
        }));
      localStorage.setItem(STORAGE_KEY_THREADS, JSON.stringify(serializable));
      localStorage.setItem(STORAGE_KEY_ACTIVE_ID, activeThreadId);
    } catch {
      // Ignore storage quota issues
    }
  }, [threads, activeThreadId]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, isStreaming, isTranscribing]);

  // Cleanup active media stream & timer on unmount
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const updateThreadMessages = (
    targetId: string,
    updater: (prevMsgs: ChatMessage[]) => ChatMessage[]
  ) => {
    setThreads((prevThreads) => {
      const nowIso = new Date().toISOString();
      const updated = prevThreads.map((t) => {
        if (t.id !== targetId) return t;
        const nextMsgs = updater(t.messages);
        return {
          ...t,
          title: deriveThreadTitle(nextMsgs),
          updatedAt: nowIso,
          messages: nextMsgs,
        };
      });
      return updated;
    });
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const base64 = result.includes(",") ? result.split(",")[1] : result;
        resolve(base64);
      };
      reader.onerror = () => reject(new Error("Falha ao ler o arquivo de áudio."));
      reader.readAsDataURL(blob);
    });

  const formatTimer = (sec: number): string => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const stopRecordingTracks = () => {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const transcribeAndSendAudio = async (blob: Blob, mimeType: string) => {
    if (!hasAiAccess) {
      setErrorBanner(
        !user
          ? "Entre na sua conta ou contrate um plano para enviar áudios à Samara IA Marketing."
          : entitlement?.status === "expired"
            ? "Seu acesso expirou. Renove seu plano na seção Planos para continuar enviando áudios."
            : "Contrate o Plano Teste ou o Plano Avançado para liberar o envio de áudio."
      );
      if (!user) openAuthModal("login");
      return;
    }

    if (blob.size < 400) {
      setErrorBanner("O áudio ficou muito curto. Tente gravar falando por pelo menos 1 segundo.");
      return;
    }
    if (blob.size > 10 * 1024 * 1024) {
      setErrorBanner("O arquivo de áudio excede o limite de 10 MB. Envie um áudio mais curto.");
      return;
    }

    setErrorBanner(null);
    setIsTranscribing(true);

    try {
      const audioBase64 = await blobToBase64(blob);
      const response = await authFetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType: mimeType || blob.type || "audio/webm",
        }),
      });

      const data = (await response.json()) as { transcript?: string; error?: string };
      if (!response.ok || !data.transcript) {
        throw new Error(data.error || "Não foi possível transcrever o áudio enviado.");
      }

      const audioObjectUrl = URL.createObjectURL(blob);
      setIsTranscribing(false);
      // Respond ALWAYS by text first; audio is generated strictly when user clicks "Gerar áudio"
      await sendMessage(data.transcript, {
        sentAsAudio: true,
        userAudioUrl: audioObjectUrl,
      });
    } catch (err: unknown) {
      setIsTranscribing(false);
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Erro ao processar o áudio. Tente gravar novamente ou enviar em texto."
      );
    }
  };

  const handleStartRecording = async () => {
    if (isStreaming || isTranscribing || isRecording) return;
    setErrorBanner(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErrorBanner(
        "Seu navegador não suporta gravação direta de microfone. Use o botão ao lado para enviar um arquivo de áudio."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const supportedType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelRecordingRef.current;
        const mime = recorder.mimeType || supportedType || "audio/webm";
        const recordedBlob = new Blob(audioChunksRef.current, { type: mime });
        audioChunksRef.current = [];
        stopRecordingTracks();

        if (!wasCancelled) {
          void transcribeAndSendAudio(recordedBlob, mime);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: unknown) {
      stopRecordingTracks();
      const errName = err instanceof Error ? err.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        setErrorBanner(
          "Permissão de microfone negada. Libere o microfone no navegador ou use o botão para enviar um arquivo de áudio."
        );
      } else {
        setErrorBanner(
          "Não foi possível acessar o microfone. Verifique o dispositivo ou envie um arquivo de áudio."
        );
      }
    }
  };

  const handleStopAndSendRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      cancelRecordingRef.current = false;
      recorder.stop();
    } else {
      stopRecordingTracks();
    }
  };

  const handleCancelRecording = () => {
    const recorder = mediaRecorderRef.current;
    cancelRecordingRef.current = true;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      stopRecordingTracks();
    }
  };

  const handleAudioFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void transcribeAndSendAudio(file, file.type || "audio/mp3");
  };

  const sendMessage = async (
    rawText: string,
    options?: { sentAsAudio?: boolean; userAudioUrl?: string }
  ) => {
    const trimmed = rawText.trim();
    if (!trimmed || isStreaming) return;

    if (!hasAiAccess) {
      setErrorBanner(
        !user
          ? "Entre na sua conta ou contrate um plano para conversar com a Samara IA Marketing."
          : entitlement?.status === "expired"
            ? "Seu acesso expirou. Renove seu plano na seção Planos para continuar conversando."
            : "Contrate o Plano Teste ou o Plano Avançado para liberar a inteligência artificial."
      );
      if (!user) {
        openAuthModal("login");
      }
      return;
    }

    const targetThreadId = activeIdRef.current;
    const currentThread =
      threadsRef.current.find((t) => t.id === targetThreadId) || threadsRef.current[0];
    const currentMessages = currentThread?.messages || [];

    setErrorBanner(null);
    setLastFailedPrompt(null);
    setInputValue("");

    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      role: "user",
      content: trimmed,
      createdAt: new Date().toISOString(),
      sentAsAudio: options?.sentAsAudio,
      userAudioUrl: options?.userAudioUrl,
    };

    const assistantMsgId = `assistant_${Date.now() + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      createdAt: new Date().toISOString(),
    };

    const historyPayload = [
      ...currentMessages
        .filter((m) => m.id !== "welcome-samara" && m.content.trim().length > 0)
        .map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: trimmed },
    ];

    updateThreadMessages(targetThreadId, (prev) => [...prev, userMsg, placeholderAssistant]);
    setIsStreaming(true);

    try {
      const response = await authFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: historyPayload,
          conversationId: targetThreadId,
          voiceStyle,
        }),
      });

      if (!response.ok) {
        let errText = "Não foi possível obter resposta da Samara IA agora.";
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) errText = errJson.error;
        } catch {
          // Use default
        }
        throw new Error(errText);
      }

      if (!response.body) {
        throw new Error("O servidor não retornou fluxo de resposta.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const evt of events) {
          const line = evt.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;

          const jsonStr = line.slice(6).trim();
          if (!jsonStr) continue;

          const payload = JSON.parse(jsonStr) as {
            type: "delta" | "done" | "error";
            text?: string;
            conversationId?: string;
            error?: string;
          };

          if (payload.type === "error") {
            throw new Error(payload.error || "Erro durante a resposta da IA.");
          }

          if (payload.type === "delta" && payload.text) {
            accumulated += payload.text;
            const snapshot = accumulated;
            updateThreadMessages(targetThreadId, (prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, content: snapshot } : m))
            );
          }

          if (payload.type === "done") {
            const finalText = payload.text || accumulated;
            updateThreadMessages(targetThreadId, (prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, content: finalText } : m))
            );
          }
        }
      }

      if (!accumulated.trim()) {
        updateThreadMessages(targetThreadId, (prev) => {
          const target = prev.find((m) => m.id === assistantMsgId);
          if (target && target.content.trim().length > 0) return prev;
          return prev.filter((m) => m.id !== assistantMsgId);
        });
      }
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error
          ? err.message
          : "Falha ao conectar com a assistente. Tente novamente.";
      setErrorBanner(errMsg);
      setLastFailedPrompt(trimmed);
      updateThreadMessages(targetThreadId, (prev) =>
        prev.filter((m) => m.id !== assistantMsgId || m.content.trim().length > 0)
      );
    } finally {
      setIsStreaming(false);
    }
  };

  // Handle incoming handoff prompts (from Specialties or Marketing Tools)
  useEffect(() => {
    if (pendingPrompt && pendingPrompt.text.trim()) {
      const promptText = pendingPrompt.text;
      onPendingPromptConsumed();
      void sendMessage(promptText);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  const handleNewConversation = () => {
    if (isStreaming || isTranscribing) return;
    // Reuse current thread if it has no user messages yet
    const hasUserMsg = activeThread.messages.some((m) => m.role === "user");
    if (!hasUserMsg) {
      setErrorBanner(null);
      setLastFailedPrompt(null);
      setShowHistoryMobile(false);
      return;
    }

    const nextThread = createNewThread();
    setThreads((prev) => [nextThread, ...prev].slice(0, MAX_SAVED_THREADS));
    setActiveThreadId(nextThread.id);
    setErrorBanner(null);
    setLastFailedPrompt(null);
    setShowHistoryMobile(false);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const handleSelectThread = (id: string) => {
    if (isStreaming || isTranscribing) return;
    setActiveThreadId(id);
    setErrorBanner(null);
    setLastFailedPrompt(null);
    setShowHistoryMobile(false);
  };

  const handleDeleteThread = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isStreaming || isTranscribing) return;

    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (remaining.length === 0) {
        const fresh = createNewThread();
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (activeThreadId === id) {
        setActiveThreadId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // Clipboard fallback not critical
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(inputValue);
    }
  };

  const savedThreadsCount = threads.filter((t) =>
    t.messages.some((m) => m.role === "user")
  ).length;

  return (
    <section
      id="assistente"
      className="border-b border-white/10 bg-[#040406] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Editorial Header */}
        <div className="max-w-3xl">
          <p className="text-sm font-medium text-[#E5C76B]">
            01. Assistente Virtual Inteligente
          </p>
          <h2 className="headline-balance mt-2 font-display text-3xl font-semibold tracking-tight text-[#FAF7FF] sm:text-4xl">
            Converse com a Samara IA Marketing por texto ou áudio.
          </h2>
          <p className="mt-4 text-base leading-[1.7] text-[#C8BEDC]">
            Escreva sua pergunta ou grave pelo microfone: a Samara transcreve seu áudio, entende o
            contexto completo da conversa e responde sempre por texto em português brasileiro. O
            áudio da resposta só é criado quando você clicar em{" "}
            <strong className="font-semibold text-[#F3DC94]">Gerar áudio</strong>.
          </p>
        </div>

        {/* Two-column website studio layout */}
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Editorial Column: Voice Profile, Conversation History & Starters */}
          <div className="space-y-6 lg:col-span-4">
            {/* Voice Style Selector (NO auto-audio generation) */}
            <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5 sm:p-6">
              <h3 className="text-sm font-semibold text-[#F6F1FC]">
                Estilo da consultoria e da voz feminina
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#ACA0C6]">
                Define o tom estratégico do texto e da narração feminina em português quando você
                clicar em <strong className="text-[#E5C76B]">Gerar áudio</strong>.
              </p>

              <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-lg bg-[#040406] p-1">
                {VOICE_STYLE_OPTIONS.map((option) => {
                  const active = voiceStyle === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setVoiceStyle(option.id)}
                      className={`rounded-md px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? "bg-[#7C3AED] text-white"
                          : "text-[#B8ADD2] hover:text-white"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <p className="mt-3 text-xs text-[#C7BDDD]">
                {VOICE_STYLE_OPTIONS.find((v) => v.id === voiceStyle)?.description}
              </p>

              <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-4 text-[11px] text-[#BFB4D6]">
                <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                <span>Áudio sob demanda — nunca gerado automaticamente.</span>
              </div>
            </div>

            {/* Conversation History Panel (always visible on desktop, toggleable on mobile) */}
            <div
              className={`rounded-xl border border-white/10 bg-[#0B0B0F] p-5 sm:p-6 ${
                showHistoryMobile ? "block" : "hidden lg:block"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-[#F6F1FC]">
                  <History className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                  <span>Histórico de conversas</span>
                </h3>
                <span className="text-[11px] text-[#9C91B8] tabular-nums">
                  {savedThreadsCount} {savedThreadsCount === 1 ? "conversa" : "conversas"}
                </span>
              </div>

              <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {threads.map((thread) => {
                  const isActive = thread.id === conversationId;
                  const userMsgCount = thread.messages.filter((m) => m.role === "user").length;
                  return (
                    <div
                      key={thread.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectThread(thread.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectThread(thread.id);
                        }
                      }}
                      className={`group flex items-start justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        isActive
                          ? "border-[#D4AF37]/60 bg-[#151020] text-[#FAF7FF]"
                          : "border-white/5 bg-[#07070A] text-[#C8BEDC] hover:border-[#7C3AED]/45 hover:bg-[#100D17]"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{thread.title}</p>
                        <p className="mt-0.5 text-[10px] text-[#9388AC] tabular-nums">
                          {userMsgCount === 0
                            ? "Sem perguntas ainda"
                            : `${userMsgCount} ${userMsgCount === 1 ? "pergunta" : "perguntas"}`}{" "}
                          · {formatThreadTime(thread.updatedAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteThread(thread.id, e)}
                        aria-label={`Excluir conversa ${thread.title}`}
                        className="shrink-0 rounded p-1 text-[#82779C] transition-colors hover:bg-red-950/50 hover:text-red-200 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Suggested Prompts */}
            <div className="rounded-xl border border-white/10 bg-[#0B0B0F] p-5 sm:p-6">
              <h3 className="text-sm font-semibold text-[#F6F1FC]">
                Sugestões para começar agora
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#ACA0C6]">
                Clique em qualquer tema abaixo para enviar imediatamente à Samara IA.
              </p>

              <div className="mt-4 divide-y divide-white/10">
                {CHAT_STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => void sendMessage(item.prompt)}
                    className="group block w-full py-3.5 text-left transition-colors first:pt-1 last:pb-0 disabled:opacity-50 cursor-pointer"
                  >
                    <span className="block text-[11px] text-[#D4AF37]">
                      {item.category}
                    </span>
                    <span className="mt-1 block text-sm font-medium text-[#ECE5F8] transition-colors group-hover:text-[#F3DC94]">
                      {item.title}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Interactive Conversation Canvas */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0B0B0F] lg:col-span-8">
            {/* Conversation Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-semibold text-[#FAF7FF] sm:text-lg">
                  {activeThread.title === "Nova conversa"
                    ? "Sessão de Consultoria — Samara IA"
                    : activeThread.title}
                </h3>
                <p className="mt-0.5 text-[11px] text-[#A59AC1] sm:text-xs">
                  Contexto contínuo · Respostas em texto PT-BR · Áudio sob demanda
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowHistoryMobile((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#D5CBE8] transition-colors hover:border-[#D4AF37]/50 hover:text-[#F3DC94] lg:hidden whitespace-nowrap cursor-pointer"
                >
                  <History className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span>Histórico</span>
                </button>

                <button
                  type="button"
                  onClick={handleNewConversation}
                  disabled={isStreaming || isTranscribing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#120F0A] px-3 py-1.5 text-xs font-medium text-[#F3DC94] transition-colors hover:border-[#D4AF37] hover:bg-[#1A150C] disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Nova conversa</span>
                </button>
              </div>
            </div>

            {/* Messages Thread */}
            <div
              ref={scrollContainerRef}
              className="flex h-[460px] flex-col gap-5 overflow-y-auto px-4 py-5 sm:h-[520px] sm:gap-6 sm:px-6 sm:py-6"
            >
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const isEmptyStreaming = !isUser && !msg.content && isStreaming;

                return (
                  <article
                    key={msg.id}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    <div className="mb-1.5 flex items-center gap-2 text-xs text-[#9D92B8]">
                      <span className={isUser ? "text-[#C5B9DF]" : "font-medium text-[#E5C76B]"}>
                        {isUser ? "Você" : "Samara IA Marketing"}
                      </span>
                    </div>

                    <div
                      className={`max-w-[94%] rounded-xl px-4 py-3.5 sm:max-w-[88%] sm:px-5 sm:py-4 ${
                        isUser
                          ? "border border-[#7C3AED]/35 bg-[#1B1330] text-[#F7F3FF]"
                          : "border border-white/10 bg-[#111116] text-[#EAE3F5]"
                      }`}
                    >
                      {isEmptyStreaming ? (
                        <div className="flex items-center gap-2.5 text-sm text-[#CFC4E6]">
                          <Loader2 className="h-4 w-4 animate-spin text-[#D4AF37]" aria-hidden="true" />
                          <span>Samara está elaborando sua resposta...</span>
                        </div>
                      ) : isUser ? (
                        <div className="space-y-2.5">
                          {msg.sentAsAudio && (
                            <div className="space-y-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E5C76B]">
                                <Mic className="h-3 w-3" aria-hidden="true" />
                                <span>Áudio enviado · Transcrição</span>
                              </span>
                              {msg.userAudioUrl && (
                                <audio
                                  src={msg.userAudioUrl}
                                  controls
                                  className="h-9 w-full max-w-xs"
                                />
                              )}
                            </div>
                          )}
                          <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
                            {msg.content}
                          </p>
                        </div>
                      ) : (
                        <RichTextRenderer content={msg.content} />
                      )}

                      {/* Assistant Actions: On-demand "Gerar áudio" button/player & Copy */}
                      {!isUser &&
                        msg.content.trim().length > 0 &&
                        !(isStreaming && msg.id === messages[messages.length - 1]?.id) && (
                          <div className="mt-4 flex flex-col gap-3 border-t border-white/10 pt-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2.5">
                              <div className="min-w-[140px] flex-1">
                                <VoiceAudioPlayer
                                  text={msg.content}
                                  voiceStyle={voiceStyle}
                                  fileNamePrefix="samara-resposta"
                                  compact
                                />
                              </div>

                              <button
                                type="button"
                                onClick={() => void handleCopy(msg.id, msg.content)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#D8CFE9] transition-colors hover:border-[#D4AF37]/40 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {copiedId === msg.id ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-[#E5C76B]" aria-hidden="true" />
                                    <span>Copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Copiar resposta</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Error Notice */}
            {errorBanner && (
              <div className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-400/35 bg-red-950/40 px-4 py-3 text-xs text-red-100 sm:mx-6">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
                  <span>{errorBanner}</span>
                </div>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={() => void sendMessage(lastFailedPrompt)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-red-300/35 bg-red-900/50 px-3 py-1 text-xs font-medium text-white hover:bg-red-900 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tentar novamente</span>
                  </button>
                )}
              </div>
            )}

            {/* Composer Form (Text + Voice Recording + Audio Upload) OR Access Gate */}
            {!hasAiAccess ? (
              <div className="border-t border-white/10 bg-[#060608] p-4 sm:p-6">
                <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#D4AF37]/40 bg-[#0D0A14] p-5 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3">
                    <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {!user
                          ? "Entre na sua conta ou contrate um plano para conversar com a Samara IA"
                          : entitlement?.status === "expired"
                            ? "Seu período contratado expirou — renove voluntariamente para liberar o chat"
                            : "Contrate um plano no Mercado Pago para liberar o chat por texto e áudio"}
                      </p>
                      <p className="mt-1 text-xs text-[#C2B8D8]">
                        Plano Teste R$ 59,99 (7 dias) ou Plano Avançado R$ 299,99 (25 dias) ·
                        Pagamento único sem renovação automática.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <a
                      href="#planos"
                      className="inline-flex items-center justify-center rounded-lg bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#0A0710] transition-colors hover:bg-[#E7CA6E] whitespace-nowrap shrink-0"
                    >
                      Ver planos
                    </a>
                    {!user && (
                      <button
                        type="button"
                        onClick={() => openAuthModal("login")}
                        className="inline-flex items-center justify-center rounded-lg border border-white/15 px-4 py-2.5 text-xs font-medium text-[#E5DDF5] transition-colors hover:border-[#D4AF37]/50 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Entrar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage(inputValue);
                }}
                className="border-t border-white/10 bg-[#060608] p-4 sm:p-5"
              >
                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleAudioFileSelected}
                  className="hidden"
                  aria-hidden="true"
                />

                {isRecording ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D4AF37]/45 bg-[#120D1B] px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#7C3AED] text-white">
                        <Mic className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-medium text-[#FAF7FF]">
                          Gravando seu áudio para a Samara...
                        </p>
                        <p className="text-xs text-[#C7BDDD] tabular-nums">
                          Tempo de gravação: {formatTimer(recordingSeconds)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCancelRecording}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/15 px-3.5 text-xs font-medium text-[#D6CDE8] transition-colors hover:border-white/35 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Cancelar</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleStopAndSendRecording}
                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D4AF37] px-4 text-xs font-semibold text-[#0B0714] transition-colors hover:bg-[#E7CA6E] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>Parar e enviar áudio</span>
                      </button>
                    </div>
                  </div>
                ) : isTranscribing ? (
                  <div className="flex items-center justify-center gap-3 rounded-lg border border-[#7C3AED]/40 bg-[#0E0B16] px-4 py-4 text-sm text-[#E5DDF5]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#D4AF37]" aria-hidden="true" />
                    <span>Transcrevendo seu áudio em português brasileiro...</span>
                  </div>
                ) : (
                  <>
                    <label htmlFor="samara-chat-input" className="sr-only">
                      Escreva sua mensagem ou grave um áudio para a Samara IA Marketing
                    </label>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                      <textarea
                        id="samara-chat-input"
                        ref={inputRef}
                        rows={2}
                        value={inputValue}
                        onChange={(e) => setInputValue(e.target.value)}
                        onKeyDown={handleKeyDown}
                        disabled={isStreaming}
                        placeholder="Digite sua pergunta sobre marketing, TikTok Shop, afiliados ou vendas... (Enter para enviar)"
                        className="min-h-[56px] max-h-40 flex-1 resize-y rounded-lg border border-white/15 bg-[#0C0C10] px-4 py-3 text-sm text-[#F7F3FF] placeholder:text-[#848094] focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                      />

                      <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleStartRecording()}
                          disabled={isStreaming}
                          title="Gravar mensagem de áudio pelo microfone"
                          aria-label="Gravar áudio"
                          className="inline-flex h-12 items-center justify-center gap-1.5 rounded-lg border border-[#7C3AED]/55 bg-[#150E26] px-3 text-xs font-medium text-[#EDE6FA] transition-colors hover:border-[#D4AF37]/65 hover:bg-[#1E1436] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                        >
                          <Mic className="h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                          <span>Gravar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => audioFileInputRef.current?.click()}
                          disabled={isStreaming}
                          title="Enviar um arquivo de áudio (MP3, WAV, OGG, M4A, WEBM)"
                          aria-label="Anexar arquivo de áudio"
                          className="inline-flex h-12 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#0C0C10] px-3 text-xs font-medium text-[#D8CFE9] transition-colors hover:border-[#D4AF37]/55 hover:text-[#F3DC94] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                        >
                          <Upload className="h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                          <span>Anexar</span>
                        </button>

                        <button
                          type="submit"
                          disabled={isStreaming || !inputValue.trim()}
                          className="inline-flex h-12 items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 text-sm font-semibold text-[#0B0714] transition-colors hover:bg-[#E7CA6E] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap cursor-pointer sm:px-5"
                        >
                          {isStreaming ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <>
                              <span>Enviar</span>
                              <SendHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#968BB2]">
                  <span>Envie por texto, microfone ou arquivo · Histórico salvo</span>
                  <span className="inline-flex items-center gap-1 text-[#CBBFE4]">
                    <Volume2 className="h-3 w-3 text-[#D4AF37]" aria-hidden="true" />
                    <span>Clique em &ldquo;Gerar áudio&rdquo; quando quiser ouvir</span>
                  </span>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
