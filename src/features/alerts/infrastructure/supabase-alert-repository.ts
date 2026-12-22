import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";


import type { ActiveStudent, AlertRepository, DashboardSource } from "../application/ports";
import type { AlertKind, AlertRecord, AlertStatus } from "../domain/alerts";
import type { AlertSettings } from "../domain/settings";

// Staff client only: RLS lets staff read alerts, settings, enrollments and sessions, and the changes go
// through `acknowledge_alert` and `resolve_alert`, which refuse anyone else.

const RESOLVED_LIMIT = 50;

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not ${what}: ${error.message}`, { cause: error });
}

type Emails = (ids: string[]) => Promise<Map<string, string>>;

type AlertRow = {
  id: string;
  user_id: string;
  kind: AlertKind;
  status: AlertStatus;
  payload: Record<string, unknown> | null;
  created_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
  note: string | null;
  check_in: { notes: string | null } | null;
};

const ALERT_COLUMNS = "id, user_id, kind, status, payload, created_at, acknowledged_at, resolved_at, note, check_in:check_ins(notes)";

export function createSupabaseAlertRepository(supabase: SupabaseClient, emails: Emails): AlertRepository {
  return {
    async list() {
      const [unresolved, resolved] = await Promise.all([
        supabase.from("alerts").select(ALERT_COLUMNS).in("status", ["open", "acknowledged"]).order("created_at", { ascending: false }),
        supabase.from("alerts").select(ALERT_COLUMNS).eq("status", "resolved").order("resolved_at", { ascending: false }).limit(RESOLVED_LIMIT),
      ]);
      if (unresolved.error) fail("list the alerts", unresolved.error);
      if (resolved.error) fail("list the resolved alerts", resolved.error);
      const rows = [...(unresolved.data as unknown as AlertRow[]), ...(resolved.data as unknown as AlertRow[])];
      const byUser = await emails(rows.map((row) => row.user_id));
      return rows.map(
        (row): AlertRecord => ({
          id: row.id,
          userId: row.user_id,
          student: byUser.get(row.user_id) ?? row.user_id,
          kind: row.kind,
          status: row.status,
          payload: row.payload ?? {},
          createdAt: row.created_at,
          acknowledgedAt: row.acknowledged_at,
          resolvedAt: row.resolved_at,
          note: row.note,
          checkInNote: row.check_in?.notes ?? null,
        }),
      );
    },

    async acknowledge(id) {
      const { data, error } = await supabase.rpc("acknowledge_alert", { alert: id });
      if (error) {
        if (error.code === "P0002") return null;
        fail("acknowledge the alert", error);
      }
      return { status: (data as { status: AlertStatus }).status };
    },

    async resolve(id, note) {
      const { data, error } = await supabase.rpc("resolve_alert", { alert: id, resolution: note });
      if (error) {
        if (error.code === "P0002") return null;
        fail("resolve the alert", error);
      }
      const row = data as { status: AlertStatus; note: string | null };
      return { status: row.status, note: row.note };
    },

    async settings() {
      const { data, error } = await supabase.from("alert_settings").select("fatigue_threshold, fatigue_weeks, inactive_days").single();
      if (error) fail("read the alert settings", error);
      return { fatigueThreshold: data.fatigue_threshold, fatigueWeeks: data.fatigue_weeks, inactiveDays: data.inactive_days };
    },

    async saveSettings(settings: AlertSettings) {
      const { error } = await supabase
        .from("alert_settings")
        .update({ fatigue_threshold: settings.fatigueThreshold, fatigue_weeks: settings.fatigueWeeks, inactive_days: settings.inactiveDays })
        .eq("id", true);
      if (error) fail("save the alert settings", error);
    },
  };
}

type EnrollmentRow = {
  id: string;
  user_id: string;
  program_id: string;
  starts_on: string;
  program: { title: string } | null;
  created_at: string;
};

const ENROLLMENT_LIMIT = 1000;

// Who counts as active on the dashboard: status active, not ended, program published, whether or
// not the program has started yet (pre-start enrollments, like the 2027-01-15 launch, count so the
// coach sees who has already enrolled; decision 2026-12-22). `generate_alerts()` keeps its
// starts_on <= today rule. A student with several enrollments counts once: an enrollment she has
// already started beats a pre-start one; within the same kind, the one she chose, else the latest
// started (the rule of the Today and Progress screens for started ones).
export function createSupabaseDashboardSource(
  supabase: SupabaseClient,
  collaborators: { emails: Emails; pendingTransfers: DashboardSource["pendingTransfers"] },
): DashboardSource {
  return {
    async activeStudents(today) {
      const { data, error } = await supabase
        .from("enrollments")
        .select("id, user_id, program_id, starts_on, created_at, program:programs!inner(title)")
        .eq("status", "active")
        .eq("program.is_published", true)
        .or(`ends_on.is.null,ends_on.gte.${today}`)
        // The program she chose to continue, else the latest started.
        .order("selected_at", { ascending: false, nullsFirst: false })
        .order("starts_on", { ascending: false })
        // Same start day: the newest enrollment first, so "recent" is stable.
        .order("created_at", { ascending: false })
        .limit(ENROLLMENT_LIMIT);
      if (error) fail("list the active enrollments", error);
      const rows = (data as unknown as EnrollmentRow[]).filter((row) => row.program);
      // One enrollment per student: the query already orders chosen first, else latest started. A
      // pre-start enrollment (like a 2027-01-15 presale) represents her only when she has no
      // started active enrollment, so a future purchase never hides her current program.
      const byUser = new Map<string, EnrollmentRow[]>();
      for (const row of rows) {
        const list = byUser.get(row.user_id);
        if (list) list.push(row);
        else byUser.set(row.user_id, [row]);
      }
      const picked: EnrollmentRow[] = [];
      for (const userRows of byUser.values()) {
        const startedRows = userRows.filter((row) => row.starts_on <= today);
        picked.push((startedRows.length > 0 ? startedRows : userRows)[0]!);
      }
      const students: ActiveStudent[] = picked.map((row) => ({
        userId: row.user_id,
        enrollmentId: row.id,
        programId: row.program_id,
        programTitle: row.program!.title,
        startsOn: row.starts_on,
        position: null,
      }));
      // The list stays most recently started first, newest enrollment first on the same day.
      const order = new Map(picked.map((row) => [row.id, `${row.starts_on}|${row.created_at}`]));
      students.sort((a, b) => order.get(b.enrollmentId)!.localeCompare(order.get(a.enrollmentId)!));
      // Her stored position and the enrollment holding it, as the Today screen reads them, for every
      // student in one call (odd/tasks/e21-week-by-completion.md S2).
      if (students.length > 0) {
        const { data: positions, error: positionError } = await supabase.rpc("program_positions_of", {
          targets: students.map((student) => student.userId),
          programs: students.map((student) => student.programId),
        });
        if (positionError) fail("read the program positions", positionError);
        const byStudent = new Map(
          ((positions ?? []) as { user_id: string; block_position: number; week: number; enrollment_id: string }[]).map((row) => [row.user_id, row]),
        );
        for (const student of students) {
          const at = byStudent.get(student.userId);
          if (!at) continue;
          student.position = { blockPosition: at.block_position, weekInBlock: at.week };
          student.enrollmentId = at.enrollment_id;
        }
      }
      return students;
    },

    pendingTransfers: collaborators.pendingTransfers,
    emails: collaborators.emails,

    async lastSessions(enrollmentIds) {
      const found = new Map<string, string>();
      await Promise.all(
        enrollmentIds.map(async (enrollmentId) => {
          const { data, error } = await supabase
            .from("workout_sessions")
            .select("completed_at")
            .eq("enrollment_id", enrollmentId)
            .not("completed_at", "is", null)
            .order("completed_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (error) fail("read the last session", error);
          if (data?.completed_at) found.set(enrollmentId, data.completed_at as string);
        }),
      );
      return found;
    },
  };
}
