"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { apiRequest } from "@/lib/api";
import {
  clearSession,
  loginPath,
  readSession,
  type SessionScope,
} from "@/lib/auth/session";

export function AuthGuard({
  scope,
  children,
}: {
  scope: SessionScope;
  children: ReactNode;
}) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const session = readSession(scope);
    if (!session) {
      router.replace(loginPath(scope));
      return;
    }

    let active = true;

    apiRequest<{ role: string }>("/auth/me", { token: session.accessToken })
      .then((principal) => {
        if (!active) return;
        if (principal.role !== scope) {
          throw new Error("Wrong account type.");
        }

        setReady(true);
      })
      .catch(() => {
        if (!active) return;
        clearSession(scope);
        router.replace(loginPath(scope));
      });

    return () => {
      active = false;
    };
  }, [router, scope]);

  return (
    <>
      {children}
      {ready ? null : (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background text-sm text-muted">
          Checking access…
        </div>
      )}
    </>
  );
}
