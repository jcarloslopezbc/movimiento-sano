"use server";

import { revalidatePath } from "next/cache";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { PROFILE_MESSAGES, updateProfile } from "../application/update-profile";
import { createSupabaseProfileStore } from "../infrastructure/supabase-account-reader";
import type { ProfileFormState } from "./profile-state";

const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");

// The student edits her own profile with her own session; RLS and the column grants are the last word.
export async function saveProfileAction(_previous: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { status: "error", message: PROFILE_MESSAGES.failed };
  const result = await updateProfile(createSupabaseProfileStore(supabase), data.user.id, {
    name: field(formData, "displayName"),
    timezone: field(formData, "timezone"),
  });
  if (result.status === "saved") revalidatePath("/app/cuenta");
  return result;
}
