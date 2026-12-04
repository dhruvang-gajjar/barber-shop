"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import type { User, LoginRequest, RegisterRequest, UpdateProfileRequest } from "@/types";
import { apiLogin, apiRegister, apiGetMe, apiUpdateProfile, AUTH_TOKEN_KEY } from "@/lib/api";
import { resetRealtimeSession } from "@/lib/realtime";

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (credentials: LoginRequest) => Promise<{ success: boolean; error?: string }>;
  register: (data: RegisterRequest) => Promise<{ success: boolean; error?: string }>;
  updateProfile: (data: UpdateProfileRequest) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  isLoading: true,
  login: async () => ({ success: false }),
  register: async () => ({ success: false }),
  updateProfile: async () => ({ success: false }),
  logout: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const clearSession = useCallback(() => {
    if (typeof window !== "undefined") {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem("barber_auth_email");
      localStorage.removeItem("barber_auth_name");
    }
    resetRealtimeSession();
    setToken(null);
    setUser(null);
  }, []);

  // Verify stored JWT against the Worker on load
  useEffect(() => {
    let active = true;

    async function initAuth() {
      if (typeof window === "undefined") return;
      const storedToken = localStorage.getItem(AUTH_TOKEN_KEY);

      if (!storedToken || storedToken.startsWith("demo_token_") || storedToken === "demo_admin_token") {
        clearSession();
        if (active) setIsLoading(false);
        return;
      }

      const res = await apiGetMe(storedToken);
      if (!active) return;

      if (res.success && res.user) {
        setToken(storedToken);
        setUser(res.user);
      } else {
        clearSession();
      }
      setIsLoading(false);
    }

    initAuth();

    const handleExpired = () => {
      clearSession();
      router.replace("/login");
    };
    window.addEventListener("auth-expired", handleExpired);
    return () => {
      active = false;
      window.removeEventListener("auth-expired", handleExpired);
    };
  }, [clearSession, router]);

  // Route protection
  useEffect(() => {
    if (isLoading) return;
    const isAuthRoute = pathname === "/login";

    if (!user && !isAuthRoute) {
      router.replace("/login");
    } else if (user && isAuthRoute) {
      router.replace("/");
    }
  }, [user, isLoading, pathname, router]);

  const login = useCallback(
    async (credentials: LoginRequest) => {
      const res = await apiLogin(credentials);
      if (res.success && res.token && res.user) {
        resetRealtimeSession();
        localStorage.setItem(AUTH_TOKEN_KEY, res.token);
        localStorage.setItem("barber_auth_email", res.user.email);
        localStorage.setItem("barber_auth_name", res.user.name);
        setToken(res.token);
        setUser(res.user);
        router.replace("/");
        return { success: true };
      }
      return {
        success: false,
        error: res.error || "Invalid email or password. Access requires authorized credentials.",
      };
    },
    [router]
  );

  const register = useCallback(
    async (data: RegisterRequest) => {
      const res = await apiRegister(data);
      if (res.success && res.token && res.user) {
        resetRealtimeSession();
        localStorage.setItem(AUTH_TOKEN_KEY, res.token);
        setToken(res.token);
        setUser(res.user);
        router.replace("/");
        return { success: true };
      }
      return { success: false, error: res.error || "Registration failed" };
    },
    [router]
  );

  const updateProfile = useCallback(
    async (updates: UpdateProfileRequest) => {
      if (!token) return { success: false, error: "Not authenticated" };

      const res = await apiUpdateProfile(token, updates);
      if (res.success && res.user) {
        setUser(res.user);
        return { success: true };
      }
      return { success: false, error: res.error || "Profile update failed" };
    },
    [token]
  );

  const logout = useCallback(() => {
    clearSession();
    router.replace("/login");
  }, [clearSession, router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        login,
        register,
        updateProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
