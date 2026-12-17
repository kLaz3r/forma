"use client";

import { createAuthClient } from "better-auth/react";
import { clearBoardCacheStore } from "./board-cache";

export const authClient = createAuthClient();

export const { signIn, signUp, useSession } = authClient;

/** Signs out and removes all board data cached on this device. */
export async function signOut(): Promise<void> {
  try {
    await authClient.signOut();
  } finally {
    await clearBoardCacheStore();
  }
}
