import { connection } from "next/server";

import { EnableNotifications } from "@/features/notifications/ui/enable-notifications";
import { loadUnreadCount } from "@/features/notifications/infrastructure/student-inbox";
import { signOutAction } from "@/features/auth/ui/actions";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { loadSupportContact } from "@/features/support/ui/support-data";
import { accessToday } from "@/features/workout-session/domain/today";
import { SignOutButton } from "@/features/workout-session/ui/sign-out-button";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { supportActions } from "../domain/support-card";
import { readAccount } from "../infrastructure/supabase-account-reader";
import { MembershipsCard } from "./memberships-card";
import { NoticesRow } from "./notices-card";
import { PaymentsCard } from "./payments-card";
import { PrivacyCard } from "./privacy-card";
import { ProfileCard } from "./profile-card";
import { ProgramsCard } from "./programs-card";
import { SecurityCard } from "./security-card";
import { SupportCard } from "./support-card";
import { readWebPushEnv } from "@/features/notifications/infrastructure/web-push-sender";

// Per-request content: never prerendered, so no CDN or cache serves it without the proxy's session
// check. A student who owes the onboarding is sent there first (staff are not).
export async function AccountScreen() {
  await connection();
  await requireOnboarded();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims.email === "string" ? data.claims.email : "";
  const userId = typeof data?.claims.sub === "string" ? data.claims.sub : "";
  const [account, support, unreadCount] = await Promise.all([
    readAccount(supabase, userId),
    loadSupportContact(),
    loadUnreadCount(),
  ]);
  const actions = supportActions(support);
  const memberships = membershipsEnabled();
  return (
    <>
      <ProfileCard displayName={account.displayName} email={email} timezone={account.timezone} answers={account.answers} />
      {/* Avisos (push-notifications T10, L9): her inbox and the activation of this phone, right
          after the block with her name. The count comes from the server; the key for the card is
          read per request and stays null while the server has no keys. */}
      <NoticesRow unreadCount={unreadCount} />
      <EnableNotifications publicKey={readWebPushEnv()?.publicKey ?? null} />
      <SecurityCard />
      {memberships ? <ProgramsCard /> : null}
      {memberships ? <MembershipsCard memberships={account.memberships} today={accessToday()} /> : null}
      <PaymentsCard payments={account.payments} />
      {actions ? <SupportCard actions={actions} /> : null}
      <PrivacyCard />
      {/* Who is signed in (for shared phones) and the sign-out, which first sends the sets left on
          this phone (odd/tasks/e5-workout-session.md S5). */}
      <div className="flex flex-col gap-3">
        <SignOutButton userId={userId} signOut={signOutAction} />
        <p className="text-center text-sm text-muted-foreground">
          Entraste como <strong className="text-foreground">{email}</strong>.
        </p>
      </div>
    </>
  );
}
