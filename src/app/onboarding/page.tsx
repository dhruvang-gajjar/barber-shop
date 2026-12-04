"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  QrCode,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  ExternalLink,
  Copy,
  Check,
  Info,
  Sparkles,
  History,
  Users,
} from "lucide-react";
import {
  fetchCoexistenceConfig,
  fetchCoexistenceConnections,
  completeCoexistenceOnboarding,
  triggerCoexistenceDataSync,
} from "@/lib/api";
import {
  getWhatsAppScope,
  setPinnedWhatsAppScope,
  type WhatsAppScopeConfig,
} from "@/lib/whatsappScope";
import { useToast } from "@/context/ToastContext";

declare global {
  interface Window {
    FB?: any;
    fbAsyncInit?: () => void;
  }
}

const DEFAULT_CONFIG_ID =
  process.env.NEXT_PUBLIC_META_CONFIG_ID || "1479438607474093";
const ENV_APP_ID = process.env.NEXT_PUBLIC_META_APP_ID || "";

interface EmbeddedSignupSessionInfo {
  waba_id?: string;
  phone_number_id?: string;
  business_id?: string;
  event?: string;
  current_step?: string;
}

export default function OnboardingPage() {
  const { showToast } = useToast();

  const [appId, setAppId] = useState<string>(ENV_APP_ID);
  const [configId, setConfigId] = useState<string>(DEFAULT_CONFIG_ID);
  const [coexistenceEnabled, setCoexistenceEnabled] = useState<boolean>(true);

  const [isHttps, setIsHttps] = useState<boolean>(true);
  const [sdkLoaded, setSdkLoaded] = useState<boolean>(false);
  const [serverConfig, setServerConfig] = useState<{
    has_app_id?: boolean;
    has_app_secret?: boolean;
    app_id?: string | null;
  } | null>(null);

  const [isLaunching, setIsLaunching] = useState<boolean>(false);
  const [sessionInfo, setSessionInfo] = useState<EmbeddedSignupSessionInfo | null>(null);
  const sessionInfoRef = useRef<EmbeddedSignupSessionInfo>({});

  const [onboardResult, setOnboardResult] = useState<{
    success: boolean;
    waba_id?: string | null;
    phone_number_id?: string | null;
    business_id?: string | null;
    token_obtained?: boolean;
    steps?: Record<string, { status: string; detail?: string }>;
    error?: string;
  } | null>(null);

  const [isSyncing, setIsSyncing] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [activeScope, setActiveScope] = useState<WhatsAppScopeConfig>({
    isEnvLocked: false,
  });
  const [connections, setConnections] = useState<
    Array<{
      phone_number_id: string;
      waba_id: string;
      business_id?: string | null;
      display_phone_number?: string | null;
      verified_name?: string | null;
      mode: string;
      updated_at: number;
      has_token: boolean;
    }>
  >([]);

  const loadConnections = useCallback(async () => {
    const list = await fetchCoexistenceConnections();
    setConnections(list);
  }, []);

  // Check HTTPS, saved App ID, and backend server readiness
  useEffect(() => {
    setActiveScope(getWhatsAppScope());
    if (typeof window !== "undefined") {
      setIsHttps(window.location.protocol === "https:");
      const savedAppId = localStorage.getItem("meta_embedded_app_id");
      if (!ENV_APP_ID && savedAppId) {
        setAppId(savedAppId);
      }
    }

    fetchCoexistenceConfig().then((cfg) => {
      if (cfg.success) {
        setServerConfig(cfg);
        if (!ENV_APP_ID && cfg.app_id) {
          setAppId(cfg.app_id);
        }
      }
    });

    loadConnections();
  }, [loadConnections]);

  // Load and initialize Facebook JS SDK when App ID is available
  useEffect(() => {
    const cleanAppId = appId.trim();
    if (!cleanAppId || typeof window === "undefined") return;

    const initFb = () => {
      if (window.FB) {
        window.FB.init({
          appId: cleanAppId,
          autoLogAppEvents: true,
          xfbml: true,
          version: "v21.0",
        });
        setSdkLoaded(true);
      }
    };

    if (window.FB) {
      initFb();
      return;
    }

    window.fbAsyncInit = initFb;
    if (!document.getElementById("facebook-jssdk")) {
      const script = document.createElement("script");
      script.id = "facebook-jssdk";
      script.src = "https://connect.facebook.net/en_US/sdk.js";
      script.async = true;
      script.defer = true;
      script.crossOrigin = "anonymous";
      document.body.appendChild(script);
    }
  }, [appId]);

  // Listen to Meta's WA_EMBEDDED_SIGNUP postMessage events from popup
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (
        event.origin !== "https://www.facebook.com" &&
        event.origin !== "https://web.facebook.com"
      ) {
        return;
      }

      try {
        const parsed = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (parsed?.type !== "WA_EMBEDDED_SIGNUP") return;

        if (parsed.event === "FINISH" || parsed.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") {
          const info: EmbeddedSignupSessionInfo = {
            waba_id: parsed.data?.waba_id,
            phone_number_id: parsed.data?.phone_number_id,
            business_id: parsed.data?.business_id,
            event: parsed.event,
          };
          sessionInfoRef.current = info;
          setSessionInfo(info);
        } else if (parsed.event === "CANCEL") {
          const cancelInfo: EmbeddedSignupSessionInfo = {
            event: "CANCEL",
            current_step: parsed.data?.current_step,
          };
          setSessionInfo(cancelInfo);
          showToast({
            type: "warning",
            title: "Embedded Signup Cancelled",
            message: `Closed at step: ${parsed.data?.current_step || "unknown"}`,
          });
        } else if (parsed.event === "ERROR") {
          showToast({
            type: "error",
            title: "Meta Embedded Signup Error",
            message: parsed.data?.error_message || "An error occurred in Meta's signup popup.",
          });
        }
      } catch {
        // Ignore non-JSON window messages
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [showToast]);

  const handleLaunchEmbeddedSignup = useCallback(() => {
    const cleanAppId = appId.trim();
    const cleanConfigId = configId.trim();

    if (!cleanAppId) {
      showToast({
        type: "warning",
        title: "Meta App ID Required",
        message: "Enter your Meta App ID from App Settings -> Basic before launching.",
      });
      return;
    }

    if (!cleanConfigId) {
      showToast({
        type: "warning",
        title: "Configuration ID Required",
        message: "Enter your Facebook Login for Business config_id.",
      });
      return;
    }

    if (!isHttps) {
      showToast({
        type: "error",
        title: "HTTPS Required by Meta",
        message: "Meta blocks FB.login on HTTP URLs. Open this page via your HTTPS Vercel deployment or an HTTPS tunnel.",
      });
      return;
    }

    if (!window.FB) {
      showToast({
        type: "error",
        title: "Meta SDK Still Loading",
        message: "Wait a moment or disable ad-blockers blocking connect.facebook.net.",
      });
      return;
    }

    localStorage.setItem("meta_embedded_app_id", cleanAppId);
    window.FB.init({
      appId: cleanAppId,
      autoLogAppEvents: true,
      xfbml: true,
      version: "v21.0",
    });

    setIsLaunching(true);
    setOnboardResult(null);
    sessionInfoRef.current = {};

    const extras: Record<string, any> = {
      sessionInfoVersion: "3",
    };
    if (coexistenceEnabled) {
      extras.featureType = "whatsapp_business_app_onboarding";
    }

    window.FB.login(
      (response: any) => {
        if (response?.authResponse?.code) {
          const code = response.authResponse.code;
          const captured = sessionInfoRef.current;

          completeCoexistenceOnboarding({
            code,
            waba_id: captured.waba_id,
            phone_number_id: captured.phone_number_id,
            business_id: captured.business_id,
            app_id: cleanAppId,
            coexistence: coexistenceEnabled,
          })
            .then((res) => {
              setOnboardResult(res);
              if (res.success) {
                loadConnections();
                showToast({
                  type: "success",
                  title: "WhatsApp Connected!",
                  message: `WABA ${res.waba_id || ""} subscribed and ready.`,
                });
              } else {
                showToast({
                  type: "error",
                  title: "Onboarding Backend Warning",
                  message: res.error || "Check step details below (verify META_APP_ID & META_APP_SECRET).",
                });
              }
            })
            .finally(() => {
              setIsLaunching(false);
            });
        } else {
          setIsLaunching(false);
          showToast({
            type: "warning",
            title: "Authorization Incomplete",
            message: "No OAuth authorization code was returned from Meta.",
          });
        }
      },
      {
        config_id: cleanConfigId,
        response_type: "code",
        override_default_response_type: true,
        extras,
      }
    );
  }, [appId, configId, coexistenceEnabled, isHttps, showToast]);

  const handleManualSync = async (
    syncType: "smb_app_state_sync" | "history",
    overridePhoneId?: string
  ) => {
    setIsSyncing(overridePhoneId ? `${syncType}_${overridePhoneId}` : syncType);
    try {
      const targetPhoneId =
        overridePhoneId ||
        sessionInfo?.phone_number_id ||
        onboardResult?.phone_number_id ||
        undefined;
      const res = await triggerCoexistenceDataSync(syncType, targetPhoneId);
      if (res.success) {
        showToast({
          type: "success",
          title: `${syncType === "history" ? "Chat History" : "Contacts"} Sync Started`,
          message: `Meta request_id: ${res.request_id || "queued"}. Webhooks will deliver data shortly.`,
        });
      } else {
        showToast({
          type: "error",
          title: "Sync Trigger Failed",
          message: res.error || "Only WhatsApp Business App Coexistence numbers support smb_app_data sync.",
        });
      }
    } finally {
      setIsSyncing(null);
    }
  };

  const copyWebhookUrl = () => {
    const url = `${
      process.env.NEXT_PUBLIC_WORKER_URL || "https://meta-whatsapp-webhook.dhruvangg.workers.dev"
    }/webhook`;
    navigator.clipboard.writeText(url);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-gradient-to-b from-stone-50/70 via-slate-50/50 to-white text-slate-800">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-600 to-amber-500 text-white flex items-center justify-center shadow-xs flex-shrink-0">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Connect WhatsApp Business</span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200/60 font-mono">
                Embedded Signup v4
              </span>
            </h1>
            <p className="text-xs text-slate-500">
              Onboard numbers via Meta Coexistence so mobile WhatsApp Business app & Cloud API Flows run side-by-side.
            </p>
          </div>
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-6">
        {/* HTTPS Requirement Warning for Localhost HTTP */}
        {!isHttps && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 flex items-start space-x-3 shadow-xs">
            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 space-y-1">
              <p className="font-bold">HTTPS Required for Meta Embedded Signup</p>
              <p className="leading-relaxed">
                You are viewing this page on <code className="font-mono bg-white/80 px-1 rounded">http://</code>. Meta&apos;s Facebook JS SDK strictly blocks <code className="font-mono bg-white/80 px-1 rounded">FB.login</code> on non-HTTPS origins. Deploy to your HTTPS Vercel domain (and whitelist that domain in Meta App Dashboard → Facebook Login for Business → Settings) to scan the QR code.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Embedded Signup Launcher (7 cols) */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Launch Embedded Signup v4
                  </h2>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    sdkLoaded
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {sdkLoaded ? "Meta SDK Ready" : "SDK Waiting for App ID"}
                </span>
              </div>

              {/* Config Form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                    Meta App ID
                  </label>
                  <input
                    type="text"
                    value={appId}
                    onChange={(e) => setAppId(e.target.value)}
                    placeholder="e.g. 123456789012345"
                    className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-800 outline-none transition"
                  />
                  <p className="text-[10px] text-slate-400">
                    Found in Meta App Dashboard → App Settings → Basic
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                    Embedded Signup Config ID
                  </label>
                  <input
                    type="text"
                    value={configId}
                    onChange={(e) => setConfigId(e.target.value)}
                    placeholder="1479438607474093"
                    className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-800 outline-none transition"
                  />
                  <p className="text-[10px] text-slate-400">
                    Facebook Login for Business Configuration ID
                  </p>
                </div>
              </div>

              {/* Coexistence Toggle */}
              <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-amber-600" />
                    <span>Enable WhatsApp Business App Coexistence</span>
                  </p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Passes <code className="font-mono text-slate-700">featureType: &quot;whatsapp_business_app_onboarding&quot;</code> so clients can scan a QR code and keep using their WhatsApp Business mobile app alongside Cloud API Flows.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={coexistenceEnabled}
                  onChange={(e) => setCoexistenceEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-amber-600 rounded cursor-pointer flex-shrink-0"
                />
              </div>

              {/* Launch Button */}
              <button
                type="button"
                onClick={handleLaunchEmbeddedSignup}
                disabled={isLaunching || !appId.trim() || !configId.trim()}
                className="w-full py-3 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-slate-900 via-zinc-800 to-amber-800 hover:from-slate-800 hover:to-amber-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition flex items-center justify-center space-x-2 cursor-pointer"
              >
                {isLaunching ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Waiting for Meta Onboarding Popup...</span>
                  </>
                ) : (
                  <>
                    <QrCode className="w-4 h-4" />
                    <span>Connect WhatsApp Business Account</span>
                  </>
                )}
              </button>

              {/* Captured Session & Results */}
              {(sessionInfo || onboardResult) && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      {onboardResult?.success ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Info className="w-4 h-4 text-amber-600" />
                      )}
                      <span>Onboarding Session Status</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px]">
                    <div className="bg-white p-2 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-400 block">WABA ID</span>
                      <span className="text-slate-800 font-semibold break-all">
                        {onboardResult?.waba_id || sessionInfo?.waba_id || "—"}
                      </span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-400 block">Phone Number ID</span>
                      <span className="text-slate-800 font-semibold break-all">
                        {onboardResult?.phone_number_id || sessionInfo?.phone_number_id || "—"}
                      </span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-400 block">Business ID</span>
                      <span className="text-slate-800 font-semibold break-all">
                        {onboardResult?.business_id || sessionInfo?.business_id || "—"}
                      </span>
                    </div>
                  </div>

                  {onboardResult?.steps && (
                    <div className="space-y-1.5 pt-1">
                      {Object.entries(onboardResult.steps).map(([key, step]) => (
                        <div
                          key={key}
                          className="flex items-start justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200 text-[11px]"
                        >
                          <span className="font-mono font-semibold text-slate-700">{key}</span>
                          <span
                            className={`text-right ${
                              step.status === "ok"
                                ? "text-emerald-700 font-semibold"
                                : step.status === "error"
                                ? "text-rose-600 font-semibold"
                                : "text-slate-500"
                            }`}
                          >
                            {step.detail || step.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Connected Numbers List & Manual Sync Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Connected Coexistence Numbers ({connections.length})
                </h3>
                <div className="flex items-center gap-3">
                  {activeScope.isEnvLocked ? (
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                      Locked via Env ({activeScope.phoneNumberId || activeScope.businessNumbers})
                    </span>
                  ) : activeScope.phoneNumberId || activeScope.businessNumbers ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPinnedWhatsAppScope(null);
                        setActiveScope(getWhatsAppScope());
                        showToast({ type: "info", title: "Cleared browser number pin" });
                      }}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Clear Pin ({activeScope.phoneNumberId})
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={loadConnections}
                    className="text-[11px] font-semibold text-amber-700 hover:text-amber-800 cursor-pointer"
                  >
                    Refresh
                  </button>
                </div>
              </div>

              {connections.length > 0 ? (
                <div className="space-y-2.5">
                  {connections.map((conn) => {
                    const cleanDisplay = (conn.display_phone_number || "").replace(/\D/g, "");
                    const isPinned =
                      activeScope.phoneNumberId === conn.phone_number_id;
                    const vercelEnvText = `NEXT_PUBLIC_WHATSAPP_PHONE_NUMBER_ID=${conn.phone_number_id}\nNEXT_PUBLIC_WHATSAPP_BUSINESS_NUMBERS=${cleanDisplay ? `${cleanDisplay},${conn.phone_number_id}` : conn.phone_number_id}`;

                    return (
                      <div
                        key={conn.phone_number_id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-slate-900">
                              {conn.display_phone_number || conn.phone_number_id}
                            </span>
                            {conn.verified_name && (
                              <span className="text-[10px] font-medium text-slate-500 truncate">
                                ({conn.verified_name})
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold uppercase">
                              {conn.mode}
                            </span>
                            {isPinned && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-bold uppercase">
                                Active Dashboard
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] font-mono text-slate-500 truncate">
                            Phone ID: {conn.phone_number_id} • WABA: {conn.waba_id}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap flex-shrink-0">
                          {!activeScope.isEnvLocked && (
                            <button
                              type="button"
                              onClick={() => {
                                setPinnedWhatsAppScope({
                                  phoneNumberId: conn.phone_number_id,
                                  businessNumbers: cleanDisplay
                                    ? `${cleanDisplay},${conn.phone_number_id}`
                                    : conn.phone_number_id,
                                });
                                setActiveScope(getWhatsAppScope());
                                showToast({
                                  type: "success",
                                  title: `Dashboard pinned to ${conn.display_phone_number || conn.phone_number_id}`,
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                                isPinned
                                  ? "bg-amber-600 border-amber-600 text-white"
                                  : "bg-white hover:bg-slate-100 border-slate-200 text-slate-700"
                              }`}
                            >
                              <Check className="w-3 h-3" />
                              <span>{isPinned ? "Pinned" : "Pin View"}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(vercelEnvText);
                              showToast({
                                type: "success",
                                title: "Copied Vercel env vars for this number!",
                              });
                            }}
                            title="Copy Vercel isolation environment variables"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold transition cursor-pointer"
                          >
                            <Copy className="w-3 h-3 text-slate-500" />
                            <span>Copy Env</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleManualSync("smb_app_state_sync", conn.phone_number_id)}
                            disabled={Boolean(isSyncing)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            <Users className="w-3 h-3 text-amber-600" />
                            <span>Contacts</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleManualSync("history", conn.phone_number_id)}
                            disabled={Boolean(isSyncing)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            <History className="w-3 h-3 text-amber-600" />
                            <span>History</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500 leading-relaxed">
                  No numbers onboarded via Embedded Signup yet. Once connected above, they appear here with automatic webhook routing and one-click Contact / 180-Day History sync.
                </p>
              )}

              <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => handleManualSync("smb_app_state_sync")}
                  disabled={Boolean(isSyncing)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  <Users className="w-3.5 h-3.5 text-amber-600" />
                  <span>
                    {isSyncing === "smb_app_state_sync" ? "Syncing..." : "Sync Default Contacts"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleManualSync("history")}
                  disabled={Boolean(isSyncing)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  <History className="w-3.5 h-3.5 text-amber-600" />
                  <span>
                    {isSyncing === "history" ? "Requesting..." : "Sync Default 180-Day History"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: Checklist & Setup Instructions (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
              <div className="flex items-center space-x-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Meta BSP Setup Checklist
                </h3>
              </div>

              <div className="space-y-2.5 text-xs text-slate-600">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                  <p className="font-bold text-slate-800">1. Server Secrets (Cloudflare Worker)</p>
                  <p className="text-[11px]">
                    META_APP_ID:{" "}
                    <span className={serverConfig?.has_app_id ? "text-emerald-700 font-bold" : "text-amber-700 font-bold"}>
                      {serverConfig?.has_app_id ? "Configured" : "Set via wrangler secret or paste App ID left"}
                    </span>
                  </p>
                  <p className="text-[11px]">
                    META_APP_SECRET:{" "}
                    <span className={serverConfig?.has_app_secret ? "text-emerald-700 font-bold" : "text-amber-700 font-bold"}>
                      {serverConfig?.has_app_secret ? "Configured" : "Not detected"}
                    </span>
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                  <p className="font-bold text-slate-800">2. Webhook Callback & Fields</p>
                  <div className="flex items-center justify-between bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono text-[10px]">
                    <span className="truncate">
                      https://meta-whatsapp-webhook.dhruvangg.workers.dev/webhook
                    </span>
                    <button
                      type="button"
                      onClick={copyWebhookUrl}
                      className="text-amber-700 ml-2 flex-shrink-0 cursor-pointer"
                      title="Copy webhook URL"
                    >
                      {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Subscribe these webhook fields in Meta App Dashboard → WhatsApp → Configuration:
                    <br />
                    <code className="font-mono text-slate-800">
                      messages, smb_message_echoes, smb_app_state_sync, history
                    </code>
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70 space-y-1 text-[11px] text-amber-900">
                  <p className="font-bold">3. Client Number Eligibility</p>
                  <p className="leading-relaxed">
                    To connect via Coexistence, the phone number must already be active on the <strong>WhatsApp Business mobile app</strong> (v2.24.17+) with chat history — brand-new unused numbers cannot link to Coexistence.
                  </p>
                </div>
              </div>

              <a
                href="https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center space-x-1.5 text-xs font-semibold text-amber-700 hover:text-amber-800 underline underline-offset-2"
              >
                <span>Meta Coexistence Onboarding Docs</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
