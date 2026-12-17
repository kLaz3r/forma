import { z } from "zod";
import { LIMITS } from "../constants/limits";
import { BOARD_ROLES, INVITABLE_BOARD_ROLES } from "../constants/roles";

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
});
export const updateBoardSchema = z.object({ title: boardTitleSchema });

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
export type ListBoardsQuery = z.infer<typeof listBoardsQuerySchema>;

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
