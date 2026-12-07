import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";

export async function proxy(request) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          response = NextResponse.next({ request });

          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });

          if (headers) {
            Object.entries(headers).forEach(([name, value]) => {
              response.headers.set(name, value);
            });
          }
        },
      },
    }
  );

  const { data, error } = await supabase.auth.getClaims();
  const ruta = request.nextUrl.pathname;
  if (ruta === "/eventos" || ruta.startsWith("/eventos/")) {
    const id = !error && data?.claims?.sub;
    if (id) response.headers.set("X-Agora-Usuario", id);
    // Private HTML is never reusable by a shared HTTP cache. The SW stores
    // only local, account-scoped snapshots explicitly, for offline use.
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  matcher: ["/login", "/registro-organizador", "/eventos/:path*"],
};
