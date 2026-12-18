import type {
  StoredMessage,
  ConversationSummary,
  Lead,
  WhatsAppTemplate,
  SendTemplateRequest,
  SendTemplateResponse,
  BillingStats,
  User,
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
  HotelBooking,
  HotelBookingsResponse,
  HotelRoomsResponse,
  CreateHotelBookingRequest,
  UpdateHotelBookingRequest,
} from "../types";
import { appendScopeQueryParams, getWhatsAppScope } from "./whatsappScope";

const WORKER_URL =
  process.env.NEXT_PUBLIC_WORKER_URL || "https://meta-whatsapp-webhook.dhruvangg.workers.dev";

export const AUTH_TOKEN_KEY = "barber_auth_token";

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(AUTH_TOKEN_KEY);
}

async function workerFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers || {});
  const token = getAuthToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401 && typeof window !== "undefined") {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
    window.dispatchEvent(new CustomEvent("auth-expired"));
  }
  return res;
}

let inFlightConversations: Promise<ConversationSummary[]> | null = null;

/**
 * Fetches active conversation threads.
 * Automatically deduplicates simultaneous in-flight requests (e.g. React StrictMode mount).
 */
export async function fetchConversations(force = false): Promise<ConversationSummary[]> {
  if (inFlightConversations && !force) {
    return inFlightConversations;
  }

  inFlightConversations = (async () => {
    try {
      const params = new URLSearchParams({ limit: "50" });
      appendScopeQueryParams(params);
      const res = await workerFetch(`${WORKER_URL}/api/conversations?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const data = await res.json();
      return data.conversations || [];
    } catch (err) {
      console.error("fetchConversations error:", err);
      return [];
    } finally {
      setTimeout(() => {
        inFlightConversations = null;
      }, 500);
    }
  })();

  return inFlightConversations;
}

const inFlightMessages = new Map<string, Promise<StoredMessage[]>>();

/**
 * Fetches message history for a specific phone number or all recent messages.
 * Automatically deduplicates simultaneous in-flight requests.
 */
export async function fetchMessages(phone?: string, force = false): Promise<StoredMessage[]> {
  const cleanPhone = phone ? phone.replace(/\D/g, "") : undefined;
  const scope = getWhatsAppScope();
  const scopeKey = scope.phoneNumberId || scope.businessNumbers || "default";
  const key = `${scopeKey}:${cleanPhone || "__all__"}`;
  if (inFlightMessages.has(key) && !force) {
    return inFlightMessages.get(key)!;
  }

  const promise = (async () => {
    try {
      const params = new URLSearchParams({ limit: "100" });
      if (cleanPhone) {
        params.set("phone", cleanPhone);
      }
      appendScopeQueryParams(params);
      const url = `${WORKER_URL}/api/messages?${params.toString()}`;

      const res = await workerFetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const data = await res.json();
      // Sort chronologically ascending for chat view
      const msgs: StoredMessage[] = data.messages || [];
      return msgs.sort((a, b) => a.timestamp - b.timestamp);
    } catch (err) {
      console.error("fetchMessages error:", err);
      return [];
    } finally {
      setTimeout(() => {
        inFlightMessages.delete(key);
      }, 500);
    }
  })();

  inFlightMessages.set(key, promise);
  return promise;
}

/**
 * Sends a human message to a customer.
 */
export async function sendHumanMessage(
  to: string,
  text: string
): Promise<{ success: boolean; message_id?: string; error?: string }> {
  try {
    const scope = getWhatsAppScope();
    const res = await workerFetch(`${WORKER_URL}/api/send-message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to,
        text,
        phone_number_id: scope.phoneNumberId,
      }),
    });

    const data = await res.json();
    return data;
  } catch (err: any) {
    console.error("sendHumanMessage error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Resumes automated bot replies for a contact after human advisor completes conversation.
 */
export async function resumeBotSession(
  phone: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/sessions/${encodeURIComponent(phone)}/resume`, {
      method: "POST",
    });
    return await res.json();
  } catch (err: any) {
    console.error("resumeBotSession error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Fetches captured Sarthi InvestMart leads.
 */
export async function fetchLeads(
  status?: string,
  service?: string
): Promise<Lead[]> {
  try {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (service) params.set("service", service);

    const res = await workerFetch(`${WORKER_URL}/api/leads?${params.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const data = await res.json();
    return data.leads || [];
  } catch (err) {
    console.error("fetchLeads error:", err);
    return [];
  }
}

/**
 * Updates a lead's status (new, contacted, qualified, closed).
 */
export async function updateLead(
  id: string,
  status: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/leads/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    return await res.json();
  } catch (err: any) {
    console.error("updateLead error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Checks backend health status.
 */
export async function checkBackendHealth(): Promise<{ status: string; environment?: string }> {
  try {
    const res = await fetch(`${WORKER_URL}/health`, { cache: "no-store" });
    if (!res.ok) return { status: "offline" };
    return await res.json();
  } catch {
    return { status: "offline" };
  }
}

/**
 * Fetches WhatsApp message usage metrics and conversation-based billing status.
 */
export async function fetchBillingStats(): Promise<BillingStats | null> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/billing-stats`, {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const data = await res.json();
    return data.stats || null;
  } catch (err) {
    console.error("fetchBillingStats error:", err);
    return null;
  }
}

/**
 * Fetches official conversation analytics directly from Meta Graph API.
 */
export async function fetchMetaAnalytics(): Promise<any> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/meta-analytics`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error("fetchMetaAnalytics error:", err);
    return null;
  }
}

/**
 * Fetches approved WhatsApp message templates from Meta via Cloudflare Worker.
 */
export async function fetchTemplates(): Promise<{
  success: boolean;
  templates: WhatsAppTemplate[];
  count: number;
  error?: string;
}> {
  try {
    const params = new URLSearchParams();
    appendScopeQueryParams(params);
    const qs = params.toString() ? `?${params.toString()}` : "";
    const res = await workerFetch(`${WORKER_URL}/api/templates${qs}`, {
      cache: "no-store",
    });
    const data = await res.json();
    return {
      success: !!data.success,
      templates: data.templates || [],
      count: data.count || (data.templates?.length ?? 0),
      error: data.error,
    };
  } catch (err: any) {
    console.error("fetchTemplates error:", err);
    return {
      success: false,
      templates: [],
      count: 0,
      error: err.message || "Failed to connect to backend",
    };
  }
}

/**
 * Sends a WhatsApp Template message to one or more recipient numbers.
 */
export async function sendWhatsAppTemplate(
  req: SendTemplateRequest
): Promise<SendTemplateResponse> {
  try {
    const scope = getWhatsAppScope();
    const res = await workerFetch(`${WORKER_URL}/api/send-template`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipients: req.recipients,
        templateName: req.templateName,
        language: req.language || "en_US",
        components: req.components,
        phone_number_id: scope.phoneNumberId,
      }),
    });
    const data = await res.json();
    return data;
  } catch (err: any) {
    console.error("sendWhatsAppTemplate error:", err);
    return {
      success: false,
      error: err.message || "Network request failed while sending template.",
    };
  }
}

