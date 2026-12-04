import { createContext, useContext, useEffect, useState } from "react";
import api from "../lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [shop, setShop] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadShop = () => api.get("/settings").then((r) => setShop(r.data)).catch(() => {});

  useEffect(() => {
    if (!localStorage.getItem("dd_token")) {
      setLoading(false);
      return;
    }
    api.get("/auth/me")
      .then((r) => { setUser(r.data.user); return loadShop(); })
      .catch(() => localStorage.removeItem("dd_token"))
      .finally(() => setLoading(false));
  }, []);

  const saveSession = async ({ token, user }) => {
    localStorage.setItem("dd_token", token);
    setUser(user);
    await loadShop();
  };

  const login = async (email, password) => saveSession((await api.post("/auth/login", { email, password })).data);
  const setupOwner = async (form) => saveSession((await api.post("/auth/setup", form)).data);

  const logout = () => {
    localStorage.removeItem("dd_token");
    setUser(null);
  };

  const isOwner = user?.role === "owner";
  // can("purchases") or can("billing", "products.view") = has at least one of them
  const can = (...perms) => isOwner || perms.some((p) => user?.permissions?.includes(p));

  return (
    <AuthContext.Provider value={{ user, shop, setShop, loading, login, setupOwner, logout, isOwner, can }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
