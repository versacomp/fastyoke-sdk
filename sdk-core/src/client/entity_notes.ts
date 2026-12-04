import { z } from 'zod';
import { apiUrl, buildQuery, unwrapJson, type ClientConfig } from './core';
import type {
  Note,
  SubjectKind,
  CreateNoteInput,
  UpdateNoteInput,
  MentionableUser,
} from '../types/notes';
import { MentionableUserZ } from '../types/notes';

export class NotesClient {
  constructor(private readonly cfg: ClientConfig) {}

  /**
   * List all notes for a given subject (entity record or job).
   * The backend scopes by tenant_id via the JWT; tenant_id is also
   * forwarded in the query string per the multi-tenancy prime directive.
   */
  async list(subjectKind: SubjectKind, subjectId: string): Promise<Note[]> {
    const qs = buildQuery(this.cfg, {
      subject_kind: subjectKind,
      subject_id: subjectId,
    });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/notes?${qs}`),
    );
    return unwrapJson<Note[]>(res);
  }

  /** Create a new note attached to the given subject. */
  async create(input: CreateNoteInput): Promise<Note> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/notes`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: this.cfg.tenantId,
          ...input,
        }),
      },
    );
    return unwrapJson<Note>(res);
  }

  /** Edit the body and/or attachment set of an existing note. */
  async update(id: string, input: UpdateNoteInput): Promise<Note> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/notes/${encodeURIComponent(id)}`),
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
    return unwrapJson<Note>(res);
  }

  /** Delete a note. Returns `{ deleted: true }` on success. */
  async remove(id: string): Promise<{ deleted: true }> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(
        this.cfg,
        `/api/v1/tenant/notes/${encodeURIComponent(id)}?${qs}`,
      ),
      { method: 'DELETE' },
    );
    return unwrapJson<{ deleted: true }>(res);
  }

  /**
   * Fetch tenant members that can be @-mentioned in a note.
   * Optionally filter by a substring `q` (matches email or name).
   */
  async mentionable(q?: string): Promise<MentionableUser[]> {
    const base = buildQuery(this.cfg);
    const qs = q && q.length > 0 ? `${base}&q=${encodeURIComponent(q)}` : base;
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/notes/mentionable?${qs}`),
    );
    const raw = await unwrapJson<unknown[]>(res);
    return z.array(MentionableUserZ).parse(raw);
  }
}
