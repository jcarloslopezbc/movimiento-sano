import { loadUnreadCount } from "@/features/notifications/infrastructure/student-inbox";

import { StudentBottomNav } from "./student-bottom-nav";

// The bottom bar plus the unread-notice dot on Cuenta (push-notifications T3, T10). It reads the
// count per request and belongs inside the layout's Suspense boundary: reading cookies in the
// layout itself would block prerendering every screen of the shell.
export async function StudentBottomNavWithUnread() {
  const unreadCount = await loadUnreadCount();
  return <StudentBottomNav unreadCount={unreadCount} />;
}
