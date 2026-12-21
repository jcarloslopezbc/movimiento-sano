import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { HabitAdminRepository } from "../application/manage-habits";
import type { HabitRepository } from "../application/ports";

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not ${what}: ${error.message}`, { cause: error });
}

export function createSupabaseHabitRepository(supabase: SupabaseClient): HabitRepository {
  return {
    async activeHabits() {
      const { data, error } = await supabase.from("habits").select("id, title").eq("is_active", true).order("position").order("created_at");
      if (error) fail("read the habits", error);
      return data ?? [];
    },

    async checks(userId, from, to) {
      const { data, error } = await supabase.from("habit_checks").select("habit_id, day").eq("user_id", userId).gte("day", from).lte("day", to);
      if (error) fail("read the habit checks", error);
      return (data ?? []).map((row) => ({ habitId: row.habit_id, day: row.day }));
    },

    async check(userId, habitId, day) {
      const { error } = await supabase.from("habit_checks").upsert({ user_id: userId, habit_id: habitId, day }, { onConflict: "user_id,habit_id,day", ignoreDuplicates: true });
      if (error) fail("check the habit", error);
    },

    async canLog(userId) {
      const { data, error } = await supabase.rpc("student_can_log", { student: userId });
      if (error) fail("read whether she can log habits", error);
      return data !== false;
    },

    async uncheck(userId, habitId, day) {
      const { error } = await supabase.from("habit_checks").delete().eq("user_id", userId).eq("habit_id", habitId).eq("day", day);
      if (error) fail("uncheck the habit", error);
    },
  };
}

// Staff client (RLS: only staff add or edit habits).
export function createSupabaseHabitAdminRepository(supabase: SupabaseClient): HabitAdminRepository {
  return {
    async allHabits() {
      const { data, error } = await supabase.from("habits").select("id, title, is_active").order("position").order("created_at");
      if (error) fail("read the habits", error);
      return (data ?? []).map((row) => ({ id: row.id, title: row.title, isActive: row.is_active }));
    },

    async add(title) {
      const last = await supabase.from("habits").select("position").order("position", { ascending: false }).limit(1).maybeSingle();
      if (last.error) fail("read the habit order", last.error);
      const { error } = await supabase.from("habits").insert({ title, position: (last.data?.position ?? 0) + 1 });
      if (error) fail("add the habit", error);
    },

    async update(id, changes) {
      const { data, error } = await supabase.from("habits").update({ title: changes.title, is_active: changes.isActive }).eq("id", id).select("id");
      if (error) fail("update the habit", error);
      if (!data || data.length === 0) throw new Error("Could not update the habit: not found");
    },
  };
}
