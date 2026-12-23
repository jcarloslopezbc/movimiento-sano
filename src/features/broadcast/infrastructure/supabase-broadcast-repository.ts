import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { BroadcastRepository, BroadcastRow, ProgramOption, StudentMatch } from "../application/ports";
import { readAudience } from "../domain/broadcast";

// The staff session client (RLS: staff read every broadcast, insert only their own) plus the
// definer RPCs for the audience, the cancel and the email lookup.
export function createSupabaseBroadcastRepository(supabase: SupabaseClient, createdBy: string): BroadcastRepository {
  return {
    async list(): Promise<BroadcastRow[]> {
      const { data, error } = await supabase
        .from("notification_broadcasts")
        .select("id, title, body, url, audience, status, scheduled_at, sent_at, recipients_count")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw new Error(`Could not read the broadcasts: ${error.message}`, { cause: error });
      return (data as unknown as RawBroadcast[]).flatMap((row) => {
        const audience = readAudience(row.audience);
        if (!audience) return [];
        return [
          {
            id: row.id,
            title: row.title,
            body: row.body,
            url: row.url,
            audience,
            status: row.status,
            scheduledAt: row.scheduled_at,
            sentAt: row.sent_at,
            recipientsCount: row.recipients_count,
          },
        ];
      });
    },

    async programs(): Promise<ProgramOption[]> {
      const { data, error } = await supabase.from("programs").select("id, title").order("title");
      if (error) throw new Error(`Could not read the programs: ${error.message}`, { cause: error });
      return (data ?? []) as unknown as ProgramOption[];
    },

    async studentByEmail(lookup: string): Promise<StudentMatch | null> {
      const { data, error } = await supabase.rpc("find_user_by_email", { lookup: lookup.trim() });
      if (error) throw new Error(`Could not look up the student: ${error.message}`, { cause: error });
      const row = (data ?? []).at(0) as { user_id: string; email: string; display_name: string | null } | undefined;
      return row ? { userId: row.user_id, email: row.email, displayName: row.display_name } : null;
    },

    async studentNames(userIds: string[]): Promise<Map<string, string>> {
      const names = new Map<string, string>();
      const unique = [...new Set(userIds)];
      if (unique.length === 0) return names;
      const [profiles, emails] = await Promise.all([
        supabase.from("profiles").select("user_id, display_name").in("user_id", unique),
        supabase.rpc("user_emails", { ids: unique }),
      ]);
      if (profiles.error) throw new Error(`Could not read the student names: ${profiles.error.message}`, { cause: profiles.error });
      if (emails.error) throw new Error(`Could not read the student emails: ${emails.error.message}`, { cause: emails.error });
      const byId = new Map(((emails.data ?? []) as { user_id: string; email: string }[]).map((row) => [row.user_id, row.email] as const));
      for (const row of (profiles.data ?? []) as { user_id: string; display_name: string | null }[]) {
        names.set(row.user_id, row.display_name || byId.get(row.user_id) || row.user_id);
      }
      return names;
    },

    async countAudience(audience): Promise<number> {
      const { data, error } = await supabase.rpc("broadcast_recipients", { p_audience: audience });
      if (error) throw new Error(`Could not resolve the audience: ${error.message}`, { cause: error });
      return (data ?? []).length;
    },

    async insert({ title, body, url, audience, scheduledAt }): Promise<void> {
      const { error } = await supabase.from("notification_broadcasts").insert({
        title,
        body,
        url,
        audience,
        scheduled_at: scheduledAt.toISOString(),
        created_by: createdBy,
      });
      if (error) throw new Error(`Could not save the broadcast: ${error.message}`, { cause: error });
    },

    async cancel(id): Promise<boolean> {
      const { data, error } = await supabase.rpc("cancel_broadcast", { p_id: id });
      if (error) throw new Error(`Could not cancel the broadcast: ${error.message}`, { cause: error });
      return data === true;
    },
  };
}

type RawBroadcast = {
  id: string;
  title: string;
  body: string;
  url: string;
  audience: unknown;
  status: BroadcastRow["status"];
  scheduled_at: string;
  sent_at: string | null;
  recipients_count: number | null;
};
