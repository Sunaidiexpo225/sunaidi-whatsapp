import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { INTERNAL_API_KEY, SERVER_API_URL } from "./server";

/** True when the request carries a valid Supabase auth session. */
async function authed(req: NextRequest): Promise<boolean> {
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll() {
          // read-only check; nothing to persist here
        },
      },
    },
  );
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return Boolean(user);
}

/** Forward a write to the NestJS API, attaching the internal API key. Requires
 * a valid dashboard session. */
export async function forward(
  req: NextRequest,
  path: string,
  method: "POST" | "PATCH" | "DELETE",
): Promise<NextResponse> {
  if (!(await authed(req))) {
    return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
  }
  const body = method === "DELETE" ? "" : await req.text();
  const res = await fetch(`${SERVER_API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", "x-api-key": INTERNAL_API_KEY },
    ...(method === "DELETE" ? {} : { body: body || "{}" }),
    cache: "no-store",
  });
  const text = await res.text();
  return new NextResponse(text || "{}", {
    status: res.status,
    headers: { "Content-Type": "application/json" },
  });
}
