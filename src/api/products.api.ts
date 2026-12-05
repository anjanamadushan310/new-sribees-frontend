/**
 * Admin Product API
 * Targets the admin catalog surface: /api/v1/admin/products
 * (global catalog — all products, active and inactive; no branch context).
 *
 * The backend's format_product() returns snake_case with a nested category
 * object and an images array of objects; the types below match that wire shape.
 */
import apiClient from './client';
import type { SourcingGroup } from './inventory.api';
import type { WeightOption } from './weightOptions.api';

/**
 * 30-day sales velocity for this branch. Thresholds live server-side
 * (sales_velocity_service) so the badge and the filter can never disagree.
 *
 * 'slow' is the one that matters: slow-moving stock that is also perishable is
 * money about to be thrown away, and Quick Sale is how a manager rescues it.
 */
/** How a branch keeps stock of a product (backend migration 100). */
export type StockMode = 'unit' | 'loose' | 'packed';

export type ProductMovement = 'fast' | 'steady' | 'slow' | 'none';

export type StockState = 'in' | 'low' | 'out';

export type PriceReviewLevel = 'daily' | 'weekly' | 'monthly' | 'long';

export const PRICE_REVIEW_LEVELS: { value: PriceReviewLevel; label: string }[] = [
    { value: 'daily', label: 'Daily — vegetables, fruit, fish, meat' },
    { value: 'weekly', label: 'Weekly — rice, sugar, dhal, oil' },
    { value: 'monthly', label: 'Monthly — packaged goods' },
    { value: 'long', label: 'Long — barcoded, price rarely moves' },
];

export interface ProductImage {
    image_id: string;
    image_url: string;
    alt_text?: string | null;
    is_primary: boolean;
    sort_order: number;
}

export interface ProductCategoryRef {
    category_id: string;
    name: string;
    slug: string;
    image_url?: string | null;
}

export interface BranchProductReport {
    base_price: number;
    mrp: number;
    sale_price: number;
    discount_amount: number;
    sold_quantity: number;
    batches: {
        batch_id: string;
        label: string;
        expires_on: string | null;
        remaining: number;
        quantity_received: number;
    }[];
}

// Product as returned by the admin list/detail endpoints.
export interface AdminProduct {
    product_id: string;
    /**
     * English copy. Customer apps fall back to these whenever the requested
     * language has no translation, so they are always populated.
     */
    name: string;
    brand?: string | null;
    sub_brand?: string | null;
    slug: string;
    description?: string | null;
    short_description?: string | null;
    /**
     * Per-language translations, returned raw by the admin detail endpoint so
     * every language is editable on one form. null = not translated yet.
     */
    name_si?: string | null;
    name_ta?: string | null;
    description_si?: string | null;
    description_ta?: string | null;
    short_description_si?: string | null;
    short_description_ta?: string | null;
    /** Sinhala/Tamil/Singlish alternate names, common misspellings — search only, never displayed. */
    search_keywords?: string | null;
    sku?: string | null;
    /**
     * The price this viewer should see. For a branch-scoped admin the server
     * has already resolved it to the branch's own price; for a Super Admin it
     * is the global catalog template value.
     */
    price: number;
    /**
     * This branch's own price, or null when the branch has set no override
     * (and null always, for an unscoped viewer who has no branch context).
     * Kept separate from `price` so the table can label the column honestly.
     */
    branch_price?: number | null;
    /** The global catalog price, whatever the viewer's scope. */
    global_price?: number | null;
    compare_at_price?: number | null;
    stock_quantity: number;
    sourcing_group?: SourcingGroup | null;
    reserved_quantity?: number;
    available_quantity?: number;
    /** Present in the Super Admin catalog when a branch is explicitly selected. */
    inventory_report?: BranchProductReport;
    stock_grams?: number | null;
    discount_price?: number | null;
    weight?: number | null;
    weight_unit?: string | null;
    delivery_fee_per_kg?: number | null;
    display_size?: string | null;
    display_size_unit?: string | null;
    is_active: boolean;
    is_featured: boolean;
    /** Short shelf life — the stock Quick Sale exists to clear before it spoils. */
    is_perishable?: boolean;
    /**
     * Whether customers may return it after delivery. Copied onto each order
     * at checkout, so changing it only affects orders placed afterwards.
     */
    is_returnable?: boolean;
    /** How often the price is re-checked (Sribees Price app tabs); long by default. */
    price_review_level?: PriceReviewLevel;
    /** Bought by weight: the customer picks one of `weight_options`. */
    sold_by_weight?: boolean;
    /** How branch stock is kept: unit, loose (grams) or packed (packs per weight). */
    stock_mode?: StockMode;
    /** Present on the single-product read of a sold-by-weight product. */
    weight_options?: WeightOption[];

