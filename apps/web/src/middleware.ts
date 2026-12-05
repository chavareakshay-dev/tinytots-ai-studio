import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@tinytots/shared";

/**
 * Optimistic gate for the dashboard. Middleware runs on the Edge runtime and
 * cannot query Prisma, so it only checks that a session cookie exists. The
 * dashboard layout performs the real, database-backed verification.
 */
export function middleware(request: NextRequest) {
  const hasSession = request.cookies.has(SESSION_COOKIE_NAME);
  if (hasSession) return NextResponse.next();

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  loginUrl.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  loginUrl.searchParams.set("reason", "auth");

  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
