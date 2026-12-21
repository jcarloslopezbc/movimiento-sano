import type { NextRequest } from "next/server";

import { verifyLinkToken } from "@/features/auth/application/login";
import { safeNextPath } from "@/features/auth/domain/credentials";
import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { createSupabaseAuthGateway } from "@/features/auth/infrastructure/supabase-auth-gateway";
import { claimGuestPaymentsAfterSignIn } from "@/features/auth/infrastructure/supabase-guest-payments";
import { createAuthServerSupabase } from "@/shared/infrastructure/supabase/server";

// Target of the link in the login email: {{ .SiteURL }}/auth/confirm?token_hash=…&type=email
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const gateway = createSupabaseAuthGateway(await createAuthServerSupabase());
  const result = await verifyLinkToken(gateway, searchParams.get("token_hash"));

  // A paid guest purchase made with this email is linked and granted here (T3); never blocks login.
  if (result.status === "signed_in") await claimGuestPaymentsAfterSignIn();

  const target =
    result.status === "signed_in"
      ? safeNextPath(searchParams.get("next"))
      : `${LOGIN_PATH}?error=enlace`;
  // Relative Location (RFC 9110): in route handlers request.url carries the address the
  // standalone server listens on (for example 0.0.0.0), not the public host.
  return new Response(null, { status: 307, headers: { Location: target } });
}
