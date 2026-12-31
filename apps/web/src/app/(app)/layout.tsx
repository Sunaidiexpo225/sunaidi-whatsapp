import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Server-side gate for every dashboard page. Requires a signed-in Supabase
// user; the /login page lives outside this group so it stays reachable when
// logged out.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return <>{children}</>;
}
