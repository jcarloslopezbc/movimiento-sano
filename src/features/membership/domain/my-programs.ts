// A program of her current memberships, as "Mis programas" lists it (odd/tasks/e18-membership.md S8).
export type MembershipProgram = {
  programId: string;
  title: string;
  planTitle: string;
  // The day her membership ends (YYYY-MM-DD).
  membershipEndsOn: string;
  // Her active enrollment of the program (a membership one or a purchase of the whole program), if any.
  enrollmentId: string | null;
  enrollmentStartsOn: string | null;
};

export function isStarted(program: MembershipProgram): boolean {
  return program.enrollmentId !== null;
}

// A started program is continued, a new one is started.
export function actionLabel(program: MembershipProgram): "Continuar" | "Empezar" {
  return isStarted(program) ? "Continuar" : "Empezar";
}
