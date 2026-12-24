import { useState } from "react";
import {
  Pause,
  Play,
  Settings2,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import type { VoiceCommentaryItem } from "../../services/instantCommentary.service.ts";
import type { SpeechVoiceOption } from "../../services/speech.service.ts";
import type { VoiceMode, VoiceStatus } from "../../hooks/useVoiceCommentary.ts";

interface VoiceCommentaryPlayerProps {
  supported: boolean;
  enabled: boolean;
  status: VoiceStatus;
  paused: boolean;
  muted: boolean;
  mode: VoiceMode;
  rate: number;
  volume: number;
  currentEngine: "elevenlabs" | "browser" | null;
  voiceURI: string | null;
  voices: SpeechVoiceOption[];
  currentItem: VoiceCommentaryItem | null;
  onEnable: () => void;
  onDisable: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onSkip: () => void;
  onModeChange: (mode: VoiceMode) => void;
  onRateChange: (rate: number) => void;
  onVolumeChange: (volume: number) => void;
  onVoiceChange: (uri: string) => void;
}

const SPEED_OPTIONS = [0.85, 0.95, 1.0, 1.1, 1.2];

const STATUS_STYLE: Record<VoiceStatus, { label: string; cls: string }> = {
  unsupported: { label: "Unsupported", cls: "bg-[#F1F5F9] text-[#64748B]" },
  off: { label: "Off", cls: "bg-[#F1F5F9] text-[#475569]" },
  ready: { label: "Ready", cls: "bg-[#DCFCE7] text-[#15803D]" },
  speaking: { label: "Speaking", cls: "bg-[#DBEAFE] text-[#1D4ED8]" },
  paused: { label: "Paused", cls: "bg-[#FEF3C7] text-[#B45309]" },
};

export default function VoiceCommentaryPlayer({
  supported,
  enabled,
  status,
  paused,
  muted,
  mode,
  rate,
  volume,
  currentEngine,
  voiceURI,
  voices,
  currentItem,
  onEnable,
  onDisable,
  onTogglePause,
  onToggleMute,
  onSkip,
  onModeChange,
  onRateChange,
  onVolumeChange,
  onVoiceChange,
}: VoiceCommentaryPlayerProps) {
  const [showSettings, setShowSettings] = useState(false);
  const badge = STATUS_STYLE[status];

  return (
    <section
      aria-label="Voice commentary player"
      className="rounded-2xl border border-[#E2E8F0] bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]">
            <Volume2 className="h-4 w-4" strokeWidth={2.25} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#111827]">
                Voice Commentary
              </h3>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                {badge.label}
              </span>
            </div>
            <p className="truncate text-[11px] font-medium text-[#64748B]">
              ElevenLabs HD · Overs, wickets, boundaries & summaries
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {!supported ? (
            <span className="text-[11px] font-semibold text-[#64748B]">
              Speech not available in this browser
            </span>
          ) : !enabled ? (
            <button
              type="button"
              onClick={onEnable}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 text-xs font-bold text-white hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5" strokeWidth={2.25} />
              Enable Voice
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? "Unmute voice" : "Mute voice"}
                title={muted ? "Unmute" : "Mute"}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  muted
                    ? "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]"
                    : "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:bg-[#F1F5F9]"
                }`}
              >
                {muted ? (
                  <VolumeX className="h-3.5 w-3.5" strokeWidth={2.25} />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" strokeWidth={2.25} />
                )}
              </button>

              <button
                type="button"
                onClick={onTogglePause}
                aria-label={paused ? "Resume voice" : "Pause voice"}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[11px] font-bold text-[#111827] hover:bg-[#F1F5F9] cursor-pointer"
              >
                {paused ? (
                  <Play className="h-3 w-3" strokeWidth={2.5} />
                ) : (
                  <Pause className="h-3 w-3" strokeWidth={2.5} />
                )}
                {paused ? "Resume" : "Pause"}
              </button>

              <button
                type="button"
                onClick={onSkip}
                aria-label="Skip current commentary"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[11px] font-bold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <SkipForward className="h-3 w-3" strokeWidth={2.5} />
                Skip
              </button>

              <button
                type="button"
                onClick={onDisable}
                aria-label="Stop voice commentary"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 text-[11px] font-bold text-[#DC2626] hover:bg-[#FEE2E2] cursor-pointer"
              >
                <Square className="h-3 w-3" strokeWidth={2.5} />
                Stop
              </button>
            </>
          )}

          {supported && (
            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              aria-label="Voice settings"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                showSettings
                  ? "border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]"
                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#F1F5F9]"
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" strokeWidth={2.25} />
            </button>
          )}
        </div>
      </div>

      {/* Currently spoken line */}
      {enabled && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            {currentItem ? (
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                  currentEngine === "elevenlabs"
                    ? "bg-[#111827] text-[#FCD34D]"
                    : currentItem.source === "ai"
                      ? "bg-[#EDE9FE] text-[#6D28D9]"
                      : "bg-[#DBEAFE] text-[#1D4ED8]"
                }`}
              >
                {currentItem.source === "ai" || currentEngine === "elevenlabs" ? (
                  <Sparkles className="h-3 w-3" strokeWidth={2.25} />
                ) : (
                  <Zap className="h-3 w-3" strokeWidth={2.25} />
                )}
                {currentEngine === "elevenlabs"
                  ? "ElevenLabs HD"
                  : currentItem.source === "ai"
                    ? "AI"
                    : "Instant"}
              </span>
            ) : null}
            <p className="truncate text-xs font-semibold text-[#1E293B]">
              {muted
                ? "Audio muted — commentary is paused."
                : currentItem
                  ? currentItem.text
                  : "Listening for live match events..."}
            </p>
          </div>
        </div>
      )}

      {/* Expandable Voice Settings */}
      {showSettings && supported && (
        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#E2E8F0] pt-3 sm:grid-cols-4">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              Volume ({Math.round(volume * 100)}%)
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Commentary volume"
              className="mt-2.5 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[#E2E8F0] accent-[#2563EB]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              Voice
            </label>
            <select
              value={voiceURI ?? ""}
              onChange={(e) => onVoiceChange(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#111827] focus:border-[#2563EB] focus:outline-none"
            >
              {voices.length === 0 ? (
                <option value="">Default English</option>
              ) : (
                voices.map((v) => (
                  <option key={v.uri} value={v.uri}>
                    {v.name} ({v.lang})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              Playback Speed
            </label>
            <div className="mt-1 grid grid-cols-5 gap-1">
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onRateChange(spd)}
                  className={`h-9 rounded-lg border text-[11px] font-bold tabular-nums cursor-pointer ${
                    Math.abs(rate - spd) < 0.01
                      ? "border-[#2563EB] bg-[#2563EB] text-white"
                      : "border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F1F5F9]"
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              Commentary Mode
            </label>
            <div className="mt-1 grid grid-cols-3 gap-1">
              {(
                [
                  { id: "adaptive" as const, label: "Adaptive" },
                  { id: "instant" as const, label: "Instant" },
                  { id: "ai" as const, label: "AI Only" },
                ]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onModeChange(m.id)}
                  className={`h-9 rounded-lg border text-[11px] font-bold cursor-pointer ${
                    mode === m.id
                      ? "border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]"
                      : "border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F1F5F9]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
