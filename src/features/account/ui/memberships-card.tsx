import { CrownIcon } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/shared/ui/primitives/badge";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { type MembershipRecord, presentMemberships } from "../domain/membership-summary";
import { AutoRenewForm } from "./auto-renew-form";

// Her memberships: plan, period, how she pays, until when she has access and, for an active
// subscription, the auto-renew switch (odd/tasks/e18-membership.md S4, S8).
export function MembershipsCard({ memberships, today }: { memberships: MembershipRecord[]; today: string }) {
  const rows = presentMemberships(memberships, today);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="flex items-center gap-2 text-xl">
          <CrownIcon aria-hidden="true" className="size-5" />
          Mi membresía
        </h2>
        {rows.length === 0 ? (
          <p className="text-muted-foreground">Aún no tienes una membresía.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="font-display font-bold">{row.title}</p>
                    <p className="text-sm text-muted-foreground">{row.detail}</p>
                    <p className="text-sm text-muted-foreground">{row.endsOn}</p>
                  </div>
                  <Badge variant={row.badge.tone}>{row.badge.label}</Badge>
                </div>
                {row.autoRenew ? <AutoRenewForm membershipId={row.id} autoRenew={row.autoRenew} /> : null}
              </li>
            ))}
          </ul>
        )}
        <Link href="/app/compra" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Ver membresías
        </Link>
      </CardContent>
    </Card>
  );
}
