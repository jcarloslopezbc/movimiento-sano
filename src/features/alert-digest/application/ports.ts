export type DigestAlertKind = "pain_reported" | "high_fatigue_streak" | "inactive";

export type DigestAlert = {
  id: string;
  kind: DigestAlertKind;
  student: string;
  payload: Record<string, unknown>;
  created_at: string;
};

// What one claim of the window since the previous digest returns. `claimed` is null (and `alerts`
// empty) when nothing is new.
export type DigestClaim = {
  previous: string | null;
  claimed: string | null;
  alerts: DigestAlert[];
  recipients: string[];
};

export type AlertDigestRepository = {
  // Atomic: concurrent claims never return the same alerts.
  claim(): Promise<DigestClaim>;
  // Gives the window back when the email failed, so the next digest retries it.
  release(window: { previous: string | null; claimed: string }): Promise<void>;
};

export type AlertDigestMailer = {
  send(digest: { to: string[]; alerts: DigestAlert[]; digestKey: string }): Promise<void>;
};
