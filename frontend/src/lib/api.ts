export const apiBaseUrl = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export type Paginated<T> = {
  items: T[];
  nextCursor: string | null;
};

type ApiRequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  token?: string | null;
};

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { method = "GET", body, token } = options;

  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      method,
      cache: "no-store",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      `Could not reach the API at ${apiBaseUrl}. Check NEXT_PUBLIC_API_URL and the backend CORS settings.`,
    );
  }

  if (!response.ok) {
    throw new ApiError(response.status, await readErrorMessage(response));
  }

  if (response.status === 204) return undefined as T;

  return (await response.json()) as T;
}

export async function fetchAllPages<T>(
  path: string,
  options: { token?: string | null } = {},
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;

  do {
    const params = new URLSearchParams({ limit: "100" });
    if (cursor) params.set("cursor", cursor);
    const separator = path.includes("?") ? "&" : "?";
    const page = await apiRequest<Paginated<T>>(
      `${path}${separator}${params.toString()}`,
      { token: options.token ?? null },
    );
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);

  return items;
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as {
      message?: string | string[];
    };

    if (Array.isArray(payload.message)) return payload.message.join(" ");
    if (typeof payload.message === "string" && payload.message) {
      return payload.message;
    }
  } catch {
    // Fall through to the status-based message.
  }

  if (response.status === 401) {
    return "Your session is no longer valid. Sign in again.";
  }

  return `The request failed (${response.status}).`;
}
