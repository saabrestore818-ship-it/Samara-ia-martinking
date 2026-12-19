import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { VoiceStyleId } from "../data/marketingData";
import { useAuth } from "../context/AuthContext";

interface VoiceAudioPlayerProps {
  text: string;
  voiceStyle?: VoiceStyleId;
  fileNamePrefix?: string;
  compact?: boolean;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  return `${mins}:${rem.toString().padStart(2, "0")}`;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binaryStr = atob(base64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function VoiceAudioPlayer({
  text,
  voiceStyle = "estrategista",
  fileNamePrefix = "samara-ia-audio",
  compact = false,
}: VoiceAudioPlayerProps) {
  const { authFetch } = useAuth();
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [truncatedNotice, setTruncatedNotice] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastGeneratedKeyRef = useRef<string>("");

  // Revoke object URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  // Reset if text or voice style changes after generation
  useEffect(() => {
    const key = `${voiceStyle}::${text}`;
    if (lastGeneratedKeyRef.current && lastGeneratedKeyRef.current !== key) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setStatus("idle");
      setErrorMessage("");
      setAudioUrl(null);
    }
  }, [text, voiceStyle]);

  // Sync audio element volume/mute state
  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.volume = isMuted ? 0 : volume;
      el.muted = isMuted;
    }
  }, [volume, isMuted, audioUrl]);

  // Audio is NEVER generated automatically — strictly on explicit user click on "Gerar áudio"
  const generateAudio = async () => {
    if (!text.trim() || status === "loading") return;
    setStatus("loading");
    setErrorMessage("");

    try {
      const response = await authFetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voiceStyle }),
      });

      const data = (await response.json()) as {
        audioBase64?: string;
        mimeType?: string;
        truncated?: boolean;
        error?: string;
      };

      if (!response.ok || !data.audioBase64) {
        throw new Error(data.error || "Não foi possível gerar o áudio agora.");
      }

      const blob = base64ToBlob(data.audioBase64, data.mimeType || "audio/wav");
      const url = URL.createObjectURL(blob);

      lastGeneratedKeyRef.current = `${voiceStyle}::${text}`;
      setTruncatedNotice(Boolean(data.truncated));
      setAudioUrl(url);
      setStatus("ready");
    } catch (err: unknown) {
      setStatus("error");
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Erro ao gerar áudio em português. Tente novamente."
      );
    }
  };

  const togglePlayback = () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
    } else {
      el.play().catch(() => {
        setErrorMessage("Clique novamente para iniciar a reprodução do áudio.");
      });
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    if (!el) return;
    const nextTime = Number(e.target.value);
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVol = Number(e.target.value);
    setVolume(nextVol);
    if (nextVol > 0 && isMuted) {
      setIsMuted(false);
    } else if (nextVol === 0 && !isMuted) {
      setIsMuted(true);
    }
  };

  const handleToggleMute = () => {
    setIsMuted((prev) => !prev);
  };

  const handleDownload = () => {
    if (!audioUrl) return;
    const a = document.createElement("a");
    a.href = audioUrl;
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    a.download = `${fileNamePrefix}-${stamp}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  if (status === "idle") {
    return (
      <button
        type="button"
        onClick={() => void generateAudio()}
        className={`inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#0C0C10] text-xs font-medium text-[#F1DC97] transition-colors hover:border-[#D4AF37]/75 hover:bg-[#15121E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? "px-3.5 py-1.5" : "px-4 py-2"
        }`}
      >
        <Volume2 className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
        <span>Gerar áudio</span>
      </button>
    );
  }

  if (status === "loading") {
    return (
      <div className="inline-flex items-center gap-2.5 rounded-lg border border-[#7C3AED]/40 bg-[#0C0C10] px-3.5 py-2 text-xs text-[#DDD1F5]">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4AF37]" aria-hidden="true" />
        <span>Gerando narração feminina em português...</span>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-red-400/30 bg-red-950/30 px-3 py-2 text-xs text-red-200">
        <span className="inline-flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-300" aria-hidden="true" />
          <span>{errorMessage}</span>
        </span>
        <button
          type="button"
          onClick={() => void generateAudio()}
          className="inline-flex items-center gap-1.5 rounded-md border border-red-300/30 bg-red-900/40 px-2.5 py-1 text-xs font-medium text-red-100 transition-colors hover:bg-red-900/70 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Tentar novamente</span>
        </button>
      </div>
    );
  }

  return (
    <div className="w-full rounded-xl border border-[#D4AF37]/30 bg-[#09090C] px-3.5 py-3">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={togglePlayback}
          aria-label={isPlaying ? "Pausar áudio" : "Reproduzir áudio"}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#D4AF37] text-[#0D0916] transition-colors hover:bg-[#E5C76B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4 translate-x-[1px] fill-current" aria-hidden="true" />
          )}
        </button>

        <div className="flex min-w-[140px] flex-1 flex-col gap-1">
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(currentTime, duration || 1)}
            onChange={handleSeek}
            aria-label="Controle de progresso do áudio"
            className="h-1.5 w-full cursor-pointer accent-[#D4AF37]"
          />
          <div className="flex items-center justify-between text-[11px] text-[#AEA3C8] tabular-nums">
            <span>{isPlaying ? "Reproduzindo narração" : "Áudio pronto em PT-BR"}</span>
            <span>
              {formatSeconds(currentTime)} / {formatSeconds(duration)}
            </span>
          </div>
        </div>

        {/* Volume / Mute control */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={isMuted ? "Ativar som" : "Silenciar áudio"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#D8CFE9] transition-colors hover:border-[#D4AF37]/45 hover:text-white cursor-pointer"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={isMuted ? 0 : volume}
            onChange={handleVolumeChange}
            aria-label="Controle de volume do áudio"
            className="hidden h-1.5 w-16 cursor-pointer accent-[#D4AF37] sm:block"
          />
        </div>

        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#F2ECF9] transition-colors hover:border-[#D4AF37]/50 hover:text-[#F1DC97] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
          <span>Baixar áudio</span>
        </button>
      </div>

      {truncatedNotice && (
        <p className="mt-2 text-[11px] text-[#AEA3C8]">
          Áudio sintetizado com o resumo principal da resposta para manter a reprodução fluida.
        </p>
      )}
    </div>
  );
}
