import "server-only";

import type { MembershipPaymentType, MembershipPeriod } from "@/features/membership/domain/membership";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { readEmails } from "./payment-data";

// What /admin/membresias and the membership part of /admin/pagos read, always after the staff check.

export type PlanPrice = { period: MembershipPeriod; paymentType: MembershipPaymentType; priceMxn: number; isActive: boolean };
export type PlanSummary = { id: string; title: string; isActive: boolean; programCount: number; prices: PlanPrice[] };
export type PlanDetail = { id: string; title: string; description: string; isActive: boolean; programIds: string[]; prices: PlanPrice[] };
export type ProgramChoice = { id: string; title: string; isPublished: boolean };

type RawPrice = { period: MembershipPeriod; payment_type: MembershipPaymentType; price_mxn: number | string; is_active: boolean };

const toPrice = (row: RawPrice): PlanPrice => ({
  period: row.period,
  paymentType: row.payment_type,
  priceMxn: Number(row.price_mxn),
  isActive: row.is_active,
});

export async function loadPlans(): Promise<PlanSummary[]> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("membership_plans")
    .select("id, title, is_active, membership_plan_programs(program_id), membership_prices(period, payment_type, price_mxn, is_active)")
    .order("position")
    .order("created_at");
  if (error) throw new Error(`Could not read plans: ${error.message}`, { cause: error });
  type Raw = { id: string; title: string; is_active: boolean; membership_plan_programs: unknown[]; membership_prices: RawPrice[] };
  return (data as unknown as Raw[]).map((row) => ({
    id: row.id,
    title: row.title,
    isActive: row.is_active,
    programCount: row.membership_plan_programs.length,
    prices: row.membership_prices.map(toPrice),
  }));
}

export async function loadPlan(planId: string): Promise<{ plan: PlanDetail; programs: ProgramChoice[] } | null> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const [plan, programs] = await Promise.all([
    supabase
      .from("membership_plans")
      .select("id, title, description, is_active, membership_plan_programs(program_id), membership_prices(period, payment_type, price_mxn, is_active)")
      .eq("id", planId)
      .maybeSingle(),
    supabase.from("programs").select("id, title, is_published").order("title"),
  ]);
  if (plan.error) throw new Error(`Could not read the plan: ${plan.error.message}`, { cause: plan.error });
  if (programs.error) throw new Error(`Could not read programs: ${programs.error.message}`, { cause: programs.error });
  if (!plan.data) return null;
  type Raw = {
    id: string;
    title: string;
    description: string | null;
    is_active: boolean;
    membership_plan_programs: { program_id: string }[];
    membership_prices: RawPrice[];
  };
  const row = plan.data as unknown as Raw;
  return {
    plan: {
      id: row.id,
      title: row.title,
      description: row.description ?? "",
      isActive: row.is_active,
      programIds: row.membership_plan_programs.map((link) => link.program_id),
      prices: row.membership_prices.map(toPrice),
    },
    programs: (programs.data as { id: string; title: string; is_published: boolean }[]).map((program) => ({
      id: program.id,
      title: program.title,
      isPublished: program.is_published,
    })),
  };
}

export type MembershipPaymentRow = {
  id: string;
  provider: "stripe" | "transfer";
  reference: string;
  status: "pending" | "paid" | "failed" | "unfulfilled";
  amountMxn: number;
  createdAt: string;
  student: string;
  plan: string;
  period: MembershipPeriod;
  paymentType: MembershipPaymentType;
};

const RECENT_LIMIT = 50;

// Recent membership payments and the transfers still waiting for the coach.
export async function loadMembershipPayments(): Promise<{ pending: MembershipPaymentRow[]; recent: MembershipPaymentRow[] }> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const columns = "id, provider, provider_ref, status, amount_mxn, created_at, user_id, period, payment_type, membership_plans(title)";
  const [pending, recent] = await Promise.all([
    supabase.from("membership_payments").select(columns).eq("provider", "transfer").eq("status", "pending").order("created_at"),
    supabase.from("membership_payments").select(columns).order("created_at", { ascending: false }).limit(RECENT_LIMIT),
  ]);
  if (pending.error) throw new Error(`Could not read pending membership transfers: ${pending.error.message}`, { cause: pending.error });
  if (recent.error) throw new Error(`Could not read membership payments: ${recent.error.message}`, { cause: recent.error });
  type Raw = {
    id: string;
    provider: MembershipPaymentRow["provider"];
    provider_ref: string;
    status: MembershipPaymentRow["status"];
    amount_mxn: number | string;
    created_at: string;
    user_id: string | null;
    period: MembershipPeriod;
    payment_type: MembershipPaymentType;
    membership_plans: { title: string } | null;
  };
  const rawPending = pending.data as unknown as Raw[];
  const rawRecent = recent.data as unknown as Raw[];
  const emails = await readEmails([...rawPending, ...rawRecent].flatMap((row) => (row.user_id ? [row.user_id] : [])));
  const toRow = (row: Raw): MembershipPaymentRow => ({
    id: row.id,
    provider: row.provider,
    reference: row.provider_ref,
    status: row.status,
    amountMxn: Number(row.amount_mxn),
    createdAt: row.created_at,
    student: row.user_id ? (emails.get(row.user_id) ?? row.user_id) : "Cuenta borrada",
    plan: row.membership_plans?.title ?? "Plan",
    period: row.period,
    paymentType: row.payment_type,
  });
  return { pending: rawPending.map(toRow), recent: rawRecent.map(toRow) };
}
