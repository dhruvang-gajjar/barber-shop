"use client";

import { useEffect, useState } from "react";
import {
  Settings,
  Save,
  Bot,
  Sparkles,
  Server,
  Radio,
  ShieldCheck,
} from "lucide-react";
import { useSettings, getTitleInitials } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { getRealtimeStatus } from "@/lib/realtime";

const WORKER_URL =
  process.env.NEXT_PUBLIC_WORKER_URL || "https://meta-whatsapp-webhook.dhruvangg.workers.dev";

export default function SettingsPage() {
  const { settings, isLoading, saveSettings } = useSettings();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [title, setTitle] = useState(settings.dashboard_title);
  const [subtitle, setSubtitle] = useState(settings.dashboard_subtitle);
  const [botEnabled, setBotEnabled] = useState(settings.bot_enabled);
  const [isSaving, setIsSaving] = useState(false);
  const [realtimeInfo, setRealtimeInfo] = useState<{
    provider: string;
    channel: string;
  } | null>(null);

  useEffect(() => {
    setTitle(settings.dashboard_title);
    setSubtitle(settings.dashboard_subtitle);
    setBotEnabled(settings.bot_enabled);
  }, [settings]);

  useEffect(() => {
    getRealtimeStatus().then(setRealtimeInfo).catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast({
        type: "warning",
        title: "Title Required",
        message: "Please enter a dashboard title.",
      });
      return;
    }

    setIsSaving(true);
    const res = await saveSettings({
      dashboard_title: title.trim(),
      dashboard_subtitle: subtitle.trim() || "WhatsApp Business Console",
      bot_enabled: botEnabled,
    });
    setIsSaving(false);

    if (res.success) {
      showToast({
        type: "success",
        title: "Settings Saved",
        message: `Dashboard branding updated to "${title.trim()}".`,
      });
    } else {
      showToast({
        type: "error",
        title: "Save Failed",
        message: res.error || "Could not update settings.",
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/70 p-4 sm:p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Page Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-amber-700 text-xs font-semibold uppercase tracking-wider mb-1">
              <Settings className="w-3.5 h-3.5" />
              <span>Workspace Configuration</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Dashboard Settings
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize branding, WhatsApp chatbot automation, and check Worker connectivity.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-5">
          {/* Branding Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <h2 className="text-sm font-bold text-slate-900">Dashboard Branding</h2>
              </div>

              <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200">
                <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-amber-600 to-amber-500 text-white flex items-center justify-center text-[10px] font-bold">
                  {getTitleInitials(title)}
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-700 uppercase">
                  {title || "Preview"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Dashboard Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={isLoading}
                  maxLength={60}
                  placeholder="e.g. ScaleMap or Salon Demo"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Shown in the sidebar, mobile header, browser tab, and login screen.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Subtitle / Tagline
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  disabled={isLoading}
                  maxLength={80}
                  placeholder="WhatsApp Business Console"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Displayed underneath your business title.
                </p>
              </div>
            </div>
          </div>

          {/* Automation Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <Bot className="w-4 h-4 text-amber-600" />
              <h2 className="text-sm font-bold text-slate-900">Automated Chatbot Replies</h2>
            </div>

            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-800">
                  Enable Auto-Reply Bot on Incoming Messages
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed max-w-xl">
                  Turn <strong>ON</strong> for interactive WhatsApp demo/bot replies. Turn{" "}
                  <strong>OFF</strong> if you are using Coexistence only to view & reply manually
                  from this inbox without automated bot messages.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={botEnabled}
                onClick={() => setBotEnabled((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                  botEnabled ? "bg-amber-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    botEnabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving || isLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-slate-900 via-zinc-800 to-amber-900 hover:from-slate-800 hover:to-amber-800 text-white text-xs font-semibold shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? "Saving..." : "Save Settings"}</span>
            </button>
          </div>
        </form>

        {/* Deployment Diagnostics Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
            <Server className="w-4 h-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">Worker & Realtime Connection</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <p className="text-[11px] font-semibold text-slate-500">Cloudflare Worker API</p>
              <p className="font-mono text-[11px] text-slate-800 break-all">{WORKER_URL}</p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Radio className="w-3 h-3 text-emerald-600" />
                <span>Realtime Pub/Sub Transport</span>
              </div>
              <p className="font-mono text-[11px] text-slate-800">
                {realtimeInfo
                  ? `${realtimeInfo.provider.toUpperCase()} (${realtimeInfo.channel})`
                  : "Connecting..."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
            <span>
              Signed in as <strong>{user?.email}</strong> ({user?.role}) via JWT Bearer authentication.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
