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

/** Deletes the signed-in account and clears local board data. */
export async function deleteAccount(password?: string) {
  const result = await authClient.deleteUser({
    ...(password && password.length > 0 ? { password } : {}),
    callbackURL: "/",
  });
  if (!result.error) {
    try {
      await clearBoardCacheStore();
    } catch {
      // Storage may be unavailable; account deletion already succeeded.
    }
  }
  return result;
}
