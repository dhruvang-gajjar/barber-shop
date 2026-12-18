export interface StoredMessage {
  id: string;
  from_number: string;
  to_number: string;
  sender_name?: string | null;
  text?: string | null;
  type: string;
  direction: "inbound" | "outbound";
  status: "received" | "sent" | "delivered" | "read" | "failed";
  timestamp: number;
  metadata_json?: string | null;
}

export interface ConversationSummary {
  phone_number: string;
  sender_name: string;
  last_message: string;
  last_timestamp: number;
  last_direction: "inbound" | "outbound";
  unread_count: number;
  business_number?: string;
}

export interface Lead {
  id: string;
  customer_name?: string;
  phone_number: string;
  service: string;
  sub_service?: string;
  amount?: string;
  goal?: string;
  time_horizon?: string;
  existing_customer?: boolean;
  callback_time?: string;
  summary?: string;
  status: "new" | "contacted" | "qualified" | "closed" | "completed" | string;
  created_at: number;
}

export interface TemplateComponent {
  type: "HEADER" | "BODY" | "FOOTER" | "BUTTONS" | string;
  format?: "TEXT" | "IMAGE" | "DOCUMENT" | "VIDEO" | string;
  text?: string;
  example?: any;
  buttons?: Array<{
    type: string;
    text: string;
    url?: string;
    phone_number?: string;
  }>;
}

export interface WhatsAppTemplate {
  name: string;
  status: "APPROVED" | "PENDING" | "REJECTED" | "PAUSED" | string;
  category: "MARKETING" | "UTILITY" | "AUTHENTICATION" | string;
  language: string;
  id: string;
  components?: TemplateComponent[];
}

export interface SendTemplateRequest {
  recipients: string[];
  templateName: string;
  language?: string;
  components?: any[];
}

export interface SendTemplateResponse {
  success: boolean;
  total?: number;
  sent_count?: number;
  failed_count?: number;
  results?: Array<{
    to: string;
    success: boolean;
    message_id?: string;
    error?: string;
  }>;
  error?: string;
}

export interface BillingStats {
  total_messages: number;
  free_messages: number;
  chargeable_messages: number;
  inbound_messages: number;
  outbound_messages: number;
  outbound_templates: number;
  free_conversations_used: number;
  free_conversations_limit: number;
  free_conversations_remaining: number;
  chargeable_conversations: number;
  estimated_cost_inr: string;
  currency: string;
  month: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: "admin" | "advisor" | "manager";
  phone?: string | null;
  avatar_url?: string | null;
  created_at: number;
  updated_at: number;
}

export interface AuthResponse {
  success: boolean;
  token?: string;
  user?: User;
  error?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
  role?: "admin" | "advisor" | "manager";
  phone?: string;
}

export interface UpdateProfileRequest {
  name?: string;
  email?: string;
  phone?: string;
  currentPassword?: string;
  newPassword?: string;
}

export interface SalonCategory {
  id: string;
  title: string;
}

export interface SalonService {
  id: string;
  categoryId: string;
  title: string;
  price: number;
  durationMinutes: number;
  description: string;
}

export interface SalonQueueResponse {
  success: boolean;
  date: string;
  counts: {
    pending: number;
    completed: number;
    total: number;
  };
  pending: Lead[];
  completed: Lead[];
}

export type HotelBookingStatus = "confirmed" | "checked_in" | "checked_out" | "cancelled";

export interface HotelBookingCounts {
  total: number;
  confirmed: number;
  checked_in: number;
  checked_out: number;
  cancelled: number;
}

export interface HotelBooking {
  id: string;
  booking_ref: string;
  guest_name: string;
  phone_number: string;
  room_id: string | null;
  room_name: string;
  room_image: string | null;
  checkin_date: string | null;
  checkout_date: string | null;
  stay_label: string;
  nights: number | null;
  guests: number | null;
  amount: string;
  summary: string;
  status: HotelBookingStatus;
  created_at: number;
}

export interface HotelBookingsResponse {
  success: boolean;
  hotel_name: string;
  counts: HotelBookingCounts;
  bookings: HotelBooking[];
  error?: string;
}

export interface HotelRoom {
  id: string;
  name: string;
  price_per_night: number;
  price_formatted: string;
  features: string;
  size_sqm: number;
  max_guests: number;
  images: string[];
}

export interface HotelRoomsResponse {
  success: boolean;
  hotel_name: string;
  rooms: HotelRoom[];
  error?: string;
}

export interface CreateHotelBookingRequest {
  guest_name: string;
  phone_number: string;
  room_id: string;
  checkin_date: string;
  checkout_date: string;
  guests: number;
  special_requests?: string;
}

export interface UpdateHotelBookingRequest {
  status?: HotelBookingStatus;
  room_id?: string;
  guest_name?: string;
  phone_number?: string;
  amount?: string;
  summary?: string;
}
