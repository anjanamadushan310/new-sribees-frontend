/**
 * Admin Branch Inventory API (Module 7.5)
 * Targets /api/v1/admin/inventory — branch-scoped on the server via
 * inject_branch_filter (Branch Managers see only their branch).
 *
 * Responses are snake_case (hand-built dicts), matching the types below.
 */
import apiClient from './client';
import type { PriceReviewLevel, StockMode } from './products.api';

export type InventoryStockState = 'all' | 'in' | 'low' | 'out';

export type SourcingGroup = 'store' | 'external_daily' | 'external_slow';
export type SourcingFilter = SourcingGroup | 'external' | 'unclassified';

export const CATALOG_SOURCING_LABELS: Record<SourcingGroup, string> = {
    store: 'Our Store',
    external_daily: 'Other',
    external_slow: 'Other',
};

export interface InventoryItem {
    inventory_id: string;
    product_id: string;
    product_name: string;
    sourcing_group?: SourcingGroup | null;
    sku: string | null;
    primary_image?: string | null;
    image_url?: string | null;
    branch_id: string;
    branch_name: string;
    // Pricing: the local override (null = not set), the global fallback, and
    // the merged value a customer in this branch actually pays.
    branch_price: number | null;
    global_price: number;
    effective_price: number;
    discount_percentage: number | null;
    global_discount_percentage: number | null;
    effective_discount: number | null;
    cashback_percentage: number | null;
    global_cashback_percentage: number | null;
    effective_cashback: number;
    // Referral commission: the branch override (null = inherit), the product
    // default (null = none), and what an order placed now earns. Edited
    // through referralCommissionApi, never through update().
    referral_commission_percentage: number | null;
    global_referral_commission_percentage: number | null;
    effective_referral_commission: number;
    is_on_sale: boolean;
    /** May this go to an address a partner courier (Koombiyo) delivers to? Chilled = off. */
    ships_out_of_area?: boolean;
    stock_quantity: number;
    reserved_quantity: number;
    available_quantity: number;
    low_stock_threshold: number;
    is_low_stock: boolean;
    is_active: boolean;
    // How the stock is kept. For a loose product stock_quantity shows packs of
    // its smallest weight and stock_grams is the real figure; a pre-packed
    // product's packs per weight are under weights().
    stock_mode?: StockMode;
    /** "Shade" / "Colour": counted per shade under weights() (migration 123). */
    option_label?: string | null;
    stock_grams?: number;
}

/** Sribees Finance's minimum price for an item in a branch (advice, never a block). */
export interface PriceFloor {
    product_id: string;
    variant_id: string | null; // set for a pack size of a pre-packed product
    min_price: string | null;
    ready_cost: string | null;
    purchase_cost: string | null;
    materials_cost: string | null;
    margin_pct: string | null;
    cashback_pct: string | null;
    referral_pct: string | null;
    cost_ref: string | null;
    no_floor_reason: string | null;
    as_of: string | null;
}

/** One weight option's stock in a branch. */
export interface WeightStockOption {
    variant_id: string;
    /** null for a shade / colour (backend migration 123). */
    weight_grams: number | null;
    label: string;
    packs: number | null; // pre-packed only
    available: number | null; // how many of this weight can still be sold
}

export interface WeightStock {
    inventory_id: string;
    product_id: string;
    stock_mode: StockMode;
    stock_grams: number;
    stock_quantity: number;
    options: WeightStockOption[];
    kept_by_finance: boolean;
    /** "Shade" / "Colour": the options are shades, counted one by one. */
    option_label?: string | null;
}

export interface WeightStockPayload {
    stock_grams?: number;
    packs?: { variant_id: string; stock_quantity: number }[];
}

export interface InventoryScope {
    is_super_admin: boolean;
    branch_id: string | null;
    // Cashback is money: only a Branch Manager or Super Admin may change it,
    // never above the cap (server-enforced; these only shape the form).
    can_edit_cashback?: boolean;
    cashback_branch_max_percent?: number | null;
}

export interface InventoryListParams {
    page?: number;
    limit?: number;
    search?: string;
    category_id?: string;
    subcategory_id?: string;
    price_review_level?: PriceReviewLevel;
    stock_state?: InventoryStockState;
    sourcing_group?: SourcingFilter;
    low_stock_only?: boolean;
    branch_id?: string; // super admin only
}

export interface InventoryListResult {
    items: InventoryItem[];
    total: number;
    page: number;
    limit: number;
    total_pages: number;
    scope: InventoryScope;
}

export interface InventoryUpdatePayload {
    sourcing_group?: SourcingGroup | null;
    // null clears the local override → the product reverts to global_price.
    branch_price?: number | null;
    stock_quantity?: number;
    reserved_quantity?: number;
    low_stock_threshold?: number;
    discount_percentage?: number | null;
    // null falls back to the product's global cashback, then the platform rate.
    cashback_percentage?: number | null;
    is_on_sale?: boolean;
    is_active?: boolean;
    ships_out_of_area?: boolean;
}

