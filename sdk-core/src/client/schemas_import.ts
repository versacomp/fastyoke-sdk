import { z } from 'zod';
import { apiUrl, type ClientConfig } from './core';

export const ImportPreviewItem = z.object({
  index: z.number().int(),
  name: z.string(),
  imported_version_hint: z.number().int().nullable().optional(),
  next_version: z.number().int(),
  conflict: z.boolean(),
  transition_count: z.number().int(),
  has_layout: z.boolean(),
  errors: z.array(z.string()),
  warnings: z.array(z.string()),
});
export type ImportPreviewItem = z.infer<typeof ImportPreviewItem>;

export const ImportPreviewResponse = z.object({
  items: z.array(ImportPreviewItem),
  ok: z.boolean(),
});
export type ImportPreviewResponse = z.infer<typeof ImportPreviewResponse>;

export const ImportedItem = z.object({
  index: z.number().int(),
  id: z.string(),
  name: z.string(),
  version: z.number().int(),
});
export type ImportedItem = z.infer<typeof ImportedItem>;

export const ImportCommitResponse = z.object({
  imported: z.array(ImportedItem),
});
export type ImportCommitResponse = z.infer<typeof ImportCommitResponse>;

export interface ImportRequestInput {
  envelope: unknown;
  projectId?: string | null;
}

function bodyFor(input: ImportRequestInput) {
  return JSON.stringify({
    ...(input.projectId ? { project_id: input.projectId } : {}),
    envelope: input.envelope,
  });
}

export class ImportClient {
  constructor(private readonly cfg: ClientConfig) {}

  async preview(input: ImportRequestInput): Promise<ImportPreviewResponse> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/schemas/import/dry-run`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyFor(input),
      },
    );
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`preview failed: ${res.status} ${text}`);
    }
    const json: unknown = await res.json();
    const parsed = ImportPreviewResponse.safeParse(json);
    if (!parsed.success) {
      throw new Error(`malformed preview response: ${parsed.error.message}`);
    }
    return parsed.data;
  }

  async commit(input: ImportRequestInput): Promise<ImportCommitResponse> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/schemas/import`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyFor(input),
      },
    );
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`commit failed: ${res.status} ${text}`);
    }
    const json: unknown = await res.json();
    const parsed = ImportCommitResponse.safeParse(json);
    if (!parsed.success) {
      throw new Error(`malformed commit response: ${parsed.error.message}`);
    }
    return parsed.data;
  }
}
