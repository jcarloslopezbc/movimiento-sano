import { Button } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { actionLabel, type MembershipProgram } from "../domain/my-programs";
import { chooseProgramAction } from "./my-programs-actions";

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// One card per program of her memberships, to start or continue it (odd/tasks/e18-membership.md S5, S8).
export function ProgramChoiceList({ programs }: { programs: MembershipProgram[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {programs.map((program) => (
        <li key={program.programId}>
          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="text-xl">{program.title}</h2>
                <p className="text-sm text-muted-foreground">
                  {program.planTitle} · Incluido hasta el {DATE.format(new Date(`${program.membershipEndsOn}T00:00:00Z`))}
                </p>
              </div>
              <form action={chooseProgramAction}>
                <input type="hidden" name="programId" value={program.programId} />
                <input type="hidden" name="enrollmentId" value={program.enrollmentId ?? ""} />
                <Button type="submit" size="lg" variant={program.enrollmentId ? "secondary" : "default"} className="w-full">
                  {actionLabel(program)}
                  <span className="sr-only"> {program.title}</span>
                </Button>
              </form>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}
