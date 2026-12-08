import { Suspense } from "react";

import { StudentBottomNav } from "@/features/student-shell/ui/student-bottom-nav";

// The student app shell: every screen under /app gets the bottom tabs (hidden in onboarding and
// the purchase). The tabs read the pathname, so they sit in Suspense for routes with a dynamic
// param (the transfer reference) and the rest of each page still prerenders.
export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Suspense>
        <StudentBottomNav />
      </Suspense>
    </>
  );
}
