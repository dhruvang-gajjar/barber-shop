export interface WhatsAppScopeConfig {
  phoneNumberId?: string;
  businessNumbers?: string;
  isEnvLocked: boolean;
}

const ENV_PHONE_NUMBER_ID = (
  process.env.NEXT_PUBLIC_WHATSAPP_PHONE_NUMBER_ID || ""
).trim();
const ENV_BUSINESS_NUMBERS = (
  process.env.NEXT_PUBLIC_WHATSAPP_BUSINESS_NUMBERS || ""
).trim();

const PIN_STORAGE_KEY = "scalemap_pinned_whatsapp_scope";

function normalizeDigits(value?: string | null): string {
  return (value || "").replace(/\D/g, "");
}

function isMatchingNumber(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 10 && b.length >= 10) {
    return a.endsWith(b) || b.endsWith(a);
  }
  return false;
}

/**
 * Returns the active WhatsApp Business number / Phone Number ID scope for this
 * dashboard deployment. Build-time Vercel env vars take strict precedence over any
 * browser-local pin so separate client deployments remain completely isolated.
 */
export function getWhatsAppScope(): WhatsAppScopeConfig {
  if (ENV_PHONE_NUMBER_ID || ENV_BUSINESS_NUMBERS) {
    return {
      phoneNumberId: ENV_PHONE_NUMBER_ID || undefined,
      businessNumbers: ENV_BUSINESS_NUMBERS || ENV_PHONE_NUMBER_ID || undefined,
      isEnvLocked: true,
    };
  }

  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(PIN_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          phoneNumberId?: string;
          businessNumbers?: string;
        };
        if (parsed.phoneNumberId || parsed.businessNumbers) {
          return {
            phoneNumberId: parsed.phoneNumberId || undefined,
            businessNumbers:
              parsed.businessNumbers || parsed.phoneNumberId || undefined,
            isEnvLocked: false,
          };
        }
      }
    } catch {}
  }

  return { isEnvLocked: false };
}

export function setPinnedWhatsAppScope(
  scope: { phoneNumberId?: string; businessNumbers?: string } | null
): void {
  if (typeof window === "undefined") return;
  try {
    if (!scope || (!scope.phoneNumberId && !scope.businessNumbers)) {
      window.localStorage.removeItem(PIN_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(scope));
    }
    window.dispatchEvent(new CustomEvent("whatsapp-scope-changed"));
  } catch {}
}

export function appendScopeQueryParams(params: URLSearchParams): void {
  const scope = getWhatsAppScope();
  if (scope.phoneNumberId && !params.has("phone_number_id")) {
    params.set("phone_number_id", scope.phoneNumberId);
  }
  if (scope.businessNumbers && !params.has("business_numbers")) {
    params.set("business_numbers", scope.businessNumbers);
  }
}

/**
 * Verifies whether a real-time Pusher `new-message` event belongs to the
 * current deployment's WhatsApp Business line.
 */
export function matchesWhatsAppScopeEvent(data: {
  phone_number_id?: string | null;
  message?: {
    from_number?: string | null;
    to_number?: string | null;
    direction?: string | null;
    metadata_json?: string | null;
  };
}): boolean {
  const scope = getWhatsAppScope();
  if (!scope.phoneNumberId && !scope.businessNumbers) return true;

  let eventPhoneId = data?.phone_number_id ? String(data.phone_number_id).trim() : "";
  if (!eventPhoneId && data?.message?.metadata_json) {
    try {
      const meta = JSON.parse(data.message.metadata_json);
      if (meta?.phone_number_id) {
        eventPhoneId = String(meta.phone_number_id).trim();
      }
    } catch {}
  }

  if (scope.phoneNumberId && eventPhoneId) {
    return eventPhoneId === scope.phoneNumberId;
  }

  const allowedDigits = [
    ...(scope.businessNumbers ? scope.businessNumbers.split(",") : []),
    ...(scope.phoneNumberId ? [scope.phoneNumberId] : []),
  ]
    .map((s) => normalizeDigits(s))
    .filter(Boolean);

  if (allowedDigits.length === 0) return true;

  const msg = data?.message;
  if (!msg) return false;
  const bizSide =
    msg.direction === "inbound" ? msg.to_number : msg.from_number;
  const bizDigits = normalizeDigits(bizSide);

  if (bizDigits && allowedDigits.some((a) => isMatchingNumber(a, bizDigits))) {
    return true;
  }

  return false;
}
