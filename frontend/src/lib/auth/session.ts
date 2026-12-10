export type SessionScope = "admin" | "device";

export type Session = {
  accessToken: string;
  label: string;
};

const storageKeys: Record<SessionScope, string> = {
  admin: "cognis.admin.session",
  device: "cognis.device.session",
};

export function loginPath(scope: SessionScope) {
  return scope === "admin" ? "/login" : "/check-in/login";
}

export function readSession(scope: SessionScope): Session | null {
  if (typeof window === "undefined") return null;

  const raw = window.localStorage.getItem(storageKeys[scope]);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (typeof parsed.accessToken !== "string" || !parsed.accessToken) {
      return null;
    }

    return {
      accessToken: parsed.accessToken,
      label: typeof parsed.label === "string" ? parsed.label : "",
    };
  } catch {
    return null;
  }
}

export function writeSession(scope: SessionScope, session: Session) {
  if (typeof window === "undefined") return;

  window.localStorage.setItem(storageKeys[scope], JSON.stringify(session));
}

export function clearSession(scope: SessionScope) {
  if (typeof window === "undefined") return;

  window.localStorage.removeItem(storageKeys[scope]);
}