/** A global-catalog product this branch does not stock yet. */
export interface StockableProduct {
    product_id: string;
    name: string;
    sku: string | null;
    global_price: number;
    global_stock_quantity: number;
    category_name: string | null;
}

export interface StockableListResult {
    products: StockableProduct[];
    total: number;
    page: number;
    limit: number;
    total_pages: number;
}

/**
 * Pull a global product into a branch, with the local price/stock/cashback
 * that make it sellable there. branch_price and stock_quantity are required —
 * the global catalog product carries no real price of its own (Super Admins
 * cannot set one), so this is the only place they get set.
 */
export interface BranchOverridePayload {
    sourcing_group?: SourcingGroup | null;
    product_id: string;
    branch_id?: string; // super admin only; ignored for scoped admins
    branch_price: number;
    stock_quantity: number;
    low_stock_threshold?: number;
    discount_percentage?: number | null;
    cashback_percentage?: number | null;
    is_on_sale?: boolean;
    // Defaults to hidden server-side; pass true to make it visible immediately.
    is_active?: boolean;
}

interface InventoryListWire {
    success: boolean;
    data: {
        items: InventoryItem[];
        pagination: { total: number; page: number; limit: number; total_pages: number };
        scope: InventoryScope;
    };
}

interface StockableListWire {
    success: boolean;
    data: {
        products: StockableProduct[];
        pagination: { total: number; page: number; limit: number; total_pages: number };
        branch_id: string;
    };
}

interface InventoryUpdateWire {
    success: boolean;
    data: InventoryItem;
    message: string;
}

export const inventoryApi = {
    list: async (params?: InventoryListParams): Promise<InventoryListResult> => {
        const clean: Record<string, unknown> = {};
        if (params) {
            Object.entries(params).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== '') clean[k] = v;
            });
        }
        const res = await apiClient.get<InventoryListWire>('/admin/inventory', { params: clean });
        return {
            items: res.data.data.items,
            scope: res.data.data.scope,
            ...res.data.data.pagination,
        };
    },

    update: async (inventoryId: string, payload: InventoryUpdatePayload): Promise<InventoryItem> => {
        // Sent as-is: an explicit `branch_price: null` is the "clear the local
        // override" instruction, so nulls must survive to the server.
        const res = await apiClient.put<InventoryUpdateWire>(
            `/admin/inventory/${inventoryId}`,
            payload
        );
        return res.data.data;
    },

    /** Switch "ships outside our own delivery area" on or off for many rows at once. */
    setShipsOutOfArea: async (
        inventoryIds: string[],
        shipsOutOfArea: boolean
    ): Promise<{ updated: number; requested: number }> => {
        const res = await apiClient.post<{ success: boolean; data: { updated: number; requested: number } }>(
            '/admin/inventory/ships-out-of-area',
            { inventory_ids: inventoryIds, ships_out_of_area: shipsOutOfArea }
        );
        return res.data.data;
    },

    /** Global-catalog products the branch doesn't carry yet (the "add" picker). */
    stockable: async (params?: {
        page?: number;
        limit?: number;
        search?: string;
        branch_id?: string;
    }): Promise<StockableListResult> => {
        const clean: Record<string, unknown> = {};
        if (params) {
            Object.entries(params).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== '') clean[k] = v;
            });
        }
        const res = await apiClient.get<StockableListWire>('/admin/inventory/catalog', {
            params: clean,
        });
        return {
            products: res.data.data.products,
            ...res.data.data.pagination,
        };
    },

    /** A weight product's stock: grams (loose) or packs of each weight (pre-packed). */
    weights: async (inventoryId: string): Promise<WeightStock> => {
        const res = await apiClient.get<{ success: boolean; data: WeightStock }>(
            `/admin/inventory/${inventoryId}/weights`
        );
        return res.data.data;
    },

    setWeights: async (inventoryId: string, payload: WeightStockPayload): Promise<WeightStock> => {
        const res = await apiClient.put<{ success: boolean; data: WeightStock }>(
            `/admin/inventory/${inventoryId}/weights`,
            payload
        );
        return res.data.data;
    },

    /** Sribees Finance's minimum prices for these products in one branch. */
    priceFloors: async (productIds: string[], branchId?: string): Promise<Record<string, PriceFloor[]>> => {
        const res = await apiClient.get<{ success: boolean; data: { floors: Record<string, PriceFloor[]> } }>(
            '/admin/inventory/price-floors',
            { params: { product_ids: productIds.join(','), branch_id: branchId } }
        );
        return res.data.data.floors;
    },

    /** Stock a global product in a branch (creates the branch_inventory row). */
    stockProduct: async (payload: BranchOverridePayload): Promise<InventoryItem> => {
        const res = await apiClient.post<InventoryUpdateWire>('/admin/inventory', payload);
        return res.data.data;
    },
};
