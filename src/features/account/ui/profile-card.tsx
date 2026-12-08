import { Card, CardContent } from "@/shared/ui/primitives/card";

import { activeProfileLabel, initialsOf, type ProfileAnswers } from "../domain/profile-summary";
import { timezoneLabel } from "../domain/timezone";
import { EditProfileDialog } from "./edit-profile-dialog";

export function ProfileCard({
  displayName,
  email,
  timezone,
  answers,
}: {
  displayName: string;
  email: string;
  timezone: string;
  answers: ProfileAnswers | null;
}) {
  const profile = activeProfileLabel(answers);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-secondary font-display text-lg font-bold text-secondary-foreground"
          >
            {initialsOf(displayName, email)}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <h2 className="truncate text-xl">{displayName || email}</h2>
            <p className="truncate text-sm text-muted-foreground">{email}</p>
          </div>
          <EditProfileDialog displayName={displayName} timezone={timezone} />
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <div className="rounded-lg bg-muted p-3">
            <dt className="text-xs text-muted-foreground">Zona horaria</dt>
            <dd className="font-display font-bold">{timezoneLabel(timezone)}</dd>
          </div>
          {profile ? (
            <div className="rounded-lg bg-muted p-3">
              <dt className="text-xs text-muted-foreground">Perfil activo</dt>
              <dd className="font-display font-bold">{profile}</dd>
            </div>
          ) : null}
        </dl>
      </CardContent>
    </Card>
  );
}
