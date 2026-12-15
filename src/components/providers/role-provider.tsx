"use client";

import { createContext, useContext } from "react";
import type { UserProfile } from "@/types/asset";

type RoleContextValue = { profile: UserProfile; isAdmin: boolean; isAuditor: boolean };

const RoleContext = createContext<RoleContextValue | null>(null);

// UI convenience only: real enforcement lives in RLS, triggers and server checks.
export function RoleProvider({ profile, children }: { profile: UserProfile; children: React.ReactNode }) {
  return (
    <RoleContext.Provider value={{ profile, isAdmin: profile.role === "admin", isAuditor: profile.role === "auditor" }}>
      {children}
    </RoleContext.Provider>
  );
}

export function useUserRole() {
  const value = useContext(RoleContext);
  if (!value) throw new Error("useUserRole must be used inside <RoleProvider>");
  return value;
}
