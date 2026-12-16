import React, { createContext, useContext, useState, useEffect } from "react";
import { api, getToken, setToken, removeToken, getUser, setUser, removeUser } from "../services/api";

const AuthContext = createContext(null);
const SESSION_NOTICE_KEY = "apotek_session_notice";
const MAX_TIMEOUT_MS = 2147483647;

const getTokenExpiryMs = (jwtToken) => {
  try {
    const payload = String(jwtToken || "").split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const decoded = JSON.parse(atob(padded));
    return typeof decoded?.exp === "number" ? decoded.exp * 1000 : null;
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setCurrentUser] = useState(getUser());
  const [token, setAuthToken] = useState(getToken());
  const [loading, setLoading] = useState(true);

  const clearSessionState = () => {
    removeToken();
    removeUser();
    setAuthToken(null);
    setCurrentUser(null);
  };

  const expireSession = (noticeMessage) => {
    try {
      sessionStorage.setItem(
        SESSION_NOTICE_KEY,
        noticeMessage || "Sesi login telah berakhir. Silakan masuk kembali."
      );
    } catch {
      // ignore storage quota errors
    }
    clearSessionState();
  };

  // Sync profile on startup if token exists
  useEffect(() => {
    const initAuth = async () => {
      const storedToken = getToken();
      if (storedToken) {
        try {
          const res = await api.getProfile();
          if (res?.data || res?.user) {
            const userData = res.data || res.user;
            setCurrentUser(userData);
            setUser(userData);
          }
        } catch {
          // Token sudah dibersihkan atau ditandai expired oleh api.js
          clearSessionState();
        }
      }
      setLoading(false);
    };

    initAuth();
  }, []);

  // Auto-logout saat backend mengembalikan sinyal sesi berakhir atau token kedaluwarsa di tab terbuka
  useEffect(() => {
    const handleSessionExpired = (event) => {
      expireSession(event?.detail?.message);
    };

    window.addEventListener("apotek:session-expired", handleSessionExpired);
    return () => window.removeEventListener("apotek:session-expired", handleSessionExpired);
  }, []);

  useEffect(() => {
    if (!token) return undefined;

    const checkTokenExpiry = () => {
      const expMs = getTokenExpiryMs(token);
      if (expMs && expMs <= Date.now()) {
        const msg = "Sesi login telah berakhir. Silakan masuk kembali.";
        expireSession(msg);
        window.dispatchEvent(new CustomEvent("apotek:session-expired", { detail: { message: msg } }));
        return true;
      }
      return false;
    };

    if (checkTokenExpiry()) return undefined;

    const expMs = getTokenExpiryMs(token);
    let timerId = null;
    if (expMs) {
      const remaining = Math.max(0, expMs - Date.now());
      timerId = window.setTimeout(checkTokenExpiry, Math.min(remaining + 250, MAX_TIMEOUT_MS));
    }

    const handleWakeUp = () => {
      if (document.visibilityState === undefined || document.visibilityState === "visible") {
        checkTokenExpiry();
      }
    };

    window.addEventListener("focus", handleWakeUp);
    document.addEventListener("visibilitychange", handleWakeUp);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener("focus", handleWakeUp);
      document.removeEventListener("visibilitychange", handleWakeUp);
    };
  }, [token]);

  const login = async (email, password, portal) => {
    const res = await api.login({ email, password, portal });
    if (res?.token && res?.user) {
      try {
        sessionStorage.removeItem(SESSION_NOTICE_KEY);
      } catch {
        // ignore
      }
      setToken(res.token);
      setUser(res.user);
      setAuthToken(res.token);
      setCurrentUser(res.user);
      return res.user;
    }
    throw new Error("Respon login tidak valid");
  };

  const register = async (userData) => {
    return await api.register(userData);
  };

  const logout = () => {
    try {
      sessionStorage.removeItem(SESSION_NOTICE_KEY);
    } catch {
      // ignore
    }
    clearSessionState();
  };

  const updateProfile = async (profileData) => {
    const res = await api.updateProfile(profileData);
    if (res?.data || res?.user) {
      const updated = res.data || res.user;
      setUser(updated);
      setCurrentUser(updated);
      return updated;
    }
    return user;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: !!token && !!user,
        role: user?.role || "guest",
        login,
        register,
        logout,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
