import type { MembershipProgram } from "../domain/my-programs";

// What "Mis programas" needs from storage (odd/tasks/e18-membership.md S5, S8).
export type ChooseResult = "chosen" | "refused";

export type MyProgramsRepository = {
  // The programs of her current memberships, by title, with her enrollment in each.
  list(): Promise<MembershipProgram[]>;
  // `start_membership_program`: refused (P0002) when no current membership includes the program.
  start(programId: string): Promise<ChooseResult>;
  // `select_program`: refused (P0002) unless it is her own active, current enrollment.
  select(enrollmentId: string): Promise<ChooseResult>;
};

// "Empezar" / "Continuar": make a program the one Today shows. An enrollment she already has is
// continued; when it ended meanwhile (or there is none) the program is started, which the database
// only allows while a current membership includes it.
export async function chooseProgram(
  repository: MyProgramsRepository,
  input: { programId: string; enrollmentId: string | null },
): Promise<ChooseResult> {
  if (!input.programId) return "refused";
  if (input.enrollmentId && (await repository.select(input.enrollmentId)) === "chosen") return "chosen";
  return repository.start(input.programId);
}
