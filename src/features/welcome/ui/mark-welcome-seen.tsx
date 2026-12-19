"use client";

import { useEffect } from "react";

import { markWelcomeSeenAction } from "./welcome-actions";

// Records that she opened the welcome once the page is on her screen, not while a link prefetches it
// (odd/tasks/e23-welcome-unread.md S2).
export function MarkWelcomeSeen() {
  useEffect(() => {
    void markWelcomeSeenAction();
  }, []);
  return null;
}