    // ---- Branch operations. Present only for a branch-scoped viewer; a Super
    // Admin is looking at the global catalog and has no single branch's shelf
    // to report on. ------------------------------------------------------
    /** Units DELIVERED from this branch in the last 30 days. */
    units_sold_30d?: number;
    movement?: ProductMovement;
    stock_state?: StockState;
    /** Already discounted in this branch's Quick Sale feed. */
    is_on_quick_sale?: boolean;
    /**
     * Resolved cashback % a customer actually earns on this product right
     * now (branch override -> this product's own rate -> platform default).
     * Never null — use `global_cashback_percentage` to edit the raw override.
     */
    cashback_percentage?: number | null;
    /**
     * This product's own cashback % override, unresolved. null = no override
     * set, inherits the platform default rate. A branch's Marketing Manager
     * can still override this per branch from Quick Sale.
     */
    global_cashback_percentage?: number | null;
    /**
     * Admin detail only: the product's default referral commission %, or null
     * when none is set (the product then earns 0 unless a branch sets one).
     * Saved through referralCommissionApi.setProductRate, not update().
     */
    referral_commission_percentage?: number | null;
    category_id: string | null;
    subcategory_id: string | null;
    extra_category_ids?: string[];
    category: ProductCategoryRef | null;
    subcategory: ProductCategoryRef | null;
    images: ProductImage[];
    created_at?: string | null;
    updated_at?: string | null;
}

// Create/update payload — matches ProductCreate / ProductUpdate on the backend
export interface ProductPayload {
    name: string;
    brand?: string | null;
    sub_brand?: string | null;
    slug: string;
    description?: string | null;
    short_description?: string | null;
    // Send null (not "") to clear a translation, so the backend treats it as
    // absent and customers fall back to the English copy.
    name_si?: string | null;
    name_ta?: string | null;
    description_si?: string | null;
    description_ta?: string | null;
    short_description_si?: string | null;
    short_description_ta?: string | null;
    search_keywords?: string | null;
    sku?: string | null;
    price?: number | null;
    compare_at_price?: number | null;
    cost_price?: number | null;
    /** This product's own cashback % override. null clears it back to the platform rate. */
    cashback_percentage?: number | null;
    category_id?: string | null;
    // Must be a child of category_id — the backend rejects a mismatched pair.
    subcategory_id?: string | null;
    extra_category_ids?: string[];
    low_stock_threshold?: number;
    weight?: number | null;
    weight_unit?: string | null;
    delivery_fee_per_kg?: number | null;
    display_size?: string | null;
    display_size_unit?: string | null;
    is_active?: boolean;
    is_featured?: boolean;
    is_perishable?: boolean;
    is_returnable?: boolean;
    price_review_level?: PriceReviewLevel;
    sold_by_weight?: boolean;
    stock_mode?: StockMode;
    images?: ImageLinkPayload[];
}

export interface ProductListParams {
    page?: number;
    limit?: number;
    search?: string;
    brand?: string;
    sub_brand?: string;
    branch_id?: string;
    sourcing_group?: 'store' | 'external';
    category_id?: string;
    subcategory_id?: string;
    is_active?: boolean;
    sort_by?: 'created_at' | 'price' | 'name' | 'view_count' | 'units_sold_30d';
    sort_order?: 'asc' | 'desc';
    movement?: ProductMovement;
    stock_state?: StockState | 'low_or_out';
    on_quick_sale?: boolean;
    perishable_only?: boolean;
    price_review_level?: PriceReviewLevel;
}

export interface ProductListResult {
    products: AdminProduct[];
    total: number;
    page: number;
    limit: number;
    total_pages: number;
}

