/**
 * Admin customer wallet (/api/v1/admin/customers/{id}/wallet).
 *
 * Anyone who can open the customer can read it (same branch isolation as the
 * profile). Only a super admin can add or deduct money; the server enforces
 * that, the limit (Rs 5,000 by default) and "never below zero" (owner,
 * 2026-12-03). Every adjustment is booked in Sribees Finance as marketing.
 */
import apiClient from './client';

export type WalletAdjustmentCategory =
    | 'promo_credit'
    | 'goodwill_credit'
    | 'correction_credit'
    | 'correction_debit';

export interface WalletTransactionRow {
    transaction_id: string;
    type: 'earned' | 'spent' | 'refund' | string;
    reason: string | null;
    title: string;
    amount: number;
    balance_after: number | null;
    order_id: string | null;
    order_number: string | null;
    created_at: string | null;
    /** Only for manual adjustments: why, and who. Never shown to the customer. */
    adjustment: {
        category: WalletAdjustmentCategory;
        note: string;
        admin_name: string | null;
        notified: boolean;
    } | null;
}

export interface PendingCashbackItem {
    order_id: string;
    order_number: string | null;
    amount: number;
    stage: 'awaiting_delivery' | 'return_window' | 'return_in_progress' | string;
    available_at: string | null;
}

export interface CustomerWallet {
    balance: number;
    pending_cashback: number;
    pending_items: PendingCashbackItem[];
    transactions: WalletTransactionRow[];
    total: number;
    page: number;
    page_size: number;
    can_adjust: boolean;
    max_adjustment: number;
    categories: { key: WalletAdjustmentCategory; label: string; direction: 'add' | 'deduct' }[];
}

export interface WalletAdjustmentPayload {
    category: WalletAdjustmentCategory;
    amount: number;
    note: string;
    notify: boolean;
}

export interface WalletAdjustmentResult {
    adjustment_id: string;
    transaction_id: string;
    category: WalletAdjustmentCategory;
    amount: number;
    balance_after: number;
    push_sent: boolean;
    repeated: boolean;
}

/** The server's words for a refused request: {detail: {message}}, a string, or a 422 list. */
export function walletErrorMessage(err: unknown, fallback: string): string {
    const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
    if (typeof detail === 'string') return detail;
    if (detail && typeof detail === 'object' && 'message' in detail) {
        return String((detail as { message: unknown }).message);
    }
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
    return fallback;
}

export const customerWalletApi = {
    get: async (userId: string, page = 1, pageSize = 10): Promise<CustomerWallet> => {
        const res = await apiClient.get<{ success: boolean; data: CustomerWallet }>(
            `/admin/customers/${userId}/wallet`,
            { params: { page, page_size: pageSize } },
        );
        return res.data.data;
    },

    /**
     * ``idempotencyKey`` is made once per opened form, so a double click or a
     * retry after a timeout credits once.
     */
    adjust: async (
        userId: string,
        payload: WalletAdjustmentPayload,
        idempotencyKey: string,
    ): Promise<WalletAdjustmentResult> => {
        const res = await apiClient.post<{ success: boolean; data: WalletAdjustmentResult }>(
            `/admin/customers/${userId}/wallet/adjustments`,
            payload,
            { headers: { 'Idempotency-Key': idempotencyKey } },
        );
        return res.data.data;
    },
};