/**
 * Uploads a local image/video/document directly to Meta WhatsApp Media API (with MP4 faststart).
 */
export async function uploadTemplateMedia(file: File): Promise<{
  success: boolean;
  media_id?: string;
  mime_type?: string;
  relocated_faststart?: boolean;
  error?: string;
}> {
  try {
    const formData = new FormData();
    formData.append("file", file);
    const scope = getWhatsAppScope();
    if (scope.phoneNumberId) {
      formData.append("phone_number_id", scope.phoneNumberId);
    }

    const res = await workerFetch(`${WORKER_URL}/api/upload-media`, {
      method: "POST",
      body: formData,
    });
    return await res.json();
  } catch (err: any) {
    console.error("uploadTemplateMedia error:", err);
    return { success: false, error: err.message || "Failed to upload media file" };
  }
}

/**
 * Polls live delivery status (sent, delivered, read, failed) for tracked message IDs.
 */
export async function fetchMessageStatuses(ids: string[]): Promise<{
  success: boolean;
  statuses: Array<{
    id: string;
    to: string;
    status: "sent" | "delivered" | "read" | "failed" | string;
    error_message?: string;
  }>;
}> {
  if (!ids || ids.length === 0) return { success: true, statuses: [] };
  try {
    const res = await workerFetch(
      `${WORKER_URL}/api/messages/statuses?ids=${encodeURIComponent(ids.join(","))}`,
      { cache: "no-store" }
    );
    if (!res.ok) return { success: false, statuses: [] };
    return await res.json();
  } catch (err) {
    console.error("fetchMessageStatuses error:", err);
    return { success: false, statuses: [] };
  }
}

// ==========================================
// Authentication & Multi-User Client APIs
// ==========================================

