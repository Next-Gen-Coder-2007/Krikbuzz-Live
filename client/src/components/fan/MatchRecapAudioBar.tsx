import { useCallback, useEffect, useRef, useState } from "react";
import {
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api, getApiErrorMessage } from "../../api/client.ts";
import { useMessage } from "../../context/MessageContext.tsx";

interface MatchRecapAudioBarProps {
  matchId: string;
}

const SPEED_OPTIONS = [0.75, 0.85, 1.0, 1.15, 1.25];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function MatchRecapAudioBar({ matchId }: MatchRecapAudioBarProps) {
  const [status, setStatus] = useState<"idle" | "loading" | "playing" | "paused">("idle");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1.0);
  const [muted, setMuted] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const { showError } = useMessage();

  const cleanup = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.ontimeupdate = null;
      audioRef.current.onloadedmetadata = null;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setLoaded(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  useEffect(() => {
    return cleanup;
  }, [matchId, cleanup]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, [muted]);

  const loadAndPlay = async () => {
    if (status === "playing" && audioRef.current) {
      audioRef.current.pause();
      setStatus("paused");
      return;
    }
    if (status === "paused" && audioRef.current) {
      void audioRef.current.play().then(() => setStatus("playing")).catch(() => {});
      return;
    }
    if (audioRef.current) {
      audioRef.current.currentTime = 0;
      void audioRef.current.play().then(() => setStatus("playing")).catch(() => {});
      return;
    }

    setStatus("loading");
    try {
      const { data } = await api.get<Blob>(`/matches/${matchId}/commentary/result-audio`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(data);
      const audio = new Audio(url);
      audio.playbackRate = speed;
      audio.muted = muted;
      objectUrlRef.current = url;
      audioRef.current = audio;

      audio.onloadedmetadata = () => {
        setDuration(audio.duration || 0);
        setLoaded(true);
      };
      audio.ontimeupdate = () => {
        setCurrentTime(audio.currentTime || 0);
      };
      audio.onended = () => {
        setStatus("idle");
        setCurrentTime(audio.duration || 0);
      };
      audio.onerror = () => {
        cleanup();
        setStatus("idle");
        showError("Could not play match wrap-up audio.");
      };

      await audio.play();
      setStatus("playing");
      setLoaded(true);
    } catch (err) {
      setStatus("idle");
      const maybeBlob = (err as { response?: { data?: unknown } })?.response?.data;
      if (maybeBlob instanceof Blob) {
        try {
          const parsed = JSON.parse(await maybeBlob.text()) as { error?: string };
          if (parsed.error) {
            showError(parsed.error);
            return;
          }
        } catch {
          // fall through
        }
      }
      showError(getApiErrorMessage(err, "Match wrap-up audio is not available right now."));
    }
  };

  const skipBy = (deltaSeconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const maxTime = Number.isFinite(audio.duration) ? audio.duration : duration;
    const next = Math.min(maxTime || 0, Math.max(0, audio.currentTime + deltaSeconds));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const handleSeek = (value: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = value;
    setCurrentTime(value);
  };

  return (
    <section className="rounded-2xl border border-[#DDD6FE] bg-[#F5F3FF] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#111827] text-[#FCD34D]">
            <Volume2 className="h-4 w-4" strokeWidth={2.25} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#111827]">
                Final Match Wrap-Up Audio
              </h3>
              <span className="inline-flex items-center gap-1 rounded-md bg-[#111827] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#FCD34D]">
                <Sparkles className="h-2.5 w-2.5" strokeWidth={2.25} />
                ElevenLabs HD
              </span>
            </div>
            <p className="truncate text-[11px] font-medium text-[#475569]">
              Post-match summary, winner, top performers & prediction leaderboard
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {loaded && (
            <>
              <button
                type="button"
                onClick={() => skipBy(-10)}
                aria-label="Rewind 10 seconds"
                title="Back 10s"
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#DDD6FE] bg-white px-2.5 text-[11px] font-bold text-[#4C1D95] hover:bg-[#EDE9FE] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.25} />
                10s
              </button>

              <button
                type="button"
                onClick={() => skipBy(10)}
                aria-label="Forward 10 seconds"
                title="Forward 10s"
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#DDD6FE] bg-white px-2.5 text-[11px] font-bold text-[#4C1D95] hover:bg-[#EDE9FE] cursor-pointer"
              >
                10s
                <RotateCw className="h-3.5 w-3.5" strokeWidth={2.25} />
              </button>

              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? "Unmute" : "Mute"}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border cursor-pointer ${
                  muted
                    ? "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]"
                    : "border-[#DDD6FE] bg-white text-[#4C1D95] hover:bg-[#EDE9FE]"
                }`}
              >
                {muted ? (
                  <VolumeX className="h-3.5 w-3.5" strokeWidth={2.25} />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" strokeWidth={2.25} />
                )}
              </button>
            </>
          )}

          <button
            type="button"
            disabled={status === "loading"}
            onClick={() => void loadAndPlay()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#111827] px-4 text-xs font-bold text-white hover:bg-[#1F2937] disabled:opacity-60 cursor-pointer"
          >
            {status === "loading" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.5} />
            ) : status === "playing" ? (
              <Pause className="h-3.5 w-3.5" strokeWidth={2.5} />
            ) : (
              <Play className="h-3.5 w-3.5" strokeWidth={2.5} />
            )}
            {status === "loading"
              ? "Loading..."
              : status === "playing"
                ? "Pause"
                : status === "paused"
                  ? "Resume"
                  : loaded
                    ? "Replay"
                    : "Listen Recap"}
          </button>
        </div>
      </div>

      {/* Seek Slider + Speed Selector (only for final match wrap-up audio) */}
      {loaded && (
        <div className="space-y-2.5 border-t border-[#DDD6FE] pt-3">
          <div className="flex items-center gap-3">
            <span className="w-10 text-right text-[11px] font-bold text-[#4C1D95] tabular-nums">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.1}
              value={Math.min(currentTime, duration || 1)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="Seek audio position"
              className="h-2 flex-1 cursor-pointer appearance-none rounded-lg bg-[#DDD6FE] accent-[#6D28D9]"
            />
            <span className="w-10 text-[11px] font-bold text-[#64748B] tabular-nums">
              {formatTime(duration)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              Playback Speed
            </span>
            <div className="flex items-center gap-1">
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setSpeed(spd)}
                  className={`h-7 rounded-md border px-2 text-[11px] font-bold tabular-nums cursor-pointer ${
                    Math.abs(speed - spd) < 0.01
                      ? "border-[#6D28D9] bg-[#6D28D9] text-white"
                      : "border-[#DDD6FE] bg-white text-[#4C1D95] hover:bg-[#EDE9FE]"
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
