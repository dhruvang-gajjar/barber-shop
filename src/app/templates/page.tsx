"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  FileText,
  Search,
  Send,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Users,
  Copy,
  Check,
  Smartphone,
  ExternalLink,
  ShieldAlert,
  Sparkles,
  ChevronRight,
  Image as ImageIcon,
  Video,
  File,
  Phone,
  Link2,
  Upload,
} from "lucide-react";
import {
  fetchTemplates,
  sendWhatsAppTemplate,
  fetchConversations,
  uploadTemplateMedia,
  fetchMessageStatuses,
} from "@/lib/api";
import { getPusherClient } from "@/lib/pusher";
import { useToast } from "@/context/ToastContext";
import type { WhatsAppTemplate, SendTemplateResponse, TemplateComponent } from "@/types";

function extractHeaderMediaInfo(header?: TemplateComponent): {
  format?: string;
  mediaUrl?: string;
} {
  if (!header) return {};
  const format = header.format?.toUpperCase();
  const handleUrl = Array.isArray(header.example?.header_handle)
    ? header.example.header_handle[0]
    : undefined;
  return {
    format,
    mediaUrl: typeof handleUrl === "string" ? handleUrl : undefined,
  };
}

export default function TemplatesPage() {
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isTokenExpired, setIsTokenExpired] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedTemplate, setSelectedTemplate] = useState<WhatsAppTemplate | null>(null);

  // Media header override: sample handle URL, custom HTTPS URL, or directly uploaded Meta media_id
  const [customMediaUrl, setCustomMediaUrl] = useState("");
  const [uploadedMediaId, setUploadedMediaId] = useState<string | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [mediaLoadError, setMediaLoadError] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  // Recipient numbers input & recent contacts
  const [recipientsInput, setRecipientsInput] = useState("");
  const [recentContacts, setRecentContacts] = useState<Array<{ phone: string; name: string }>>([]);

  // Sending status
  const [isSending, setIsSending] = useState(false);
  const [sendResult, setSendResult] = useState<SendTemplateResponse | null>(null);
  const [copiedTokenCmd, setCopiedTokenCmd] = useState(false);

  // Load templates and recent contacts on mount
  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setIsTokenExpired(false);
    setSendResult(null);

    try {
      const res = await fetchTemplates();
      if (res.success && res.templates) {
        setTemplates(res.templates);
        if (res.templates.length > 0 && !selectedTemplate) {
          setSelectedTemplate(res.templates[0]);
        }
      } else {
        const errMsg = res.error || "Could not retrieve templates from Meta.";
        setError(errMsg);
        if (
          errMsg.toLowerCase().includes("token has expired") ||
          errMsg.toLowerCase().includes("oauthexception") ||
          errMsg.toLowerCase().includes("code 190")
        ) {
          setIsTokenExpired(true);
        }
      }
    } catch (err: any) {
      setError(err.message || "Failed to load templates.");
    } finally {
      setIsLoading(false);
    }

    // Load recent conversations to enable quick one-click recipient selection
    try {
      const convs = await fetchConversations();
      const contacts = convs.map((c) => ({
        phone: c.phone_number,
        name: c.sender_name || c.phone_number,
      }));
      setRecentContacts(contacts.slice(0, 8));
    } catch {
      // Ignored non-critical
    }
  }, [selectedTemplate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Sync media URL & reset error when selectedTemplate changes
  const headerComponent = selectedTemplate?.components?.find((c) => c.type === "HEADER");
  const bodyComponent = selectedTemplate?.components?.find((c) => c.type === "BODY");
  const footerComponent = selectedTemplate?.components?.find((c) => c.type === "FOOTER");
  const buttonsComponent = selectedTemplate?.components?.find((c) => c.type === "BUTTONS");
  const { format: headerFormat, mediaUrl: templateSampleMediaUrl } =
    extractHeaderMediaInfo(headerComponent);

  useEffect(() => {
    setCustomMediaUrl(templateSampleMediaUrl || "");
    setUploadedMediaId(null);
    setLocalPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setMediaLoadError(false);
    setSendResult(null);
  }, [selectedTemplate, templateSampleMediaUrl]);

  const effectiveMediaUrl = localPreviewUrl || customMediaUrl.trim() || templateSampleMediaUrl;
  const isMediaHeader =
    headerFormat === "IMAGE" || headerFormat === "VIDEO" || headerFormat === "DOCUMENT";

  // Parse and normalize recipient phone numbers
  const parsedRecipients = useMemo(() => {
    if (!recipientsInput.trim()) return [];
    const rawTokens = recipientsInput.split(/[\n,;]+/);
    const cleaned = rawTokens
      .map((t) => t.replace(/[^0-9]/g, ""))
      .filter((digits) => digits.length >= 7);
    return Array.from(new Set(cleaned));
  }, [recipientsInput]);

  // Filter templates by category and search
  const filteredTemplates = useMemo(() => {
    return templates.filter((tpl) => {
      const matchesSearch =
        tpl.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (tpl.category && tpl.category.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesCategory =
        selectedCategory === "ALL" ||
        tpl.category?.toUpperCase() === selectedCategory.toUpperCase();
      return matchesSearch && matchesCategory;
    });
  }, [templates, searchQuery, selectedCategory]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    templates.forEach((t) => {
      if (t.category) set.add(t.category.toUpperCase());
    });
    return ["ALL", ...Array.from(set)];
  }, [templates]);

  const handleAddRecipient = (phone: string) => {
    const cleanPhone = phone.replace(/[^0-9]/g, "");
    if (!cleanPhone) return;
    if (parsedRecipients.includes(cleanPhone)) return;

    if (!recipientsInput.trim()) {
      setRecipientsInput(cleanPhone);
    } else {
      setRecipientsInput((prev) => `${prev.trim()}, ${cleanPhone}`);
    }
  };

  const handleUploadMediaFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingMedia(true);
    setMediaLoadError(false);

    try {
      const objectUrl = URL.createObjectURL(file);
      const res = await uploadTemplateMedia(file);
      if (res.success && res.media_id) {
        setUploadedMediaId(res.media_id);
        setLocalPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return objectUrl;
        });
        showToast({
          type: "success",
          title: "Media Uploaded to WhatsApp",
          message: `Ready to send with Media ID: ${res.media_id}${
            res.relocated_faststart ? " (MP4 faststart applied)" : ""
          }`,
        });
      } else {
        URL.revokeObjectURL(objectUrl);
        showToast({
          type: "error",
          title: "Media Upload Failed",
          message: res.error || "Could not upload media file to Meta.",
        });
      }
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Media Upload Error",
        message: err.message || "Unexpected upload error.",
      });
    } finally {
      setIsUploadingMedia(false);
      e.target.value = "";
    }
  };

  // Poll D1 message statuses for dispatched message IDs
  const pollTrackedStatuses = useCallback(
    async (idsToCheck?: string[]) => {
      const currentIds =
        idsToCheck ||
        (sendResult?.results?.map((r) => r.message_id).filter(Boolean) as string[]) ||
        [];
      if (currentIds.length === 0) return;

      setIsCheckingStatus(true);
      try {
        const res = await fetchMessageStatuses(currentIds);
        if (res.success && Array.isArray(res.statuses)) {
          const map = new Map(res.statuses.map((s) => [s.id, s]));
          setSendResult((prev) => {
            if (!prev?.results) return prev;
            const updatedResults = prev.results.map((r: any) => {
              const latest = r.message_id ? map.get(r.message_id) : undefined;
              if (!latest) return r;
              const isFailed = latest.status === "failed";
              return {
                ...r,
                deliveryStatus: latest.status,
                success: !isFailed,
                error: isFailed ? latest.error_message || r.error || "Delivery failed" : r.error,
              };
            });
            const sentCount = updatedResults.filter((r: any) => r.success).length;
            const failedCount = updatedResults.filter((r: any) => !r.success).length;
            return {
              ...prev,
              success: sentCount > 0,
              sent_count: sentCount,
              failed_count: failedCount,
              results: updatedResults,
            };
          });
        }
      } finally {
        setIsCheckingStatus(false);
      }
    },
    [sendResult]
  );

  // Broadcast / Send Template Handler (attaches uploaded media_id or URL header parameter)
  const handleSendTemplate = async () => {
    if (!selectedTemplate) return;
    if (parsedRecipients.length === 0) {
      showToast({
        type: "warning",
        title: "Missing Recipients",
        message: "Please enter at least one valid phone number with country code.",
      });
      return;
    }

    setIsSending(true);
    setSendResult(null);

    try {
      const components: any[] = [];
      if (isMediaHeader) {
        const paramType = headerFormat!.toLowerCase(); // 'video' | 'image' | 'document'
        if (uploadedMediaId) {
          components.push({
            type: "header",
            parameters: [{ type: paramType, [paramType]: { id: uploadedMediaId } }],
          });
        } else if (customMediaUrl.trim() || templateSampleMediaUrl) {
          components.push({
            type: "header",
            parameters: [
              {
                type: paramType,
                [paramType]: { link: customMediaUrl.trim() || templateSampleMediaUrl },
              },
            ],
          });
        }
      }

      const res = await sendWhatsAppTemplate({
        recipients: parsedRecipients,
        templateName: selectedTemplate.name,
        language: selectedTemplate.language || "en_US",
        ...(components.length > 0 ? { components } : {}),
      });

      setSendResult(res);

      if (!res.success || (res.failed_count && res.failed_count > 0)) {
        const firstErr =
          res.error ||
          res.results?.find((r) => !r.success)?.error ||
          "Template could not be sent.";
        showToast({
          type: "error",
          title: "Template Send Issue",
          message: firstErr,
        });
      } else {
        showToast({
          type: "success",
          title: "Template Submitted to Meta",
          message: `Dispatched to ${res.sent_count || parsedRecipients.length} number(s). Verifying live delivery...`,
        });

        const msgIds = (res.results?.map((r) => r.message_id).filter(Boolean) as string[]) || [];
        if (msgIds.length > 0) {
          [3000, 6500, 12000].forEach((ms) => {
            setTimeout(() => {
              pollTrackedStatuses(msgIds);
            }, ms);
          });
        }
      }
    } catch (err: any) {
      const errMsg = err.message || "Failed to dispatch template.";
      setSendResult({
        success: false,
        error: errMsg,
      });
      showToast({
        type: "error",
        title: "Template Send Failed",
        message: errMsg,
      });
    } finally {
      setIsSending(false);
    }
  };

  // Subscribe to Pusher delivery status updates for recently sent templates
  useEffect(() => {
    const pusher = getPusherClient();
    if (!pusher) return;

    const channel = pusher.subscribe("whatsapp-inbox");
    const handleStatusUpdate = (data: {
      message_id: string;
      status: string;
      error_message?: string;
      errors?: any[];
    }) => {
      if (!data?.message_id) return;

      setSendResult((prev) => {
        if (!prev?.results) return prev;
        const idx = prev.results.findIndex((r) => r.message_id === data.message_id);
        if (idx === -1) return prev;

        const updatedResults = [...prev.results];
        const target = { ...updatedResults[idx] } as any;
        target.deliveryStatus = data.status;

        if (data.status === "failed") {
          target.success = false;
          target.error =
            data.error_message ||
            data.errors?.[0]?.error_data?.details ||
            data.errors?.[0]?.message ||
            data.errors?.[0]?.title ||
            "Delivery failed";
        }
        updatedResults[idx] = target;

        const sentCount = updatedResults.filter((r) => r.success).length;
        const failedCount = updatedResults.filter((r) => !r.success).length;

        return {
          ...prev,
          success: sentCount > 0,
          sent_count: sentCount,
          failed_count: failedCount,
          results: updatedResults,
        };
      });
    };

    channel.bind("status-update", handleStatusUpdate);
    return () => {
      channel.unbind("status-update", handleStatusUpdate);
    };
  }, []);

  const copyCommand = (cmd: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedTokenCmd(true);
    setTimeout(() => setCopiedTokenCmd(false), 2000);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-gradient-to-b from-stone-50/70 via-slate-50/50 to-white text-slate-800">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-600 to-amber-500 text-white flex items-center justify-center shadow-xs flex-shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Message Templates</span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200/60 font-mono">
                Meta Cloud API
              </span>
            </h1>
            <p className="text-xs text-slate-500">
              Manage pre-approved WhatsApp templates and broadcast messages to client numbers.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs transition disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-amber-600" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* Main Page Body */}
      <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
        {/* Token Expired Alert Banner */}
        {isTokenExpired && (
          <div className="rounded-2xl border border-rose-200/90 bg-rose-50/70 p-4 sm:p-5 shadow-xs transition animate-fade-in">
            <div className="flex items-start space-x-3.5">
              <div className="p-2 rounded-xl bg-rose-100 text-rose-700 flex-shrink-0 mt-0.5">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-rose-900 flex items-center gap-2">
                  <span>Meta Access Token Expired (OAuthException 190)</span>
                </h3>
                <p className="text-xs text-rose-800/90 mt-1 leading-relaxed">
                  The WhatsApp Cloud API Access Token in Cloudflare Worker has expired. Refresh your token in Cloudflare secrets to fetch and send templates.
                </p>

                <div className="mt-3.5 pt-3 border-t border-rose-200/70 flex flex-wrap items-center gap-3">
                  <div className="flex items-center space-x-2 bg-white/90 border border-rose-200 rounded-xl px-3 py-1.5 font-mono text-[11px] text-slate-800">
                    <span>npx wrangler secret put WHATSAPP_ACCESS_TOKEN</span>
                    <button
                      type="button"
                      onClick={() => copyCommand("npx wrangler secret put WHATSAPP_ACCESS_TOKEN")}
                      className="text-rose-600 hover:text-rose-800 transition"
                      title="Copy command"
                    >
                      {copiedTokenCmd ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <a
                    href="https://developers.facebook.com/apps"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center space-x-1.5 text-xs font-semibold text-rose-800 hover:text-rose-900 underline underline-offset-2"
                  >
                    <span>Open Meta App Dashboard</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Generic Error Warning */}
        {!isTokenExpired && error && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-900 flex items-start space-x-3">
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <span className="font-bold">Notice: </span>
              {error}
            </div>
          </div>
        )}

        {/* Content Layout Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* ============================================================= */}
          {/* LEFT COLUMN: Template Catalog & Filter (7 cols)               */}
          {/* ============================================================= */}
          <div className="lg:col-span-7 space-y-4">
            {/* Filter & Search Bar */}
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search templates by name or keyword..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-slate-50/80 hover:bg-slate-50 focus:bg-white border border-slate-200 focus:border-amber-500 rounded-xl text-xs text-slate-800 placeholder-slate-400 outline-none transition"
                />
              </div>

              {categories.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1 rounded-xl text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                        selectedCategory === cat
                          ? "bg-slate-900 text-white shadow-2xs"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Template Cards List */}
            {isLoading ? (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center space-y-3 shadow-xs">
                <RefreshCw className="w-6 h-6 animate-spin text-amber-600 mx-auto" />
                <p className="text-xs text-slate-500 font-medium">Fetching message templates from Meta...</p>
              </div>
            ) : filteredTemplates.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center space-y-3 shadow-xs">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <h3 className="text-sm font-semibold text-slate-700">No Templates Found</h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  {isTokenExpired
                    ? "Templates cannot be fetched while the Meta access token is expired. Update WHATSAPP_ACCESS_TOKEN and refresh."
                    : "No matching pre-approved templates found in your WhatsApp Business Account."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTemplates.map((tpl) => {
                  const isSelected = selectedTemplate?.name === tpl.name;
                  const tplHeader = tpl.components?.find((c) => c.type === "HEADER");
                  const { format: tplFormat, mediaUrl: tplMediaUrl } = extractHeaderMediaInfo(tplHeader);
                  const body = tpl.components?.find((c) => c.type === "BODY")?.text || "No preview body available";

                  return (
                    <div
                      key={tpl.id || tpl.name}
                      onClick={() => setSelectedTemplate(tpl)}
                      className={`p-4 rounded-2xl border transition cursor-pointer text-left select-none shadow-xs ${
                        isSelected
                          ? "bg-amber-50/40 border-amber-500/70 ring-2 ring-amber-400/20"
                          : "bg-white hover:bg-slate-50/70 border-slate-200/80 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-2">
                            <span className="font-mono font-bold text-xs text-slate-900 truncate">
                              {tpl.name}
                            </span>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase tracking-wider ${
                                tpl.status === "APPROVED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : tpl.status === "REJECTED"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {tpl.status || "UNKNOWN"}
                            </span>
                            {tplFormat && tplFormat !== "TEXT" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/60">
                                {tplFormat === "VIDEO" && <Video className="w-2.5 h-2.5" />}
                                {tplFormat === "IMAGE" && <ImageIcon className="w-2.5 h-2.5" />}
                                {tplFormat === "DOCUMENT" && <File className="w-2.5 h-2.5" />}
                                <span>{tplFormat}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center space-x-2 mt-1 text-[11px] text-slate-500 font-medium">
                            <span className="capitalize">{tpl.category || "General"}</span>
                            <span>•</span>
                            <span className="uppercase">{tpl.language || "en"}</span>
                          </div>
                        </div>

                        <ChevronRight
                          className={`w-4 h-4 flex-shrink-0 transition ${
                            isSelected ? "text-amber-600 translate-x-0.5" : "text-slate-400"
                          }`}
                        />
                      </div>

                      {/* Compact Card Media & Body Row */}
                      <div className="mt-2.5 flex items-start gap-3">
                        {tplMediaUrl && tplFormat === "IMAGE" && (
                          <img
                            src={tplMediaUrl}
                            alt={tpl.name}
                            referrerPolicy="no-referrer"
                            className="w-16 h-16 rounded-xl object-cover border border-slate-200 flex-shrink-0 bg-slate-100"
                          />
                        )}
                        {tplMediaUrl && tplFormat === "VIDEO" && (
                          <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 flex-shrink-0 bg-slate-900 relative flex items-center justify-center">
                            <video
                              src={tplMediaUrl}
                              muted
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-cover opacity-80"
                            />
                            <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                              <Video className="w-4 h-4 text-white drop-shadow" />
                            </div>
                          </div>
                        )}
                        <p className="flex-1 text-xs text-slate-600 line-clamp-2 leading-relaxed bg-slate-50/60 p-2.5 rounded-xl border border-slate-100 font-sans">
                          {body}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ============================================================= */}
          {/* RIGHT COLUMN: Live WhatsApp Preview & Broadcast Sender (5 cols) */}
          {/* ============================================================= */}
          <div className="lg:col-span-5 space-y-5">
            {selectedTemplate ? (
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden sticky top-24">
                {/* Header */}
                <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
                  <div className="flex items-center space-x-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-amber-600 flex-shrink-0" />
                    <span className="font-bold text-xs text-slate-800 truncate">
                      Broadcast Composer
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 uppercase">
                    {selectedTemplate.language}
                  </span>
                </div>

                <div className="p-5 space-y-5">
                  {/* WhatsApp Message Preview Bubble */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                      <span>WhatsApp Preview</span>
                    </label>

                    <div className="p-4 rounded-2xl bg-[#EFEAE2] border border-[#DDD5C7] shadow-inner font-sans">
                      <div className="max-w-[95%] bg-white rounded-2xl rounded-tl-xs p-3.5 shadow-xs space-y-2.5 text-slate-800">
                        {/* Media Header Preview (IMAGE / VIDEO / DOCUMENT) */}
                        {isMediaHeader && effectiveMediaUrl && !mediaLoadError && (
                          <div className="rounded-xl overflow-hidden border border-slate-200/80 bg-slate-100">
                            {headerFormat === "IMAGE" && (
                              <img
                                src={effectiveMediaUrl}
                                alt={selectedTemplate.name}
                                referrerPolicy="no-referrer"
                                onError={() => setMediaLoadError(true)}
                                className="w-full max-h-56 object-cover block"
                              />
                            )}
                            {headerFormat === "VIDEO" && (
                              <video
                                key={effectiveMediaUrl}
                                src={effectiveMediaUrl}
                                controls
                                playsInline
                                preload="metadata"
                                onError={() => setMediaLoadError(true)}
                                className="w-full max-h-60 bg-black block"
                              />
                            )}
                            {headerFormat === "DOCUMENT" && (
                              <a
                                href={effectiveMediaUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center space-x-2.5 p-3 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition"
                              >
                                <File className="w-5 h-5 text-amber-600 flex-shrink-0" />
                                <span className="truncate flex-1">Attached Document</span>
                                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                              </a>
                            )}
                          </div>
                        )}

                        {isMediaHeader && (!effectiveMediaUrl || mediaLoadError) && (
                          <div className="p-4 rounded-xl bg-slate-100 border border-dashed border-slate-300 text-center space-y-1 text-slate-500">
                            {headerFormat === "VIDEO" ? (
                              <Video className="w-6 h-6 mx-auto text-slate-400" />
                            ) : (
                              <ImageIcon className="w-6 h-6 mx-auto text-slate-400" />
                            )}
                            <p className="text-[11px] font-medium">
                              {mediaLoadError
                                ? "Could not load sample media preview (enter a public media URL below to preview & send)"
                                : `${headerFormat} Header Attached`}
                            </p>
                          </div>
                        )}

                        {/* Text Header Component */}
                        {headerComponent?.text && (
                          <div className="font-bold text-xs text-slate-900 leading-snug">
                            {headerComponent.text}
                          </div>
                        )}

                        {/* Body Component */}
                        <div className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                          {bodyComponent?.text || "[Template Body Content]"}
                        </div>

                        {/* Footer Component */}
                        {footerComponent?.text && (
                          <div className="text-[10px] text-slate-400 font-medium">
                            {footerComponent.text}
                          </div>
                        )}

                        {/* Buttons Preview */}
                        {buttonsComponent?.buttons && buttonsComponent.buttons.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 space-y-1.5">
                            {buttonsComponent.buttons.map((btn, idx) => (
                              <div
                                key={idx}
                                className="w-full py-1.5 px-3 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-center text-xs font-semibold text-emerald-700 flex items-center justify-center space-x-1.5"
                              >
                                {btn.type === "PHONE_NUMBER" && <Phone className="w-3 h-3" />}
                                {btn.type === "URL" && <Link2 className="w-3 h-3" />}
                                <span>{btn.text}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Media Header Controls (when template has IMAGE / VIDEO / DOCUMENT header) */}
                  {isMediaHeader && (
                    <div className="space-y-2 p-3 rounded-xl bg-slate-50/80 border border-slate-200/80">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                          {headerFormat === "VIDEO" ? (
                            <Video className="w-3.5 h-3.5 text-amber-600" />
                          ) : headerFormat === "IMAGE" ? (
                            <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                          ) : (
                            <File className="w-3.5 h-3.5 text-amber-600" />
                          )}
                          <span>{headerFormat} Header Media</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold transition cursor-pointer shadow-2xs">
                          {isUploadingMedia ? (
                            <RefreshCw className="w-3 h-3 animate-spin" />
                          ) : (
                            <Upload className="w-3 h-3" />
                          )}
                          <span>{isUploadingMedia ? "Uploading..." : "Upload File"}</span>
                          <input
                            type="file"
                            accept={
                              headerFormat === "VIDEO"
                                ? "video/mp4,video/3gpp"
                                : headerFormat === "IMAGE"
                                ? "image/jpeg,image/png,image/webp"
                                : ".pdf,.doc,.docx"
                            }
                            onChange={handleUploadMediaFile}
                            disabled={isUploadingMedia}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {uploadedMediaId ? (
                        <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-[11px]">
                          <span className="text-emerald-800 font-semibold truncate">
                            Uploaded Media ID: {uploadedMediaId}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setUploadedMediaId(null);
                              setLocalPreviewUrl((prev) => {
                                if (prev) URL.revokeObjectURL(prev);
                                return null;
                              });
                            }}
                            className="text-[10px] text-emerald-700 underline ml-2 cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>
                      ) : (
                        <input
                          type="url"
                          value={customMediaUrl}
                          onChange={(e) => {
                            setCustomMediaUrl(e.target.value);
                            setMediaLoadError(false);
                          }}
                          placeholder="https://example.com/media.mp4"
                          className="w-full px-3 py-2 bg-white border border-slate-200 focus:border-amber-500 rounded-xl text-[11px] font-mono text-slate-700 placeholder-slate-400 outline-none transition"
                        />
                      )}

                      {headerFormat === "VIDEO" && !uploadedMediaId && (
                        <p className="text-[10px] text-slate-500 leading-snug">
                          Tip: Sample MP4 URLs are automatically faststart-optimized before send. For guaranteed Android playback on large HD videos, upload an H.264 MP4 (≤720p).
                        </p>
                      )}
                    </div>
                  )}

                  {/* Recipients Input */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-amber-600" />
                        <span>Target Phone Number(s)</span>
                      </label>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {parsedRecipients.length} {parsedRecipients.length === 1 ? "number" : "numbers"}
                      </span>
                    </div>

                    <textarea
                      rows={3}
                      value={recipientsInput}
                      onChange={(e) => setRecipientsInput(e.target.value)}
                      placeholder="e.g. 918155896243, 919601475410&#10;(Separate multiple numbers with commas or newlines)"
                      className="w-full p-3 bg-slate-50/80 hover:bg-slate-50 focus:bg-white border border-slate-200 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-800 placeholder-slate-400 outline-none transition resize-none leading-relaxed"
                    />

                    {/* Quick Add from Recent Chats */}
                    {recentContacts.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[10px] font-medium text-slate-400 block">
                          Quick add from recent chats:
                        </span>
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                          {recentContacts.map((c) => {
                            const isAdded = parsedRecipients.includes(c.phone.replace(/[^0-9]/g, ""));
                            return (
                              <button
                                key={c.phone}
                                type="button"
                                onClick={() => handleAddRecipient(c.phone)}
                                disabled={isAdded}
                                className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition ${
                                  isAdded
                                    ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                                    : "bg-white hover:bg-amber-50 text-slate-700 hover:text-amber-900 border-slate-200 hover:border-amber-300 cursor-pointer"
                                }`}
                              >
                                <span>{c.name || c.phone}</span>
                                {isAdded ? <Check className="w-2.5 h-2.5 text-emerald-600" /> : <span className="text-amber-600">+</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Send Button */}
                  <button
                    type="button"
                    onClick={handleSendTemplate}
                    disabled={isSending || parsedRecipients.length === 0}
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-700 hover:to-amber-600 disabled:opacity-50 disabled:cursor-not-allowed shadow-xs transition flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    {isSending ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Sending Template...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>
                          Send Template ({parsedRecipients.length || 0})
                        </span>
                      </>
                    )}
                  </button>

                  {/* Send Results Report */}
                  {sendResult && (
                    <div
                      className={`p-3.5 rounded-xl border text-xs space-y-2 animate-fade-in ${
                        sendResult.success
                          ? "bg-emerald-50/80 border-emerald-200 text-emerald-900"
                          : "bg-rose-50/80 border-rose-200 text-rose-900"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <div className="flex items-center space-x-2">
                          {sendResult.success ? (
                            <>
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              <span>
                                Broadcast Report ({sendResult.sent_count || 0} active / {sendResult.failed_count || 0} failed)
                              </span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-4 h-4 text-rose-600" />
                              <span>Broadcast Failed</span>
                            </>
                          )}
                        </div>

                        {sendResult.results?.some((r) => r.message_id) && (
                          <button
                            type="button"
                            onClick={() => pollTrackedStatuses()}
                            disabled={isCheckingStatus}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/90 hover:bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 transition cursor-pointer"
                          >
                            <RefreshCw className={`w-2.5 h-2.5 ${isCheckingStatus ? "animate-spin" : ""}`} />
                            <span>Check Delivery</span>
                          </button>
                        )}
                      </div>

                      {sendResult.error && (
                        <p className="text-[11px] text-rose-800 leading-relaxed font-mono">
                          {sendResult.error}
                        </p>
                      )}

                      {sendResult.results && sendResult.results.length > 0 && (
                        <div className="space-y-1 pt-1 max-h-40 overflow-y-auto">
                          {sendResult.results.map((res: any, i: number) => (
                            <div
                              key={i}
                              className="flex flex-col gap-0.5 text-[11px] font-mono bg-white/80 px-2.5 py-1.5 rounded-lg border border-slate-100"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-slate-700 font-semibold">{res.to}</span>
                                {res.success ? (
                                  <span className="text-emerald-700 font-semibold flex items-center gap-1 capitalize">
                                    <Check className="w-3 h-3" /> {res.deliveryStatus || "Sent"}
                                  </span>
                                ) : (
                                  <span className="text-rose-600 font-semibold flex items-center gap-1">
                                    <XCircle className="w-3 h-3" /> Failed
                                  </span>
                                )}
                              </div>
                              {!res.success && res.error && (
                                <span className="text-[10px] text-rose-600 break-words leading-snug">
                                  {res.error}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center space-y-2 shadow-xs">
                <Smartphone className="w-8 h-8 text-slate-300 mx-auto" />
                <h4 className="text-xs font-semibold text-slate-600">No Template Selected</h4>
                <p className="text-[11px] text-slate-400">
                  Select a message template on the left to preview and broadcast to numbers.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
