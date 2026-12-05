import { NextResponse } from "next/server";
import type { ApiErrorBody } from "@tinytots/shared";
import { getEnv } from "@/lib/env";

export function jsonData<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ data }, { status });
}

export function jsonError(
  code: string,
  message: string,
  status: number,
  fieldErrors?: Record<string, string>,
): NextResponse<ApiErrorBody> {
  const body: ApiErrorBody = { error: { code, message } };
  if (fieldErrors) body.error.fieldErrors = fieldErrors;
  return NextResponse.json(body, { status });
}

export const unauthorized = () =>
  jsonError("UNAUTHORIZED", "You need to sign in to do that.", 401);

export const forbidden = (message = "You do not have access to this resource.") =>
  jsonError("FORBIDDEN", message, 403);

export const notFound = () => jsonError("NOT_FOUND", "Resource not found.", 404);

export const tooManyRequests = (message = "Too many requests. Please try again later.") =>
  jsonError("RATE_LIMITED", message, 429);

/**
 * CSRF defence for cookie-authenticated mutations. Browsers send Origin on
 * cross-site POST/PATCH/DELETE; non-browser clients (tests, CLI) may omit it.
 * A mismatched Origin or a cross-site Sec-Fetch-Site is always rejected.
 */
export function isSameOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return false;

  const origin = request.headers.get("origin");
  if (!origin) return true;

  const allowed = new Set<string>([new URL(request.url).origin]);
  try {
    allowed.add(new URL(getEnv().APP_URL).origin);
  } catch {
    // Validated at startup; ignore here.
  }

  return allowed.has(origin);
}

export async function readJsonBody(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
