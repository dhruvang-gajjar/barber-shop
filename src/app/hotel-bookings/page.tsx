"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  BedDouble,
  Calendar,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  MessageSquare,
  Moon,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  User,
  Users,
  X,
  XCircle,
  AlertCircle,
  ArrowRight,
  Building2,
} from "lucide-react";
import {
  fetchHotelBookings,
  fetchHotelRooms,
  createHotelBooking,
  updateHotelBooking,
} from "@/lib/api";
import { subscribeRealtimeEvent } from "@/lib/realtime";
import { useToast } from "@/context/ToastContext";
import { formatPhoneNumber, formatRelativeTime, cn } from "@/lib/utils";
import type {
  HotelBooking,
  HotelBookingCounts,
  HotelBookingStatus,
  HotelRoom,
  Lead,
} from "@/types";

type StatusFilter = "all" | HotelBookingStatus;

const STATUS_TABS: Array<{ key: StatusFilter; label: string }> = [
  { key: "all", label: "All Bookings" },
  { key: "confirmed", label: "Confirmed" },
  { key: "checked_in", label: "Checked In" },
  { key: "checked_out", label: "Checked Out" },
  { key: "cancelled", label: "Cancelled" },
];

const STATUS_BADGE_MAP: Record<
  HotelBookingStatus,
  { label: string; className: string }
> = {
  confirmed: {
    label: "Confirmed",
    className: "bg-amber-50 text-amber-800 border-amber-200/80",
  },
  checked_in: {
    label: "Checked In",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
  },
  checked_out: {
    label: "Checked Out",
    className: "bg-blue-50 text-blue-800 border-blue-200/80",
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-rose-50 text-rose-700 border-rose-200/80",
  },
};

function getTodayIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return new Intl.DateTimeFormat("en-CA").format(dt);
}