interface ProductListWire {
    success: boolean;
    data: {
        products: AdminProduct[];
        pagination: { total: number; page: number; limit: number; total_pages: number };
    };
}

interface ProductDetailWire {
    success: boolean;
    data: AdminProduct;
}

export interface ImageLinkPayload {
    image_url: string;
    alt_text?: string | null;
    is_primary?: boolean;
    sort_order?: number;
}

export interface KeywordSuggestion {
    keywords: string;
    /** Served from the server's cache: cost nothing, used no allowance. */
    cached: boolean;
    remainingToday: number;
}

export const productsApi = {
    list: async (params?: ProductListParams): Promise<ProductListResult> => {
        // Drop empty values so we don't send blank query params.
        const clean: Record<string, unknown> = {};
        if (params) {
            Object.entries(params).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== '') clean[k] = v;
            });
        }
        const res = await apiClient.get<ProductListWire>('/admin/products', { params: clean });
        return {
            products: res.data.data.products,
            ...res.data.data.pagination,
        };
    },

    getById: async (id: string): Promise<AdminProduct> => {
        const res = await apiClient.get<ProductDetailWire>(`/admin/products/${id}`);
        return res.data.data;
    },

    create: async (payload: ProductPayload): Promise<AdminProduct> => {
        const res = await apiClient.post<ProductDetailWire>('/admin/products', payload);
        return res.data.data;
    },

    update: async (id: string, payload: Partial<ProductPayload>): Promise<AdminProduct> => {
        const res = await apiClient.put<ProductDetailWire>(`/admin/products/${id}`, payload);
        return res.data.data;
    },

    remove: async (id: string): Promise<void> => {
        await apiClient.delete(`/admin/products/${id}`);
    },

    /**
     * AI-assisted search keyword suggestions (Sinhala/Tamil/Singlish/
     * Tamilish). Takes draft form fields directly, so it works before the
     * product is saved too. The server caps these per day and answers a
     * repeat of the same product from cache for free; a 429 means today's
     * allowance is spent.
     */
    suggestKeywords: async (payload: {
        name: string;
        description?: string | null;
        short_description?: string | null;
        category?: string | null;
    }): Promise<KeywordSuggestion> => {
        const res = await apiClient.post<{
            data: { suggested_keywords: string; cached: boolean; remaining_today: number };
        }>('/admin/products/suggest-keywords', payload, { timeout: 45000 });
        const d = res.data.data;
        return {
            keywords: d.suggested_keywords,
            cached: d.cached,
            remainingToday: d.remaining_today,
        };
    },

    /** Generate a guaranteed unique SKU based on name and category_id. */
    suggestSku: async (payload: {
        name?: string | null;
        category_id?: string | null;
    }): Promise<string> => {
        const res = await apiClient.post<{ success: boolean; data: { sku: string } }>(
            '/admin/products/suggest-sku',
            payload
        );
        return res.data.data.sku;
    },

    // --- Images -------------------------------------------------------------

    /** Upload a raw file to storage; returns the hosted URL (not yet linked). */
    uploadImage: async (file: File): Promise<string> => {
        const formData = new FormData();
        formData.append('file', file);
        const res = await apiClient.post<{ success: boolean; data: { image_url: string } }>(
            '/admin/products/upload-image',
            formData,
            { headers: { 'Content-Type': 'multipart/form-data' } }
        );
        return res.data.data.image_url;
    },

    /** Link an uploaded image URL to a product. */
    linkImage: async (productId: string, payload: ImageLinkPayload): Promise<ProductImage> => {
        const res = await apiClient.post<{ success: boolean; data: ProductImage }>(
            `/admin/products/${productId}/images`,
            payload
        );
        return res.data.data;
    },

    /** Detach an image from a product. */
    removeImage: async (productId: string, imageId: string): Promise<void> => {
        await apiClient.delete(`/admin/products/${productId}/images/${imageId}`);
    },

    /** Persist a primary-thumbnail change for an already-linked image. */
    setPrimaryImage: async (productId: string, imageId: string): Promise<ProductImage> => {
        const res = await apiClient.patch<{ success: boolean; data: ProductImage }>(
            `/admin/products/${productId}/images/${imageId}/primary`
        );
        return res.data.data;
    },
};
