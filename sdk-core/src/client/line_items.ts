import { apiUrl, buildQuery, unwrapJson, type ClientConfig } from './core';

export interface LineItemConfigDto {
  line_entity: string; product_entity: string;
  qty_field: string; unit_price_field: string; amount_field: string; parent_fk_field: string;
}
export interface AddLineInput { parentEntity: string; parentId: string; productId: string; qty: number; unitPrice?: number }
export interface UpdateLineInput { lineEntity: string; lineId: string; qty?: number; unitPrice?: number }
export interface RemoveLineInput { lineEntity: string; lineId: string }
export interface LineResult { line_id: string; amount: number; parent_total: number }
export interface RemoveResult { parent_total: number }

export class LineItemsClient {
  constructor(private readonly cfg: ClientConfig) {}
  async config(entity: string): Promise<LineItemConfigDto | null> {
    const qs = buildQuery(this.cfg, { entity });
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/line-items/config?${qs}`));
    return unwrapJson<LineItemConfigDto | null>(res);
  }
  async add(input: AddLineInput): Promise<LineResult> {
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/line-items/add`), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent_entity: input.parentEntity, parent_id: input.parentId, product_id: input.productId, qty: input.qty, ...(input.unitPrice !== undefined ? { unit_price: input.unitPrice } : {}) }),
    });
    return unwrapJson<LineResult>(res);
  }
  async update(input: UpdateLineInput): Promise<LineResult> {
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/line-items/update`), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ line_entity: input.lineEntity, line_id: input.lineId, ...(input.qty !== undefined ? { qty: input.qty } : {}), ...(input.unitPrice !== undefined ? { unit_price: input.unitPrice } : {}) }),
    });
    return unwrapJson<LineResult>(res);
  }
  async remove(input: RemoveLineInput): Promise<RemoveResult> {
    const res = await this.cfg.fetcher(apiUrl(this.cfg, `/api/v1/tenant/line-items/remove`), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ line_entity: input.lineEntity, line_id: input.lineId }),
    });
    return unwrapJson<RemoveResult>(res);
  }
}
