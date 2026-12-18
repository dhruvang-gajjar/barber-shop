"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Users,
  BedDouble,
  MessageSquare,
  FileText,
  QrCode,
  Settings,
  Bell,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useNotification } from "@/context/NotificationContext";
import { useSettings, getTitleInitials } from "@/context/SettingsContext";

export default function Navbar() {
  const pathname = usePathname();
  const { logout, user } = useAuth();
  const { settings } = useSettings();
  const { unreadCount, permission, requestPermission, isSupported } = useNotification();
  const initials = getTitleInitials(settings.dashboard_title);

  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  const isQueue = pathname === "/";
  const isHotelBookings = pathname === "/hotel-bookings" || pathname?.startsWith("/hotel-bookings/");
  const isChat = pathname === "/chat";
  const isTemplates = pathname === "/templates";
  const isOnboarding = pathname === "/onboarding";
  const isSettings = pathname === "/settings";

  return (
    <>
      {/* ================================================================= */}
      {/* DESKTOP APP DRAWER / SIDEBAR (md and above)                      */}
      {/* ================================================================= */}
      <aside className="hidden md:flex flex-col w-64 h-screen sticky top-0 bg-white/95 backdrop-blur-md border-r border-slate-200/90 shadow-[1px_0_4px_rgba(0,0,0,0.03)] z-30 select-none flex-shrink-0">
        {/* Brand Header */}
        <div className="border-b border-slate-100 p-4">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-600 to-amber-500 text-white flex items-center justify-center font-bold text-sm shadow-xs flex-shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <h1 className="font-bold tracking-wider text-xs sm:text-sm bg-gradient-to-r from-slate-900 via-stone-800 to-amber-700 bg-clip-text text-transparent uppercase font-mono truncate">
                {settings.dashboard_title}
              </h1>
              <p className="text-[10px] text-slate-400 font-medium tracking-wide truncate">
                {settings.dashboard_subtitle}
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3.5 space-y-1.5 overflow-y-auto">
          <Link
            href="/"
            className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
              isQueue
                ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <Users className="w-4 h-4 flex-shrink-0" />
            <span>Queue</span>
          </Link>

          <Link
            href="/hotel-bookings"
            className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
              isHotelBookings
                ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <BedDouble className="w-4 h-4 flex-shrink-0" />
            <span>Hotel Bookings</span>
          </Link>

          <Link
            href="/chat"
            className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
              isChat
                ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <div className="flex items-center space-x-3 min-w-0">
              <MessageSquare className="w-4 h-4 flex-shrink-0" />
              <span>Chat</span>
            </div>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-white shadow-xs">
                {unreadCount}
              </span>
            )}
          </Link>

          <Link
            href="/templates"
            className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
              isTemplates
                ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <FileText className="w-4 h-4 flex-shrink-0" />
            <span>Templates</span>
          </Link>

          <Link
            href="/onboarding"
            className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
              isOnboarding
                ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <QrCode className="w-4 h-4 flex-shrink-0" />
            <span>Connect WhatsApp</span>
          </Link>

          <Link
            href="/settings"
            className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
              isSettings
                ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <Settings className="w-4 h-4 flex-shrink-0" />
            <span>Settings</span>
          </Link>

          {/* Desktop Push Alerts Status & Prompt */}
          {isSupported && (
            <div className="pt-4 mt-4 border-t border-slate-100">
              {permission === "granted" ? (
                <div className="px-3.5 py-2 rounded-xl bg-emerald-50/80 border border-emerald-200/60 flex items-center justify-between text-emerald-800 text-xs">
                  <div className="flex items-center space-x-2">
                    <Bell className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="font-semibold text-[11px]">Alerts Active</span>
                  </div>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-emerald-200 animate-pulse" />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={requestPermission}
                  className="w-full flex items-center space-x-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-amber-50 border border-slate-200 hover:border-amber-200 text-slate-700 hover:text-amber-800 text-xs font-medium transition cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                  <span>Enable Push Alerts</span>
                </button>
              )}
            </div>
          )}
        </nav>

        {/* User Info & Logout Footer */}
        <div className="p-3.5 border-t border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-600 to-amber-800 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 shadow-2xs">
              {user?.name ? user.name.slice(0, 2).toUpperCase() : "BA"}
            </div>
            <div className="truncate">
              <p className="text-xs font-semibold text-slate-800 truncate">
                {user?.name || "Admin"}
              </p>
              <p className="text-[10px] text-slate-400 truncate">{user?.email || "Manager"}</p>
            </div>
          </div>

          <button
            onClick={logout}
            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition cursor-pointer"
            title="Sign Out"
            aria-label="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* ================================================================= */}
      {/* MOBILE TOP BAR (screens < md)                                     */}
      {/* ================================================================= */}
      <header className="md:hidden bg-white/90 backdrop-blur-md border-b border-slate-200/80 h-14 flex items-center justify-between px-4 sticky top-0 z-30 select-none shadow-xs">
        <div className="flex items-center space-x-3">
          <button
            type="button"
            onClick={() => setIsMobileDrawerOpen(true)}
            className="p-1.5 -ml-1 text-slate-700 hover:bg-slate-100 rounded-lg transition"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center space-x-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500 to-amber-700 text-white flex items-center justify-center text-xs font-bold font-mono">
              {initials}
            </div>
            <span className="font-bold tracking-wider text-xs uppercase font-mono text-slate-900 truncate max-w-[160px]">
              {settings.dashboard_title}
            </span>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {unreadCount > 0 && (
            <Link
              href="/chat"
              className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-white text-[10px] font-bold shadow-xs"
            >
              <MessageSquare className="w-3 h-3" />
              <span>{unreadCount}</span>
            </Link>
          )}

          {isSupported && permission !== "granted" && (
            <button
              onClick={requestPermission}
              className="p-1.5 text-amber-700 bg-amber-50 border border-amber-200 rounded-lg text-xs"
              title="Enable Alerts"
            >
              <Bell className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={logout}
            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* ================================================================= */}
      {/* MOBILE SLIDE-OUT APP DRAWER OVERLAY                                */}
      {/* ================================================================= */}
      {isMobileDrawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
            onClick={() => setIsMobileDrawerOpen(false)}
          />

          {/* Drawer Content */}
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl z-10 animate-fade-in">
            {/* Drawer Top */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 text-white flex items-center justify-center font-bold text-xs shadow-xs flex-shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <h2 className="font-bold text-xs font-mono uppercase text-slate-900 truncate">
                    {settings.dashboard_title}
                  </h2>
                  <p className="text-[10px] text-slate-400 font-medium truncate">
                    {settings.dashboard_subtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition flex-shrink-0"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer Nav Links */}
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              <Link
                href="/"
                onClick={() => setIsMobileDrawerOpen(false)}
                className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                  isQueue
                    ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Queue</span>
              </Link>

              <Link
                href="/hotel-bookings"
                onClick={() => setIsMobileDrawerOpen(false)}
                className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                  isHotelBookings
                    ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                <BedDouble className="w-4 h-4" />
                <span>Hotel Bookings</span>
              </Link>

              <Link
                href="/chat"
                onClick={() => setIsMobileDrawerOpen(false)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                  isChat
                    ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                <div className="flex items-center space-x-3">
                  <MessageSquare className="w-4 h-4" />
                  <span>Chat</span>
                </div>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-white shadow-xs">
                    {unreadCount}
                  </span>
                )}
              </Link>

              <Link
                href="/templates"
                onClick={() => setIsMobileDrawerOpen(false)}
                className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                  isTemplates
                    ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Templates</span>
              </Link>

              <Link
                href="/onboarding"
                onClick={() => setIsMobileDrawerOpen(false)}
                className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                  isOnboarding
                    ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span>Connect WhatsApp</span>
              </Link>

              <Link
                href="/settings"
                onClick={() => setIsMobileDrawerOpen(false)}
                className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                  isSettings
                    ? "bg-gradient-to-r from-slate-900 to-zinc-800 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                <Settings className="w-4 h-4" />
                <span>Settings</span>
              </Link>
            </nav>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <div className="flex items-center space-x-2 min-w-0">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-600 to-amber-800 text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
                  {user?.name ? user.name.slice(0, 2).toUpperCase() : "AD"}
                </div>
                <div className="truncate">
                  <p className="text-xs font-semibold text-slate-800 truncate">
                    {user?.name || "Admin"}
                  </p>
                  <p className="text-[10px] text-slate-400 truncate">{user?.email || "Manager"}</p>
                </div>
              </div>

              <button
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  logout();
                }}
                className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