export async function apiLogin(credentials: LoginRequest): Promise<AuthResponse> {
  try {
    const res = await fetch(`${WORKER_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
    });
    const data = await res.json();
    return data;
  } catch (err: any) {
    console.error("apiLogin error:", err);
    return { success: false, error: err.message || "Failed to connect to authentication service." };
  }
}

export async function apiRegister(req: RegisterRequest): Promise<AuthResponse> {
  try {
    const res = await fetch(`${WORKER_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    const data = await res.json();
    return data;
  } catch (err: any) {
    console.error("apiRegister error:", err);
    return { success: false, error: err.message || "Registration failed." };
  }
}

export async function apiGetMe(token: string): Promise<{ success: boolean; user?: User; error?: string }> {
  try {
    const res = await fetch(`${WORKER_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const data = await res.json();
    return data;
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function apiUpdateProfile(
  token: string,
  updates: UpdateProfileRequest
): Promise<{ success: boolean; user?: User; error?: string }> {
  try {
    const res = await fetch(`${WORKER_URL}/api/auth/profile`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(updates),
    });
    const data = await res.json();
    return data;
  } catch (err: any) {
    console.error("apiUpdateProfile error:", err);
    return { success: false, error: err.message || "Profile update failed." };
  }
}

export async function apiGetUsers(token: string): Promise<{ success: boolean; users?: User[]; error?: string }> {
  try {
    const res = await fetch(`${WORKER_URL}/api/auth/users`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const data = await res.json();
    return data;
  } catch (err: any) {
    console.error("apiGetUsers error:", err);
    return { success: false, error: err.message };
  }
}

import type { SalonCategory, SalonService, SalonQueueResponse } from "../types";

/**
 * Fetches salon appointments for a specific date (defaults to today).
 */
export async function fetchSalonAppointments(date?: string): Promise<SalonQueueResponse> {
  try {
    const url = date
      ? `${WORKER_URL}/api/salon/appointments?date=${encodeURIComponent(date)}`
      : `${WORKER_URL}/api/salon/appointments`;
    const res = await workerFetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    return await res.json();
  } catch (err) {
    console.error("fetchSalonAppointments error:", err);
    return {
      success: false,
      date: date || "",
      counts: { pending: 0, completed: 0, total: 0 },
      pending: [],
      completed: [],
    };
  }
}

/**
 * Fetches salon service catalog and categories.
 */
export async function fetchSalonServices(): Promise<{
  success: boolean;
  categories: SalonCategory[];
  services: SalonService[];
}> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/salon/services`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    return await res.json();
  } catch (err) {
    console.error("fetchSalonServices error:", err);
    return { success: false, categories: [], services: [] };
  }
}

/**
 * Creates a walk-in / direct booking appointment.
 */
export async function createSalonAppointment(data: {
  customer_name: string;
  phone_number: string;
  date: string;
  time: string;
  services: string[];
  amount?: string;
  notes?: string;
}): Promise<{ success: boolean; appointment?: Lead; error?: string }> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/salon/appointments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return await res.json();
  } catch (err: any) {
    console.error("createSalonAppointment error:", err);
    return { success: false, error: err.message || "Failed to create appointment" };
  }
}

/**
 * Updates an appointment (services list, price amount, completion status, notes).
 */
export async function updateSalonAppointment(
  id: string,
  data: {
    status?: string;
    services?: string[];
    amount?: string;
    notes?: string;
    time?: string;
    date?: string;
  }
): Promise<{ success: boolean; appointment?: Lead; error?: string }> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/salon/appointments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return await res.json();
  } catch (err: any) {
    console.error("updateSalonAppointment error:", err);
    return { success: false, error: err.message || "Failed to update appointment" };
  }
}

// ==========================================
// WhatsApp Coexistence & Embedded Signup v4
// ==========================================

export async function fetchCoexistenceConfig(): Promise<{
  success: boolean;
  has_app_id?: boolean;
  has_app_secret?: boolean;
  app_id?: string | null;
}> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/coexistence/config`, { cache: "no-store" });
    return await res.json();
  } catch {
    return { success: false };
  }
}

export async function completeCoexistenceOnboarding(payload: {
  code?: string;
  waba_id?: string;
  phone_number_id?: string;
  business_id?: string;
  app_id?: string;
  coexistence?: boolean;
}): Promise<{
  success: boolean;
  waba_id?: string | null;
  phone_number_id?: string | null;
  business_id?: string | null;
  token_obtained?: boolean;
  steps?: Record<string, { status: string; detail?: string }>;
  error?: string;
}> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/coexistence/onboard`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message || "Onboarding request failed" };
  }
}

