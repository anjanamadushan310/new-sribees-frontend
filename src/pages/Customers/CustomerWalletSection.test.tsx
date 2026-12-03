import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { customerWalletApi, type CustomerWallet } from '../../api/customerWallet.api';
import { renderPage } from '../../test/renderPage';
import CustomerWalletSection from './CustomerWalletSection';

vi.mock('../../api/customerWallet.api', async (importOriginal) => {
    const real = await importOriginal<typeof import('../../api/customerWallet.api')>();
    return { ...real, customerWalletApi: { get: vi.fn(), adjust: vi.fn() } };
});
const api = vi.mocked(customerWalletApi);
// Form validation is async; a busy CI box can take over a second.
const slow = { timeout: 5000 };

function wallet(overrides: Partial<CustomerWallet> = {}): CustomerWallet {
    return {
        balance: 1500,
        pending_cashback: 120,
        pending_items: [],
        transactions: [
            {
                transaction_id: 'tx-1',
                type: 'earned',
                reason: 'promo_credit',
                title: 'SriBees Bonus Cashback',
                amount: 1500,
                balance_after: 1500,
                order_id: null,
                order_number: null,
                created_at: '2026-12-03T05:12:59Z',
                adjustment: { category: 'promo_credit', note: 'YouTube cashback video', admin_name: 'Owner', notified: false },
            },
        ],
        total: 1,
        page: 1,
        page_size: 8,
        can_adjust: true,
        max_adjustment: 5000,
        categories: [],
        ...overrides,
    };
}

function show(closed = false) {
    renderPage(<CustomerWalletSection userId="u-1" customerName="Nipuni" customerNic="200173802255" closed={closed} />);
}

async function fillAndConfirm(amount: string, note: string) {
    fireEvent.change(screen.getByLabelText('Amount (Rs)'), { target: { value: amount } });
    fireEvent.change(screen.getByLabelText('Note (staff only)'), { target: { value: note } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
}

describe('customer wallet section', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        api.get.mockResolvedValue(wallet());
        api.adjust.mockResolvedValue({
            adjustment_id: 'a', transaction_id: 't', category: 'promo_credit',
            amount: 200, balance_after: 1700, push_sent: true, repeated: false,
        });
    });

    it('shows the balance, held cashback and the manual row tag', async () => {
        show();
        expect(await screen.findByText('SriBees Bonus Cashback')).toBeInTheDocument();
        expect(screen.getByTestId('wallet-balance')).toHaveTextContent('1,500.00');
        expect(screen.getByText('Promo')).toBeInTheDocument();
        expect(screen.getByLabelText('Adjustment note')).toBeInTheDocument();
    });

    it('hides Add and Deduct when the server says this admin cannot adjust', async () => {
        api.get.mockResolvedValue(wallet({ can_adjust: false }));
        show();
        await screen.findByText('SriBees Bonus Cashback');
        expect(screen.queryByText('Add money')).not.toBeInTheDocument();
        expect(screen.queryByText('Deduct')).not.toBeInTheDocument();
    });

    it('hides Add and Deduct for a closed account', async () => {
        show(true);
        await screen.findByText('SriBees Bonus Cashback');
        expect(screen.queryByText('Add money')).not.toBeInTheDocument();
    });

    it('needs an amount and a note, and refuses more than the limit', async () => {
        show();
        fireEvent.click(await screen.findByText('Add money'));
        fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
        expect(await screen.findByText('Enter an amount.', {}, slow)).toBeInTheDocument();
        expect(await screen.findByText('Write why.', {}, slow)).toBeInTheDocument();
        await fillAndConfirm('5000.01', 'Too much');
        expect(await screen.findByText(/Enter an amount from 0.01 up to/, {}, slow)).toBeInTheDocument();
        expect(api.adjust).not.toHaveBeenCalled();
    });

    it('confirms who and how much, then adds with one idempotency key', async () => {
        show();
        fireEvent.click(await screen.findByText('Add money'));
        await fillAndConfirm('200', 'Goodwill after a late order');
        expect(await screen.findByText('200173802255')).toBeInTheDocument();
        expect(screen.getByText('Nipuni')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Confirm and add' }));
        await waitFor(() => expect(api.adjust).toHaveBeenCalledOnce());
        const [userId, payload, key] = api.adjust.mock.calls[0];
        expect(userId).toBe('u-1');
        expect(payload).toEqual({ category: 'promo_credit', amount: 200, note: 'Goodwill after a late order', notify: true });
        expect(key).toMatch(/.{8,}/);
    });

    it('never lets a deduction go below the balance', async () => {
        api.get.mockResolvedValue(wallet({ balance: 300 }));
        show();
        fireEvent.click(await screen.findByText('Deduct'));
        await fillAndConfirm('300.01', 'Added by mistake');
        expect(await screen.findByText(/Enter an amount from 0.01 up to/, {}, slow)).toBeInTheDocument();
        expect(api.adjust).not.toHaveBeenCalled();
    });
});
