import { NextResponse, type NextRequest } from "next/server";

import {
  ADMIN_SESSION_COOKIE,
  verifyAdminSessionToken,
} from "@/src/modules/auth/session";
import { hasPermission, permissionForAdminPath } from "@/src/modules/auth/permissions";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  function renderPage() {
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const policy = [
      "default-src 'self'",
      `script-src 'nonce-${nonce}' 'strict-dynamic'`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data: blob:",
      "worker-src 'self' blob:",
      "connect-src 'self' blob:",
      "frame-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'self'",
      "form-action 'self'",
    ].join("; ");
    const headers = new Headers(request.headers);
    headers.set("Content-Security-Policy", policy);
    const response = NextResponse.next({ request: { headers } });
    response.headers.set("Content-Security-Policy", policy);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  if (!pathname.startsWith("/admin")) return renderPage();

  const session = await verifyAdminSessionToken(request.cookies.get(ADMIN_SESSION_COOKIE)?.value);

  if (pathname === "/admin/login") {
    if (session) {
      return NextResponse.redirect(new URL("/admin", request.url));
    }
    return renderPage();
  }

  if (!session) {
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const requiredPermission = permissionForAdminPath(pathname);
  if (requiredPermission && !hasPermission(session.role, requiredPermission)) {
    return NextResponse.redirect(new URL("/admin?denied=1", request.url));
  }

  return renderPage();
}

export const config = {
  matcher: ["/((?!_next/|api/|uploads/|images/|favicon\\.ico$).*)"],
};
