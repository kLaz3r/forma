import { eq } from "drizzle-orm";
import { emailNotifications, type Database } from "@forma/db";
import type { InvitationEmailStatus } from "@forma/shared";
import { getAuthBaseUrl } from "./env";

export interface SendEmailInput {
  invitationId?: string | null;
  to: string;
  subject: string;
  text: string;
  html?: string;
  template: string;
}

export interface SendEmailResult {
  id: string | null;
  status: InvitationEmailStatus;
  provider: string;
}

export function escapeEmailHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildInvitationUrl(token: string): string {
  const base = getAuthBaseUrl().replace(/\/+$/, "");
  return `${base}/invitation/${encodeURIComponent(token)}`;
}

export function invitationEmailHtml(input: {
  heading: string;
  intro: string;
  ctaLabel: string;
  url: string;
  footer?: string;
}): string {
  return [
    `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;color:#18181b;line-height:1.55">`,
    `<h1 style="font-size:20px;margin:0 0 12px">${escapeEmailHtml(input.heading)}</h1>`,
    `<p style="margin:0 0 18px">${escapeEmailHtml(input.intro)}</p>`,
    `<p style="margin:0 0 24px"><a href="${escapeEmailHtml(input.url)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${escapeEmailHtml(input.ctaLabel)}</a></p>`,
    `<p style="font-size:12px;color:#71717a;margin:0 0 8px">Or copy this link: ${escapeEmailHtml(input.url)}</p>`,
    input.footer
      ? `<p style="font-size:12px;color:#71717a;margin:0">${escapeEmailHtml(input.footer)}</p>`
      : "",
    `</div>`,
  ].join("");
}

/**
 * Sends an email via Resend when configured, otherwise records and logs the
 * notification so local/self-hosted installs still surface invitations.
 */
export async function sendEmail(
  db: Database,
  input: SendEmailInput,
): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const provider = apiKey ? "resend" : "log";
  const html =
    input.html ??
    `<div style="font-family:Inter,Arial,sans-serif;line-height:1.5"><p>${escapeEmailHtml(input.text).replaceAll("\n", "<br/>")}</p></div>`;

  const inserted = await db
    .insert(emailNotifications)
    .values({
      invitationId: input.invitationId ?? null,
      recipient: input.to,
      subject: input.subject,
      body: input.text,
      template: input.template,
      provider,
      status: "pending",
    })
    .returning({ id: emailNotifications.id });
  const id = inserted[0]?.id ?? null;

  try {
    let status: InvitationEmailStatus;
    if (apiKey) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM ?? "Forma <onboarding@resend.dev>",
          to: [input.to],
          subject: input.subject,
          text: input.text,
          html,
        }),
      });
      if (!response.ok) {
        throw new Error(`Email provider responded with ${response.status}.`);
      }
      status = "sent";
    } else {
      console.info(`[email:${input.template}] to=${input.to} subject=${input.subject}\n${input.text}`);
      status = "logged";
    }
    if (id) {
      await db
        .update(emailNotifications)
        .set({ status, sentAt: new Date(), error: null })
        .where(eq(emailNotifications.id, id));
    }
    return { id, status, provider };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (id) {
      await db
        .update(emailNotifications)
        .set({ status: "failed", error: message })
        .where(eq(emailNotifications.id, id));
    }
    return { id, status: "failed", provider };
  }
}
