import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { isMembershipPaymentType, isMembershipPeriod } from "@/features/membership/domain/membership";

import type { OwnSubscription, SubscriptionStore } from "../application/set-auto-renew";
import type { MembershipRecord } from "../domain/membership-summary";
import type { PaymentRecord } from "../domain/payment-history";
import type { ProfileAnswers } from "../domain/profile-summary";
import type { ProfileStore } from "../application/update-profile";

// Student client: RLS lets her read her own profile, onboarding answers, payments and enrollments
// (profiles, onboarding_answers, payments, enrollments policies). The program and offer titles come
// through RLS too: a title she cannot read (an offer no longer on sale, a program without an active
// enrollment) arrives as null and the row falls back to the generic title.
export type AccountData = {
  displayName: string;
  timezone: string;
  answers: ProfileAnswers | null;
  payments: PaymentRecord[];
  memberships: MembershipRecord[];
};

type TitleRow = { title: string } | null;
type PaymentQueryRow = {
  id: string;
  provider: string;
  provider_session_id: string;
  amount_mxn: number | string;
  status: string;
  created_at: string;
  programs: TitleRow;
  program_offers: TitleRow;
  enrollments: { status: string } | null;
};

type MembershipQueryRow = {
  id: string;
  period: string;
  payment_type: string;
  status: string;
  starts_on: string;
  ends_on: string;
  auto_renew: boolean;
  stripe_subscription_id: string | null;
  // Null for a plan she can no longer read (off sale).
  membership_plans: { title: string } | null;
};

export async function readAccount(supabase: SupabaseClient, userId: string): Promise<AccountData> {
  const [profile, answers, payments, memberships] = await Promise.all([
    supabase.from("profiles").select("display_name, timezone").eq("user_id", userId).maybeSingle(),
    supabase.from("onboarding_answers").select("environment, level").eq("user_id", userId).maybeSingle(),
    supabase
      .from("payments")
      .select(
        "id, provider, provider_session_id, amount_mxn, status, created_at, programs(title), program_offers(title), enrollments(status)",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .returns<PaymentQueryRow[]>(),
    // Her memberships (RLS: only her own); the plan title arrives only while the plan is on sale.
    supabase
      .from("memberships")
      .select("id, period, payment_type, status, starts_on, ends_on, auto_renew, stripe_subscription_id, membership_plans(title)")
      .eq("user_id", userId)
      .order("ends_on", { ascending: false })
      .returns<MembershipQueryRow[]>(),
  ]);
  for (const result of [profile, answers, payments, memberships]) {
    if (result.error) throw new Error(`Could not read the account: ${result.error.message}`, { cause: result.error });
  }
  return {
    displayName: profile.data?.display_name ?? "",
    timezone: profile.data?.timezone ?? "America/Mexico_City",
    answers: answers.data ? { environment: answers.data.environment, level: answers.data.level } : null,
    payments: (payments.data ?? []).map((row) => ({
      id: row.id,
      provider: row.provider,
      reference: row.provider_session_id,
      amountMxn: Number(row.amount_mxn),
      status: row.status,
      createdAt: row.created_at,
      programTitle: row.programs?.title ?? null,
      offerTitle: row.program_offers?.title ?? null,
      enrollmentStatus: row.enrollments?.status ?? null,
    })),
    memberships: (memberships.data ?? []).flatMap((row): MembershipRecord[] => {
      // The enums come from the database; an unknown value means the app is behind a migration.
      if (!isMembershipPeriod(row.period) || !isMembershipPaymentType(row.payment_type)) return [];
      return [
        {
          id: row.id,
          planTitle: row.membership_plans?.title ?? null,
          period: row.period,
          paymentType: row.payment_type,
          status: row.status,
          startsOn: row.starts_on,
          endsOn: row.ends_on,
          autoRenew: row.auto_renew,
          subscriptionId: row.stripe_subscription_id,
        },
      ];
    }),
  };
}

// Her own membership is read with her session (RLS); the flag is written with the service client,
// because only the server may change it (`set_subscription_auto_renew` is service role only).
export function createSupabaseSubscriptionStore(student: SupabaseClient, service: SupabaseClient): SubscriptionStore {
  return {
    async findOwnSubscription(userId, membershipId): Promise<OwnSubscription | null> {
      const { data, error } = await student
        .from("memberships")
        .select("payment_type, status, starts_on, ends_on, stripe_subscription_id")
        .eq("id", membershipId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the membership: ${error.message}`, { cause: error });
      if (!data || !isMembershipPaymentType(data.payment_type)) return null;
      return { subscriptionId: data.stripe_subscription_id, paymentType: data.payment_type, status: data.status, startsOn: data.starts_on, endsOn: data.ends_on };
    },
    async saveAutoRenew(subscriptionId, autoRenew) {
      const { error } = await service.rpc("set_subscription_auto_renew", { subscription: subscriptionId, renew: autoRenew });
      if (error) throw new Error(`Could not save the auto-renew: ${error.message}`, { cause: error });
    },
  };
}

// Column grants allow her to update `display_name` and `timezone` of her own row only.
export function createSupabaseProfileStore(supabase: SupabaseClient): ProfileStore {
  return {
    async readTimezone(userId) {
      const { data, error } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
      if (error) throw new Error(`Could not read the time zone: ${error.message}`, { cause: error });
      return data?.timezone ?? null;
    },
    async save(userId, profile) {
      const { data, error } = await supabase
        .from("profiles")
        .update({ display_name: profile.displayName, timezone: profile.timezone })
        .eq("user_id", userId)
        .select("user_id");
      if (error) throw new Error(`Could not save the profile: ${error.message}`, { cause: error });
      if (!data || data.length !== 1) throw new Error("The profile row was not updated");
    },
  };
}