export async function fetchCoexistenceConnections(): Promise<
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
> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/coexistence/connections`, { cache: "no-store" });
    const data = await res.json();
    return data.connections || [];
  } catch {
    return [];
  }
}

export async function triggerCoexistenceDataSync(
  syncType: "smb_app_state_sync" | "history",
  phoneNumberId?: string
): Promise<{ success: boolean; request_id?: string; error?: string }> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/coexistence/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sync_type: syncType, phone_number_id: phoneNumberId }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to trigger sync" };
  }
}

// ==========================================
// Dashboard Branding Settings & Ably Realtime
// ==========================================

export interface DashboardSettings {
  dashboard_title: string;
  dashboard_subtitle: string;
  bot_enabled: boolean;
}

export async function fetchPublicSettings(): Promise<{
  success: boolean;
  dashboard_title?: string;
  dashboard_subtitle?: string;
}> {
  try {
    const res = await fetch(`${WORKER_URL}/api/settings/public`, { cache: "no-store" });
    return await res.json();
  } catch {
    return { success: false };
  }
}

export async function fetchAppSettings(): Promise<{
  success: boolean;
  settings?: DashboardSettings;
  error?: string;
}> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/settings`, { cache: "no-store" });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to fetch settings" };
  }
}

export async function updateAppSettings(
  updates: Partial<DashboardSettings>
): Promise<{ success: boolean; settings?: DashboardSettings; error?: string }> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to update settings" };
  }
}

export async function fetchRealtimeToken(format?: "sse"): Promise<{
  success: boolean;
  provider?: "ably" | "pusher" | "none";
  channel?: string;
  token?: string;
  expires?: number;
  tokenRequest?: any;
  pusherKey?: string;
  pusherCluster?: string;
}> {
  try {
    const params = new URLSearchParams();
    if (format) params.set("format", format);
    appendScopeQueryParams(params);
    const qs = params.toString() ? `?${params.toString()}` : "";
    const res = await workerFetch(`${WORKER_URL}/api/realtime/token${qs}`, {
      cache: "no-store",
    });
    if (!res.ok) return { success: false };
    return await res.json();
  } catch {
    return { success: false };
  }
}

// ==========================================
// Hotel Bookings & Rooms APIs
// ==========================================

/**
 * Fetches hotel bookings filtered by status and optional check-in/stay date.
 */
export async function fetchHotelBookings(
  status = "all",
  date = ""
): Promise<HotelBookingsResponse> {
  try {
    const params = new URLSearchParams();
    params.set("status", status || "all");
    params.set("date", date || "");
    const res = await workerFetch(`${WORKER_URL}/api/hotel/bookings?${params.toString()}`, {
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `HTTP error ${res.status}`);
    }
    return data;
  } catch (err: any) {
    console.error("fetchHotelBookings error:", err);
    return {
      success: false,
      hotel_name: "",
      counts: { total: 0, confirmed: 0, checked_in: 0, checked_out: 0, cancelled: 0 },
      bookings: [],
      error: err.message || "Failed to load hotel bookings",
    };
  }
}

/**
 * Fetches available hotel room catalog for walk-in/demo booking creation.
 */
export async function fetchHotelRooms(): Promise<HotelRoomsResponse> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/hotel/rooms`, {
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `HTTP error ${res.status}`);
    }
    return data;
  } catch (err: any) {
    console.error("fetchHotelRooms error:", err);
    return {
      success: false,
      hotel_name: "",
      rooms: [],
      error: err.message || "Failed to load hotel rooms",
    };
  }
}

/**
 * Creates a walk-in or demo hotel booking.
 */
export async function createHotelBooking(
  payload: CreateHotelBookingRequest
): Promise<{ success: boolean; booking?: HotelBooking; error?: string }> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/hotel/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok && data?.success !== false) {
      return { success: false, error: data?.error || `HTTP error ${res.status}` };
    }
    return data;
  } catch (err: any) {
    console.error("createHotelBooking error:", err);
    return { success: false, error: err.message || "Failed to create booking" };
  }
}

/**
 * Updates a hotel booking (status transitions or details).
 */
export async function updateHotelBooking(
  id: string,
  updates: UpdateHotelBookingRequest
): Promise<{ success: boolean; booking?: HotelBooking; error?: string }> {
  try {
    const res = await workerFetch(`${WORKER_URL}/api/hotel/bookings/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    const data = await res.json();
    if (!res.ok && data?.success !== false) {
      return { success: false, error: data?.error || `HTTP error ${res.status}` };
    }
    return data;
  } catch (err: any) {
    console.error("updateHotelBooking error:", err);
    return { success: false, error: err.message || "Failed to update booking" };
  }
}
