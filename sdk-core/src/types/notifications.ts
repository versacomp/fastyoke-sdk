import { z } from 'zod';

// ---------------------------------------------------------------------------
// Zod schemas — mirror NotificationResponse from the Rust backend exactly.
// Nullable fields use z.string().nullable() per the backend Option<String>
// → JSON null contract.
// ---------------------------------------------------------------------------

export const NotificationZ = z.object({
  id: z.string(),
  kind: z.string(),
  actor_email: z.string().nullable(),
  subject_kind: z.string().nullable(),
  subject_id: z.string().nullable(),
  note_id: z.string().nullable(),
  snippet: z.string().nullable(),
  read_at: z.string().nullable(),
  created_at: z.string(),
});
export type Notification = z.infer<typeof NotificationZ>;

export const NotificationListZ = z.array(NotificationZ);
