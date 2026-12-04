"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import {
  fetchPublicSettings,
  fetchAppSettings,
  updateAppSettings,
  type DashboardSettings,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface SettingsContextType {
  settings: DashboardSettings;
  isLoading: boolean;
  refreshSettings: () => Promise<void>;
  saveSettings: (
    updates: Partial<DashboardSettings>
  ) => Promise<{ success: boolean; error?: string }>;
}

const DEFAULT_SETTINGS: DashboardSettings = {
  dashboard_title: "ScaleMap",
  dashboard_subtitle: "WhatsApp Business Console",
  bot_enabled: true,
};

const SettingsContext = createContext<SettingsContextType>({
  settings: DEFAULT_SETTINGS,
  isLoading: true,
  refreshSettings: async () => {},
  saveSettings: async () => ({ success: false }),
});

export function getTitleInitials(title: string): string {
  const words = (title || "SM")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return (title || "SM").slice(0, 2).toUpperCase();
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [settings, setSettings] = useState<DashboardSettings>(DEFAULT_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSettings = useCallback(async () => {
    try {
      if (token) {
        const res = await fetchAppSettings();
        if (res.success && res.settings) {
          setSettings(res.settings);
          setIsLoading(false);
          return;
        }
      }

      const pub = await fetchPublicSettings();
      if (pub.success) {
        setSettings((prev) => ({
          ...prev,
          dashboard_title: pub.dashboard_title || prev.dashboard_title,
          dashboard_subtitle: pub.dashboard_subtitle || prev.dashboard_subtitle,
        }));
      }
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  const saveSettings = useCallback(
    async (updates: Partial<DashboardSettings>) => {
      const res = await updateAppSettings(updates);
      if (res.success && res.settings) {
        setSettings(res.settings);
        return { success: true };
      }
      return { success: false, error: res.error || "Failed to update settings" };
    },
    []
  );

  return (
    <SettingsContext.Provider
      value={{
        settings,
        isLoading,
        refreshSettings,
        saveSettings,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
