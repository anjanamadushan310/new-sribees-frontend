/**
 * Admin Coupons API (/api/v1/admin/coupons) — Super Admin + Marketing Manager.
 * Responses are snake_case dicts. Dates are ISO strings.
 */
import apiClient from './client';

export type DiscountType = 'percentage' | 'fixed';
// 'invited': customers who joined with an invite code (a customer's or a Partner's).
export type TargetCustomerType = 'all' | 'specific' | 'tier' | 'invited';
export type CustomerTierOption = 'GOLD' | 'SILVER' | 'MEMBER' | 'INACTIVE';

/**
 * One customer on a "Specific Customers" coupon: a mobile number, an account,
 * or both. Customers picked from the search carry `user_id` -- the only way to
 * list a Google / Apple customer who has no number.
 */
export interface WhitelistedCustomer {
    user_id?: string | null;
    name: string;
    phone?: string | null;
    email?: string | null;
    /** SB-12345, sent back by the server for listed accounts. */
    customer_code?: string | null;
}

/** A type-ahead suggestion from /admin/coupons/customer-search. */
export interface CustomerSuggestion {
    user_id: string;
    name: string;
    phone: string | null;
    email: string | null;
    customer_code: string | null;
    /** 'google' | 'apple' | null (phone sign-up). */
    auth_provider: string | null;
    is_blocked: boolean;
}

export interface Coupon {
    coupon_id: string;
    code: string;
    /** Owning branch; null = network-wide (Super Admin only). */
    branch_id?: string | null;
    branch_name?: string | null;
    /** Convenience mirror of `branch_id === null`, sent by the server. */
    is_network_wide?: boolean;
    description: string | null;
    discount_type: DiscountType;
    discount_value: number;
    min_order_value: number;
    max_discount_amount?: number | null;
    usage_limit: number | null;
    used_count: number;
    /** Max redemptions per customer; null = unlimited. */
    per_user_limit: number | null;
    /** Listed in the mobile "Available Offers" feed (customers must collect it). */
    is_public: boolean;
    /** Shown in the app/web "special offers" popup on opening (public coupons only). */
    show_in_popup?: boolean;
    /** Higher first in the popup. */
    popup_priority?: number;
    valid_from: string;
    valid_until: string;
    is_active: boolean;
    created_at: string | null;

    // ---- Financial protection -------------------------------------------
    /** Max total discount this campaign may give away. null = uncapped. */
    budget_cap: number | null;
    /** Discount given so far. */
    budget_spent: number;
    /** budget_spent / budget_cap as a percentage; null when uncapped. */
    budget_used_percent: number | null;
    auto_stop_on_budget: boolean;
    /** Clearance lines count toward neither the discount nor the minimum order. */
    exclude_quick_sale: boolean;

    // ---- Eligibility & Targeting ------------------------------------------
    first_order_only: boolean;
    /** Members-only: redeemable from this loyalty level up; enforced at checkout. */
    min_tier_id: string | null;
    /** Issued to one named customer via Assign Promo; nobody else can redeem. */
    target_user_id: string | null;
    target_customer_type?: TargetCustomerType;
    customer_tier?: CustomerTierOption | null;
    whitelisted_customers?: WhitelistedCustomer[];
    /**
     * Push the customers it is for when it starts (once each). Public or
     * Specific Customers coupons only; the server refuses it otherwise.
     */
    notify_customers?: boolean;
    /** Customers the announcement push has reached so far. */
    notified_count?: number;
    /** Empty = the whole catalog. */
    category_ids: string[];
    product_ids: string[];

    // ---- Reporting --------------------------------------------------------
    /**
     * Derived server-side from the budget, the dates and is_active — NOT a
     * stored column, so it is never stale. 'depleted' (the campaign spent its
     * allowance) is deliberately distinct from 'inactive' (a person switched it
     * off): only the first one means "this worked, consider funding it again".
     */
    status: CouponStatus;
    /** Gross sales this code brought in, over non-cancelled orders. */
    revenue_generated: number;
    orders_count: number;
}

export type CouponStatus = 'active' | 'scheduled' | 'expired' | 'inactive' | 'depleted';

export interface CouponPayload {
    code: string;
    branch_id?: string | null;
    description?: string | null;
    discount_type: DiscountType;
    discount_value: number;
    min_order_value?: number;
    max_discount_amount?: number | null;
    usage_limit?: number | null;
    per_user_limit?: number | null;
    is_public?: boolean;
    show_in_popup?: boolean;
    popup_priority?: number;
    valid_from: string; // ISO
    valid_until: string; // ISO
    is_active?: boolean;

    budget_cap?: number | null;
    auto_stop_on_budget?: boolean;
    exclude_quick_sale?: boolean;
    first_order_only?: boolean;
    /** null opens a members-only coupon to everyone again. */
    min_tier_id?: string | null;

    target_customer_type?: TargetCustomerType;
    customer_tier?: CustomerTierOption | null;
    whitelisted_customers?: WhitelistedCustomer[];
    notify_customers?: boolean;

    /**
     * Catalog eligibility. Omit to leave unchanged on an update; send an empty
     * array to clear a restriction and widen the coupon back to everything.
     */
    category_ids?: string[];
    product_ids?: string[];
}

export interface CouponListParams {
    page?: number;
    limit?: number;
    search?: string;
    branch_id?: string;
    is_active?: boolean;
    /** Filter tab. Derived server-side; see Coupon.status. */
    status?: CouponStatus;
}

export interface CouponListResult {
    coupons: Coupon[];
    total: number;
    page: number;
    limit: number;
    total_pages: number;
}

interface CouponListWire {
    success: boolean;
    data: {
        coupons: Coupon[];
        pagination: { total: number; page: number; limit: number; total_pages: number };
    };
}

interface CouponMutationWire {
    success: boolean;
    data: Coupon;
    message: string;
}

export const couponsApi = {
    list: async (params?: CouponListParams): Promise<CouponListResult> => {
        const clean: Record<string, unknown> = {};
        if (params) {
            Object.entries(params).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== '') clean[k] = v;
            });
        }
        const res = await apiClient.get<CouponListWire>('/admin/coupons', { params: clean });
        return { coupons: res.data.data.coupons, ...res.data.data.pagination };
    },

    create: async (payload: CouponPayload): Promise<Coupon> => {
        const res = await apiClient.post<CouponMutationWire>('/admin/coupons', payload);
        return res.data.data;
    },

    update: async (id: string, payload: Partial<CouponPayload>): Promise<Coupon> => {
        const res = await apiClient.put<CouponMutationWire>(`/admin/coupons/${id}`, payload);
        return res.data.data;
    },

    /**
     * Customers matching what has been typed so far: the start of any word of
     * the name, the mobile number in any form, the email, the SB number or the
     * NIC (searched, never returned).
     */
    searchCustomers: async (q: string, signal?: AbortSignal): Promise<CustomerSuggestion[]> => {
        const res = await apiClient.get<{ success: boolean; data: { customers: CustomerSuggestion[] } }>(
            '/admin/coupons/customer-search',
            { params: { q, limit: 8 }, signal },
        );
        return res.data.data.customers;
    },

    /** Soft delete — deactivates the coupon on the server. */
    deactivate: async (id: string): Promise<void> => {
        await apiClient.delete(`/admin/coupons/${id}`);
    },

    /** Hard delete — permanently removes the coupon code from the database. */
    delete: async (id: string): Promise<void> => {
        await apiClient.delete(`/admin/coupons/${id}`, { params: { hard: true } });
    },
};
