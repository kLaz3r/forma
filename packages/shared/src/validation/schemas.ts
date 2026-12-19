import { z } from "zod";
import { LIMITS } from "../constants/limits";
import { BOARD_ROLES, INVITABLE_BOARD_ROLES, INVITE_LINK_KINDS } from "../constants/roles";
import { BOARD_TEMPLATE_IDS } from "../constants/templates";

/** Emails are validated and normalised to lowercase, trimmed form. */
export const emailSchema = z
  .string()
  .max(LIMITS.emailMax, "Email is too long.")
  .transform((value) => value.trim().toLowerCase())
  .pipe(z.email("Enter a valid email address."));

export const passwordSchema = z
  .string()
  .min(LIMITS.passwordMin, `Password must be at least ${LIMITS.passwordMin} characters.`)
  .max(LIMITS.passwordMax, `Password must be at most ${LIMITS.passwordMax} characters.`);

export const registerSchema = z.object({
  name: z
    .string()
    .transform((value) => value.trim())
    .pipe(
      z
        .string()
        .min(LIMITS.userNameMin, `Name must be at least ${LIMITS.userNameMin} characters.`)
        .max(LIMITS.userNameMax, `Name must be at most ${LIMITS.userNameMax} characters.`),
    ),
  email: emailSchema,
  password: passwordSchema,
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required.").max(LIMITS.passwordMax),
});

export const workspaceNameSchema = z
  .string()
  .transform((value) => value.trim())
  .pipe(
    z
      .string()
      .min(1, "Workspace name is required.")
      .max(LIMITS.workspaceNameMax, `Workspace name must be at most ${LIMITS.workspaceNameMax} characters.`),
  );

export const boardTitleSchema = z
  .string()
  .transform((value) => value.trim())
  .pipe(
    z
      .string()
      .min(1, "Board title is required.")
      .max(LIMITS.boardTitleMax, `Board title must be at most ${LIMITS.boardTitleMax} characters.`),
  );

export const createWorkspaceSchema = z.object({ name: workspaceNameSchema });
export const updateWorkspaceSchema = z.object({ name: workspaceNameSchema });

export const createBoardSchema = z.object({
  workspaceId: z.uuid("Invalid workspace id."),
  title: boardTitleSchema,
  template: z.enum(BOARD_TEMPLATE_IDS).default("blank"),
});
export const updateBoardSchema = z.object({ title: boardTitleSchema });

export const componentNameSchema = z
  .string()
  .transform((value) => value.trim())
  .pipe(
    z
      .string()
      .min(1, "Component name is required.")
      .max(80, "Component name must be at most 80 characters."),
  );

export const saveComponentSchema = z.object({
  name: componentNameSchema,
  description: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(300, "Description must be at most 300 characters."))
    .optional(),
  elements: z
    .array(z.unknown())
    .min(1, "Select at least one object to save.")
    .max(200, "A component can contain at most 200 objects."),
});

export const updateComponentSchema = z.object({
  name: componentNameSchema.optional(),
  description: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(300, "Description must be at most 300 characters."))
    .nullable()
    .optional(),
});

export const inviteMemberSchema = z.object({
  email: emailSchema,
  role: z.enum(INVITABLE_BOARD_ROLES, "Role must be editor or viewer."),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(BOARD_ROLES, "Invalid role."),
});

export const inviteWorkspaceMemberSchema = z.object({
  email: emailSchema,
});

export const createInviteLinkSchema = z.object({
  role: z.enum(INVITABLE_BOARD_ROLES, "Role must be editor or viewer.").default("editor"),
  kind: z.enum(INVITE_LINK_KINDS, "Link kind must be member or guest.").default("member"),
  expiresInDays: z.number().int().min(1).max(90).default(7),
});

export const guestNameSchema = z
  .string()
  .transform((value) => value.trim())
  .pipe(
    z
      .string()
      .min(LIMITS.userNameMin, `Name must be at least ${LIMITS.userNameMin} characters.`)
      .max(LIMITS.userNameMax, `Name must be at most ${LIMITS.userNameMax} characters.`),
  );

export const guestJoinSchema = z.object({
  token: z.string().min(1).max(64),
  name: guestNameSchema,
});

export const startGuestBoardSchema = z.object({
  name: guestNameSchema,
  title: boardTitleSchema.optional(),
  template: z.enum(BOARD_TEMPLATE_IDS, "Invalid board template.").default("blank"),
});

export const guestLeaveSchema = z.object({
  boardId: z.uuid("Invalid board id."),
});

const invitationExpirySchema = z.number().int().min(1).max(90).default(7);

export const createBoardInvitationSchema = z.object({
  email: emailSchema,
  role: z.enum(INVITABLE_BOARD_ROLES, "Role must be editor or viewer.").default("editor"),
  expiresInDays: invitationExpirySchema,
});

export const createWorkspaceInvitationSchema = z.object({
  email: emailSchema,
  expiresInDays: invitationExpirySchema,
});

export const resendInvitationSchema = z.object({
  expiresInDays: z.number().int().min(1).max(90).optional(),
});

export const invitationResponseSchema = z.object({
  action: z.enum(["accept", "reject"]),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(LIMITS.pageSizeMax)
    .default(LIMITS.pageSizeDefault),
});

export const listBoardsQuerySchema = paginationQuerySchema.extend({
  workspaceId: z.uuid("Invalid workspace id.").optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(["recent", "name", "created"]).default("recent"),
  favorite: z.enum(["true", "false"]).optional(),
  archived: z.enum(["true", "false"]).optional(),
});

export const moveBoardSchema = z.object({
  workspaceId: z.uuid("Invalid workspace id."),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type CreateBoardInput = z.infer<typeof createBoardSchema>;
export type UpdateBoardInput = z.infer<typeof updateBoardSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
export type InviteWorkspaceMemberInput = z.infer<typeof inviteWorkspaceMemberSchema>;
export type CreateInviteLinkInput = z.infer<typeof createInviteLinkSchema>;
export type GuestJoinInput = z.infer<typeof guestJoinSchema>;
export type StartGuestBoardInput = z.infer<typeof startGuestBoardSchema>;
export type GuestLeaveInput = z.infer<typeof guestLeaveSchema>;
export type ListBoardsQuery = z.infer<typeof listBoardsQuerySchema>;
export type MoveBoardInput = z.infer<typeof moveBoardSchema>;
export type SaveComponentInput = z.infer<typeof saveComponentSchema>;
export type UpdateComponentInput = z.infer<typeof updateComponentSchema>;
export type CreateBoardInvitationInput = z.infer<typeof createBoardInvitationSchema>;
export type CreateWorkspaceInvitationInput = z.infer<typeof createWorkspaceInvitationSchema>;
export type ResendInvitationInput = z.infer<typeof resendInvitationSchema>;
export type InvitationResponseInput = z.infer<typeof invitationResponseSchema>;

/** Flattens Zod issues into a compact, client-safe structure. */
export function zodIssuesToDetails(error: z.ZodError): Array<{ path: string; message: string }> {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}

export function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid request.";
}