function formatDateShort(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    if (!y || !m || !d) return dateStr;
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

function calculateNights(checkin: string, checkout: string): number {
  if (!checkin || !checkout) return 0;
  const start = new Date(`${checkin}T00:00:00`);
  const end = new Date(`${checkout}T00:00:00`);
  const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 0;
}

export default function HotelBookingsPage() {
  const { showToast } = useToast();

  // Bookings & filter state
  const [hotelName, setHotelName] = useState<string>("");
  const [bookings, setBookings] = useState<HotelBooking[]>([]);
  const [counts, setCounts] = useState<HotelBookingCounts>({
    total: 0,
    confirmed: 0,
    checked_in: 0,
    checked_out: 0,
    cancelled: 0,
  });
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Rooms & New Booking modal state
  const [rooms, setRooms] = useState<HotelRoom[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState<boolean>(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);

  const [guestName, setGuestName] = useState<string>("");
  const [phoneNumber, setPhoneNumber] = useState<string>("");
  const [selectedRoomId, setSelectedRoomId] = useState<string>("");
  const [checkinDate, setCheckinDate] = useState<string>(() => getTodayIST());
  const [checkoutDate, setCheckoutDate] = useState<string>(() =>
    addDays(getTodayIST(), 2)
  );
  const [guestsCount, setGuestsCount] = useState<number>(2);
  const [specialRequests, setSpecialRequests] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadBookings = useCallback(
    async (showLoader = false) => {
      if (showLoader) setIsLoading(true);
      setIsRefreshing(true);
      setErrorMessage(null);

      const res = await fetchHotelBookings(statusFilter, dateFilter);
      if (res.success) {
        setHotelName(res.hotel_name || "");
        setBookings(res.bookings || []);
        setCounts(
          res.counts || {
            total: 0,
            confirmed: 0,
            checked_in: 0,
            checked_out: 0,
            cancelled: 0,
          }
        );
      } else {
        setErrorMessage(res.error || "Unable to fetch hotel bookings.");
      }

      setIsLoading(false);
      setIsRefreshing(false);
    },
    [statusFilter, dateFilter]
  );

  const loadRooms = useCallback(async () => {
    setIsLoadingRooms(true);
    const res = await fetchHotelRooms();
    if (res.success) {
      if (res.hotel_name && !hotelName) {
        setHotelName(res.hotel_name);
      }
      const list = res.rooms || [];
      setRooms(list);
      if (list.length > 0) {
        setSelectedRoomId((prev) => prev || list[0].id);
      }
    }
    setIsLoadingRooms(false);
  }, [hotelName]);

  useEffect(() => {
    loadBookings(true);
  }, [loadBookings]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  // Listen to realtime WhatsApp bookings ("new-lead" when service === "Hotel")
  useEffect(() => {
    const unsub = subscribeRealtimeEvent<{ lead?: Lead; service?: string }>(
      "new-lead",
      (payload) => {
        const lead = payload?.lead;
        const service = lead?.service || payload?.service;
        if (service !== "Hotel") return;

        showToast({
          type: "info",
          title: `New WhatsApp Hotel Booking`,
          message: lead?.customer_name
            ? `${lead.customer_name} (${lead.phone_number})`
            : "Refreshing hotel bookings...",
        });
        loadBookings(false);
      }
    );

    return () => {
      unsub();
    };
  }, [loadBookings, showToast]);

  // Client-side search across visible bookings
  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return bookings;
    return bookings.filter((b) => {
      return (
        b.booking_ref?.toLowerCase().includes(q) ||
        b.guest_name?.toLowerCase().includes(q) ||
        b.phone_number?.toLowerCase().includes(q) ||
        b.room_name?.toLowerCase().includes(q) ||
        b.stay_label?.toLowerCase().includes(q) ||
        b.summary?.toLowerCase().includes(q)
      );
    });
  }, [bookings, searchQuery]);

  const handleStatusTransition = async (
    booking: HotelBooking,
    nextStatus: HotelBookingStatus
  ) => {
    setUpdatingId(booking.id);
    const res = await updateHotelBooking(booking.id, { status: nextStatus });
    if (res.success) {
      const label = STATUS_BADGE_MAP[nextStatus].label;
      showToast({
        type: nextStatus === "cancelled" ? "warning" : "success",
        title: `Booking ${booking.booking_ref} → ${label}`,
        message: `${booking.guest_name} (${booking.room_name})`,
      });
      await loadBookings(false);
    } else {
      showToast({
        type: "error",
        title: "Status Update Failed",
        message: res.error || "Could not update booking status.",
      });
    }
    setUpdatingId(null);
  };

  const openNewBookingModal = () => {
    const today = getTodayIST();
    setCheckinDate(today);
    setCheckoutDate(addDays(today, 2));
    setGuestName("");
    setPhoneNumber("");
    setGuestsCount(2);
    setSpecialRequests("");
    setModalError(null);
    if (rooms.length === 0) {
      loadRooms();
    } else if (!selectedRoomId) {
      setSelectedRoomId(rooms[0].id);
    }
    setIsAddModalOpen(true);
  };

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  const modalNights = useMemo(
    () => calculateNights(checkinDate, checkoutDate),
    [checkinDate, checkoutDate]
  );

  const estimatedModalTotal = useMemo(() => {
    if (!selectedRoom || modalNights <= 0) return 0;
    return selectedRoom.price_per_night * modalNights;
  }, [selectedRoom, modalNights]);

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!guestName.trim() || !phoneNumber.trim()) {
      setModalError("Guest name and phone number are required.");
      return;
    }
    if (!selectedRoomId) {
      setModalError("Please select a room.");
      return;
    }
    if (!checkinDate || !checkoutDate || calculateNights(checkinDate, checkoutDate) <= 0) {
      setModalError("Check-out date must be after check-in date.");
      return;
    }
    if (guestsCount < 1) {
      setModalError("Number of guests must be at least 1.");
      return;
    }

    setIsSubmitting(true);
    const res = await createHotelBooking({
      guest_name: guestName.trim(),
      phone_number: phoneNumber.trim(),
      room_id: selectedRoomId,
      checkin_date: checkinDate,
      checkout_date: checkoutDate,
      guests: guestsCount,
      special_requests: specialRequests.trim() || undefined,
    });

    if (res.success) {
      setIsAddModalOpen(false);
      showToast({
        type: "success",
        title: "Booking Created",
        message: res.booking
          ? `Ref ${res.booking.booking_ref} for ${res.booking.guest_name}`
          : "Walk-in / demo booking added.",
      });
      await loadBookings(false);
    } else {
      setModalError(res.error || "Failed to create hotel booking.");
    }
    setIsSubmitting(false);
  };

  const countForTab = (key: StatusFilter): number => {
    if (key === "all") return counts.total;
    return counts[key];
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 select-none">
      {/* Page Header & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-600 to-amber-500 text-white flex items-center justify-center shadow-xs">
              <BedDouble className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  Hotel Bookings
                </h1>
                {hotelName && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80">
                    <Building2 className="w-3 h-3 text-amber-600" />
                    {hotelName}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage WhatsApp reservations, check-ins, check-outs, and walk-in stays
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadBookings(true)}
            disabled={isRefreshing}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-xs font-medium shadow-xs transition cursor-pointer"
            title="Refresh Bookings"
          >
            <RefreshCw
              className={cn("w-3.5 h-3.5", isRefreshing && "animate-spin text-amber-600")}
            />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={openNewBookingModal}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 bg-gradient-to-r from-amber-600 via-amber-700 to-amber-800 hover:from-amber-500 hover:to-amber-700 text-white font-medium text-xs rounded-xl shadow-sm transition active:scale-[0.98] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Walk-in / Demo</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards from `counts` */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4 mb-6">
        <button
          type="button"
          onClick={() => setStatusFilter("all")}
          className={cn(
            "text-left bg-gradient-to-br from-slate-50/90 via-white to-white border rounded-2xl p-4 shadow-xs transition cursor-pointer",
            statusFilter === "all"
              ? "border-slate-400 ring-1 ring-slate-300/60"
              : "border-slate-200 hover:border-slate-300"
          )}
        >
          <div className="flex items-center justify-between text-slate-600 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Total</span>
            <div className="p-1.5 bg-slate-100 rounded-lg">
              <BedDouble className="w-3.5 h-3.5 text-slate-700" />
            </div>
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-bold text-slate-900">{counts.total}</span>
            <span className="text-xs text-slate-500 font-medium">stays</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("confirmed")}
          className={cn(
            "text-left bg-gradient-to-br from-amber-50/80 via-white to-white border rounded-2xl p-4 shadow-xs transition cursor-pointer",
            statusFilter === "confirmed"
              ? "border-amber-400 ring-1 ring-amber-400/40"
              : "border-amber-200/80 hover:border-amber-300"
          )}
        >
          <div className="flex items-center justify-between text-amber-800/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Confirmed</span>
            <div className="p-1.5 bg-amber-100/70 rounded-lg">
              <Clock className="w-3.5 h-3.5 text-amber-700" />
            </div>
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-bold text-slate-900">{counts.confirmed}</span>
            <span className="text-xs text-slate-500 font-medium">upcoming</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("checked_in")}
          className={cn(
            "text-left bg-gradient-to-br from-emerald-50/80 via-white to-white border rounded-2xl p-4 shadow-xs transition cursor-pointer",
            statusFilter === "checked_in"
              ? "border-emerald-400 ring-1 ring-emerald-400/40"
              : "border-emerald-200/80 hover:border-emerald-300"
          )}
        >
          <div className="flex items-center justify-between text-emerald-800/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Checked In</span>
            <div className="p-1.5 bg-emerald-100/70 rounded-lg">
              <LogIn className="w-3.5 h-3.5 text-emerald-700" />
            </div>
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-bold text-slate-900">{counts.checked_in}</span>
            <span className="text-xs text-slate-500 font-medium">in-house</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("checked_out")}
          className={cn(
            "text-left bg-gradient-to-br from-blue-50/80 via-white to-white border rounded-2xl p-4 shadow-xs transition cursor-pointer",
            statusFilter === "checked_out"
              ? "border-blue-400 ring-1 ring-blue-400/40"
              : "border-blue-200/80 hover:border-blue-300"
          )}
        >
          <div className="flex items-center justify-between text-blue-800/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Checked Out</span>
            <div className="p-1.5 bg-blue-100/70 rounded-lg">
              <CheckCircle2 className="w-3.5 h-3.5 text-blue-700" />
            </div>
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-bold text-slate-900">{counts.checked_out}</span>
            <span className="text-xs text-slate-500 font-medium">completed</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("cancelled")}
          className={cn(
            "text-left bg-gradient-to-br from-rose-50/70 via-white to-white border rounded-2xl p-4 shadow-xs transition cursor-pointer col-span-2 sm:col-span-1",
            statusFilter === "cancelled"
              ? "border-rose-400 ring-1 ring-rose-400/40"
              : "border-rose-200/80 hover:border-rose-300"
          )}
        >
          <div className="flex items-center justify-between text-rose-800/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Cancelled</span>
            <div className="p-1.5 bg-rose-100/70 rounded-lg">
              <XCircle className="w-3.5 h-3.5 text-rose-700" />
            </div>
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-bold text-slate-900">{counts.cancelled}</span>
            <span className="text-xs text-slate-500 font-medium">void</span>
          </div>
        </button>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex items-center space-x-2 sm:space-x-3 border-b border-slate-200 mb-4 overflow-x-auto">
        {STATUS_TABS.map((tab) => {
          const isActive = statusFilter === tab.key;
          const tabCount = countForTab(tab.key);
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={cn(
                "flex items-center space-x-2 pb-2.5 px-3 text-xs font-medium border-b-2 transition whitespace-nowrap cursor-pointer",
                isActive
                  ? "border-slate-900 text-slate-900 font-semibold"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "text-[11px] px-2 py-0.5 rounded-full",
                  isActive
                    ? "bg-slate-900 text-white font-bold shadow-2xs"
                    : "bg-slate-100 text-slate-600 border border-slate-200"
                )}
              >
                {tabCount}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Date Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs flex flex-col md:flex-row items-stretch md:items-center gap-3 mb-5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by booking ref, guest name, phone, or room..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-8 py-2 bg-slate-50/60 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 focus:bg-white transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-2 p-0.5 text-slate-400 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex items-center">
            <Calendar className="w-3.5 h-3.5 text-amber-600 absolute left-3 pointer-events-none" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="pl-8 pr-3 py-2 bg-slate-50/60 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 focus:bg-white transition"
              aria-label="Filter by date"
            />
          </div>

          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter("")}
              className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-medium transition cursor-pointer whitespace-nowrap"
            >
              Clear Date
            </button>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {errorMessage && (
        <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => loadBookings(true)}
            className="px-2.5 py-1 bg-white border border-rose-200 rounded-lg font-semibold hover:bg-rose-100 transition"
          >
            Retry
          </button>
        </div>
      )}

      {/* Bookings List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-white border border-slate-200 rounded-2xl p-4 animate-pulse flex items-center justify-between shadow-xs"
            >
              <div className="flex items-center space-x-3.5">
                <div className="w-20 h-16 bg-slate-100 rounded-xl" />
                <div className="space-y-2">
                  <div className="w-40 h-3.5 bg-slate-100 rounded" />
                  <div className="w-28 h-2.5 bg-slate-100 rounded" />
                  <div className="w-52 h-2.5 bg-slate-100 rounded" />
                </div>
              </div>
              <div className="w-28 h-8 bg-slate-100 rounded-xl" />
            </div>
          ))}
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="bg-white/85 border border-slate-200 rounded-2xl p-10 text-center shadow-xs">
          <BedDouble className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
          <h3 className="text-sm font-semibold text-slate-800 mb-1">
            No Hotel Bookings Found
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto mb-4">
            {searchQuery || statusFilter !== "all" || dateFilter
              ? "Try clearing your search, date, or status filter to see other reservations."
              : "Reservations booked via WhatsApp AI or walk-in guests will appear here automatically."}
          </p>
          <div className="flex items-center justify-center gap-2">
            {(searchQuery || statusFilter !== "all" || dateFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                  setDateFilter("");
                }}
                className="px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-medium text-xs rounded-xl shadow-xs transition cursor-pointer"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={openNewBookingModal}
              className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white font-medium text-xs rounded-xl shadow-sm transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Walk-in / Demo</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBookings.map((booking) => {
            const badge =
              STATUS_BADGE_MAP[booking.status] || STATUS_BADGE_MAP.confirmed;
            const isUpdating = updatingId === booking.id;
            const canCheckIn = booking.status === "confirmed";
            const canCheckOut = booking.status === "checked_in";
            const canCancel =
              booking.status === "confirmed" || booking.status === "checked_in";

            return (
              <div
                key={booking.id}
                className="bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-4 shadow-xs transition select-text"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Room Thumbnail + Guest & Stay Details */}
                  <div className="flex items-start gap-3.5 min-w-0">
                    {/* Room Thumbnail */}
                    <div className="w-20 h-20 sm:w-24 sm:h-20 rounded-xl bg-slate-100 border border-slate-200/80 overflow-hidden flex-shrink-0 flex items-center justify-center">
                      {booking.room_image ? (
                        <img
                          src={booking.room_image}
                          alt={booking.room_name || "Hotel room"}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <BedDouble className="w-6 h-6 text-slate-400" />
                      )}
                    </div>

                    {/* Booking Details */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white tracking-wider">
                          {booking.booking_ref}
                        </span>
                        <h3 className="font-semibold text-slate-900 text-sm truncate">
                          {booking.guest_name || "Guest"}
                        </h3>
                        <span
                          className={cn(
                            "text-[10px] font-semibold px-2 py-0.5 rounded-full border uppercase tracking-wider",
                            badge.className
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>

                      {/* Room Name & Amount */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-800 bg-amber-50 border border-amber-200/70 px-2 py-0.5 rounded-md">
                          <BedDouble className="w-3 h-3 text-amber-600" />
                          {booking.room_name || "Standard Room"}
                        </span>

                        <span className="font-bold text-slate-900 text-sm">
                          {booking.amount || "—"}
                        </span>

                        <span className="text-[11px] text-slate-400">
                          Booked {formatRelativeTime(booking.created_at)}
                        </span>
                      </div>

                      {/* Dates, Nights, Guests, Phone */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-xs text-slate-600">
                        <div className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                          <Calendar className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                          <span>{formatDateShort(booking.checkin_date)}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span>{formatDateShort(booking.checkout_date)}</span>
                        </div>

                        {booking.nights != null && (
                          <div className="inline-flex items-center gap-1 text-slate-600">
                            <Moon className="w-3.5 h-3.5 text-slate-400" />
                            <span>
                              {booking.nights} {booking.nights === 1 ? "night" : "nights"}
                            </span>
                          </div>
                        )}

                        {booking.guests != null && (
                          <div className="inline-flex items-center gap-1 text-slate-600">
                            <Users className="w-3.5 h-3.5 text-slate-400" />
                            <span>
                              {booking.guests} {booking.guests === 1 ? "guest" : "guests"}
                            </span>
                          </div>
                        )}

                        <div className="inline-flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          <a
                            href={`tel:${booking.phone_number}`}
                            className="font-mono text-[11px] hover:text-slate-900 hover:underline transition"
                          >
                            {formatPhoneNumber(booking.phone_number)}
                          </a>
                          <Link
                            href={`/chat?phone=${encodeURIComponent(booking.phone_number)}`}
                            className="ml-0.5 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px] font-medium inline-flex items-center gap-1 transition"
                            title="Open WhatsApp Chat"
                          >
                            <MessageSquare className="w-3 h-3 text-emerald-600" />
                            <span>Chat</span>
                          </Link>
                        </div>
                      </div>

                      {/* Summary / Special Requests */}
                      {booking.summary && (
                        <p className="text-[11px] text-slate-500 mt-1.5 line-clamp-2">
                          {booking.summary}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Status Transition Actions */}
                  <div className="flex flex-wrap items-center gap-2 self-end lg:self-center flex-shrink-0">
                    {canCheckIn && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => handleStatusTransition(booking, "checked_in")}
                        className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white font-medium text-xs inline-flex items-center gap-1.5 shadow-xs transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>{isUpdating ? "Updating..." : "Check In"}</span>
                      </button>
                    )}

                    {canCheckOut && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => handleStatusTransition(booking, "checked_out")}
                        className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white font-medium text-xs inline-flex items-center gap-1.5 shadow-xs transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{isUpdating ? "Updating..." : "Check Out"}</span>
                      </button>
                    )}

                    {canCancel && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => handleStatusTransition(booking, "cancelled")}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-xs font-medium text-slate-600 hover:text-rose-700 shadow-xs transition disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}

                    {!canCheckIn && !canCheckOut && !canCancel && (
                      <span className="text-[11px] font-medium text-slate-400 px-2">
                        {booking.status === "checked_out" ? "Stay completed" : "Cancelled"}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* ADD WALK-IN / DEMO BOOKING MODAL                                  */}
      {/* ================================================================= */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-slate-900 text-base flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span>New Walk-in / Demo Booking</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Creates a confirmed reservation{hotelName ? ` at ${hotelName}` : ""}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleCreateBooking} className="flex-1 overflow-y-auto p-4 space-y-4">
              {modalError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-500 flex-shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Guest Name & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Guest Name *
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Aarav Mehta"
                      className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    WhatsApp / Phone Number *
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="tel"
                      required
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+91 9876543210"
                      className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Check-in, Check-out, Guests */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Check-in Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={checkinDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCheckinDate(val);
                      if (checkoutDate <= val) {
                        setCheckoutDate(addDays(val, 1));
                      }
                    }}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Check-out Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={checkinDate ? addDays(checkinDate, 1) : undefined}
                    value={checkoutDate}
                    onChange={(e) => setCheckoutDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Guests *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={selectedRoom?.max_guests || 10}
                    required
                    value={guestsCount}
                    onChange={(e) => setGuestsCount(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Room Selector */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Select Room *
                  </label>
                  {selectedRoom && (
                    <span className="text-[11px] text-slate-500">
                      Max {selectedRoom.max_guests} guests · {selectedRoom.size_sqm} m²
                    </span>
                  )}
                </div>

                {isLoadingRooms ? (
                  <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                    Loading rooms...
                  </div>
                ) : rooms.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                    No rooms returned from server.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 max-h-52 overflow-y-auto p-2 bg-slate-50/70 rounded-xl border border-slate-200">
                    {rooms.map((room) => {
                      const isSelected = selectedRoomId === room.id;
                      const thumb = room.images?.[0];
                      return (
                        <label
                          key={room.id}
                          className={cn(
                            "flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition select-none",
                            isSelected
                              ? "bg-amber-50/80 border-amber-300 ring-1 ring-amber-400/20"
                              : "bg-white border-slate-200 hover:border-slate-300"
                          )}
                        >
                          <input
                            type="radio"
                            name="hotel_room"
                            value={room.id}
                            checked={isSelected}
                            onChange={() => {
                              setSelectedRoomId(room.id);
                              if (guestsCount > room.max_guests) {
                                setGuestsCount(room.max_guests);
                              }
                            }}
                            className="accent-amber-600"
                          />

                          <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex-shrink-0 flex items-center justify-center">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={room.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <BedDouble className="w-4 h-4 text-slate-400" />
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {room.name}
                              </p>
                              <span className="text-xs font-bold text-amber-700 whitespace-nowrap">
                                {room.price_formatted || `₹${room.price_per_night.toLocaleString("en-IN")}`}/night
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {room.features}
                            </p>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Up to {room.max_guests} guests · {room.size_sqm} m²
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Special Requests */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Special Requests (Optional)
                </label>
                <textarea
                  rows={2}
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  placeholder="Early check-in, high floor, airport pickup..."
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              {/* Modal Footer */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-semibold">
                    Estimated Stay ({modalNights} {modalNights === 1 ? "night" : "nights"})
                  </span>
                  <p className="text-base font-bold text-slate-900">
                    ₹{estimatedModalTotal.toLocaleString("en-IN")}
                  </p>
                </div>

                <div className="flex space-x-2">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 transition shadow-2xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || !selectedRoomId}
                    className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white font-medium text-xs transition disabled:opacity-50 shadow-sm cursor-pointer"
                  >
                    {isSubmitting ? "Creating..." : "Create Booking"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
