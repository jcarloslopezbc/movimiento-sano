import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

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

export async function readAccount(supabase: SupabaseClient, userId: string): Promise<AccountData> {
  const [profile, answers, payments] = await Promise.all([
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
  ]);
  for (const result of [profile, answers, payments]) {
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
