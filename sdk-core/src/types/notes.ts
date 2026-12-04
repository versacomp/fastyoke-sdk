import { z } from 'zod';

// ---------------------------------------------------------------------------
// Zod schemas — mirror NoteResponse + NoteAttachment from the Rust backend
// ---------------------------------------------------------------------------

export const NoteAttachmentZ = z.object({
  file_id: z.string(),
});
export type NoteAttachment = z.infer<typeof NoteAttachmentZ>;

export const NoteZ = z.object({
  id: z.string(),
  subject_kind: z.enum(['entity', 'job']),
  subject_id: z.string(),
  body_markdown: z.string(),
  author_user_id: z.string(),
  author_email: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  /** True when the calling user may edit/delete this note. */
  editable: z.boolean(),
  attachments: z.array(NoteAttachmentZ),
});
export type Note = z.infer<typeof NoteZ>;

export const NoteListZ = z.array(NoteZ);

// ---------------------------------------------------------------------------
// Mentionable user — returned by GET /api/v1/tenant/notes/mentionable
// ---------------------------------------------------------------------------

export const MentionableUserZ = z.object({
  user_id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
});
export type MentionableUser = z.infer<typeof MentionableUserZ>;

// ---------------------------------------------------------------------------
// Convenience type alias for the discriminator value
// ---------------------------------------------------------------------------

export type SubjectKind = 'entity' | 'job';

// ---------------------------------------------------------------------------
// Input interfaces for create / update
// ---------------------------------------------------------------------------

export interface CreateNoteInput {
  subject_kind: SubjectKind;
  subject_id: string;
  body_markdown: string;
  /** Optional list of file UUIDs to attach to the note. */
  attachment_file_ids?: string[];
}

export interface UpdateNoteInput {
  body_markdown?: string;
  /** Replace the note's attachment set. Omit to leave attachments unchanged. */
  attachment_file_ids?: string[];
}
