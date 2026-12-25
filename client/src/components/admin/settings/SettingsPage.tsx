import { useCallback, useEffect, useState } from "react";
import { Radio, Save, Shield, Sparkles } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";

interface PlatformSettings {
  platformName: string;
  supportEmail: string;
  maintenanceMode: boolean;
  allowRegistrations: boolean;
  defaultDemoIntervalMs: number;
  autoAdvanceDemoInnings: boolean;
  geminiCommentaryEnabled: boolean;
  geminiAskEnabled: boolean;
  geminiSummaryEnabled: boolean;
  geminiModerationEnabled: boolean;
  elevenLabsVoiceEnabled: boolean;
  geminiModel: string;
  geminiMaxRetries: number;
  geminiTimeoutMs: number;
  chatEnabled: boolean;
  autoFlagProfanity: boolean;
  maxMessageLength: number;
  updatedAt: string | null;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { showError, showSuccess } = useMessage();

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ settings: PlatformSettings }>("/settings");
      setSettings(data.settings);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load platform settings."));
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void fetchSettings();
  }, [fetchSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const { data } = await api.patch<{ settings: PlatformSettings }>("/settings", {
        platformName: settings.platformName,
        supportEmail: settings.supportEmail,
        maintenanceMode: settings.maintenanceMode,
        allowRegistrations: settings.allowRegistrations,
        defaultDemoIntervalMs: Number(settings.defaultDemoIntervalMs),
        autoAdvanceDemoInnings: settings.autoAdvanceDemoInnings,
        geminiCommentaryEnabled: settings.geminiCommentaryEnabled,
        geminiAskEnabled: settings.geminiAskEnabled,
        geminiSummaryEnabled: settings.geminiSummaryEnabled,
        geminiModerationEnabled: settings.geminiModerationEnabled,
        elevenLabsVoiceEnabled: settings.elevenLabsVoiceEnabled,
        geminiModel: settings.geminiModel,
        geminiMaxRetries: Number(settings.geminiMaxRetries),
        geminiTimeoutMs: Number(settings.geminiTimeoutMs),
        chatEnabled: settings.chatEnabled,
        autoFlagProfanity: settings.autoFlagProfanity,
        maxMessageLength: Number(settings.maxMessageLength),
      });
      setSettings(data.settings);
      showSuccess("Platform settings saved successfully.");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to save settings."));
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="flex justify-center rounded-xl border border-[#E2E8F0] bg-white py-20">
        <Loader size="md" text="Loading settings..." />
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="mx-auto w-full max-w-5xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            System Configuration
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Settings
          </h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Manage platform preferences, Gemini AI commentary defaults, simulator timing, and moderation rules.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#111827] px-5 text-xs font-bold text-white hover:bg-[#1F2937] disabled:opacity-60 cursor-pointer"
        >
          <Save className="h-4 w-4" strokeWidth={2} />
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </header>

      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#2563EB]" strokeWidth={2.25} />
            <h3 className="text-sm font-extrabold text-[#111827]">General Platform</h3>
          </div>
          {settings.maintenanceMode && (
            <span className="rounded-md bg-[#FEE2E2] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#B91C1C]">
              Maintenance Active
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
              Platform Name
            </label>
            <input
              type="text"
              value={settings.platformName}
              onChange={(e) => setSettings({ ...settings, platformName: e.target.value })}
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
              Support Email
            </label>
            <input
              type="email"
              value={settings.supportEmail}
              onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })}
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.allowRegistrations}
              onChange={(e) => setSettings({ ...settings, allowRegistrations: e.target.checked })}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB]"
            />
            Allow new user registrations
          </label>
          <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.maintenanceMode}
              onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#DC2626]"
            />
            Maintenance mode
          </label>
        </div>
      </section>

      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#6D28D9]" strokeWidth={2.25} />
          <h3 className="text-sm font-extrabold text-[#111827]">AI & Voice Commentary</h3>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
              Model Name
            </label>
            <input
              type="text"
              value={settings.geminiModel}
              onChange={(e) => setSettings({ ...settings, geminiModel: e.target.value })}
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
              Max Retries (0–5)
            </label>
            <input
              type="number"
              min={0}
              max={5}
              value={settings.geminiMaxRetries}
              onChange={(e) =>
                setSettings({ ...settings, geminiMaxRetries: Number(e.target.value) })
              }
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm font-medium text-[#111827] tabular-nums focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
              Timeout (ms)
            </label>
            <input
              type="number"
              min={2000}
              max={60000}
              step={1000}
              value={settings.geminiTimeoutMs}
              onChange={(e) =>
                setSettings({ ...settings, geminiTimeoutMs: Number(e.target.value) })
              }
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm font-medium text-[#111827] tabular-nums focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-3">
          <label className="inline-flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.geminiCommentaryEnabled}
              onChange={(e) =>
                setSettings({ ...settings, geminiCommentaryEnabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#6D28D9]"
            />
            AI Commentary
          </label>
          <label className="inline-flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.geminiAskEnabled}
              onChange={(e) =>
                setSettings({ ...settings, geminiAskEnabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#6D28D9]"
            />
            AI Ask the Match
          </label>
          <label className="inline-flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.geminiSummaryEnabled}
              onChange={(e) =>
                setSettings({ ...settings, geminiSummaryEnabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#6D28D9]"
            />
            AI Innings Summary
          </label>
          <label className="inline-flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.geminiModerationEnabled}
              onChange={(e) =>
                setSettings({ ...settings, geminiModerationEnabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#6D28D9]"
            />
            AI Chat Moderation
          </label>
          <label className="inline-flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-semibold text-[#1E293B] cursor-pointer sm:col-span-2 lg:col-span-2">
            <input
              type="checkbox"
              checked={settings.elevenLabsVoiceEnabled}
              onChange={(e) =>
                setSettings({ ...settings, elevenLabsVoiceEnabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB]"
            />
            ElevenLabs HD Voice Commentary
          </label>
        </div>
      </section>

      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-[#059669]" strokeWidth={2.25} />
          <h3 className="text-sm font-extrabold text-[#111827]">Simulator & Chat Moderation</h3>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
              Default Demo Interval (ms, min 2000)
            </label>
            <input
              type="number"
              min={2000}
              max={10000}
              step={500}
              value={settings.defaultDemoIntervalMs}
              onChange={(e) =>
                setSettings({ ...settings, defaultDemoIntervalMs: Number(e.target.value) })
              }
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm font-medium text-[#111827] tabular-nums focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
              Max Chat Message Length
            </label>
            <input
              type="number"
              min={50}
              max={1000}
              value={settings.maxMessageLength}
              onChange={(e) =>
                setSettings({ ...settings, maxMessageLength: Number(e.target.value) })
              }
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm font-medium text-[#111827] tabular-nums focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoAdvanceDemoInnings}
              onChange={(e) =>
                setSettings({ ...settings, autoAdvanceDemoInnings: e.target.checked })
              }
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#059669]"
            />
            Auto-advance demo innings
          </label>
          <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.chatEnabled}
              onChange={(e) => setSettings({ ...settings, chatEnabled: e.target.checked })}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB]"
            />
            Enable fan live chat
          </label>
          <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoFlagProfanity}
              onChange={(e) => setSettings({ ...settings, autoFlagProfanity: e.target.checked })}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#D97706]"
            />
            Auto-flag profanity
          </label>
        </div>
        {settings.updatedAt && (
          <p className="text-[11px] font-medium text-[#64748B]">
            Last updated: {new Date(settings.updatedAt).toLocaleString()}
          </p>
        )}
      </section>
    </form>
  );
}
