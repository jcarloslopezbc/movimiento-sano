import type { UpdateProfileResult } from "../application/update-profile";

export type ProfileFormState = { status: "idle" } | UpdateProfileResult;
