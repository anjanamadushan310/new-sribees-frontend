import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { partnersApi, type PartnerApplication } from '../../api/partners.api';
import { renderPage } from '../../test/renderPage';
import PartnerApplications from './PartnerApplications';

vi.mock('../../api/partners.api', () => ({
    partnersApi: { applications: vi.fn(), decideApplication: vi.fn() },
}));

const applicant: PartnerApplication = {
    id: 'application-1', userId: 'customer-1', date: '2026-11-29T10:00:00Z',
    email: 'applicant@example.com', name: 'Test Applicant', phone: null,
    note: null, status: 'pending',
};

beforeEach(() => vi.resetAllMocks());

it.each([
    ['Approve', 'approve', 'Approved'],
    ['Reject', 'reject', 'Rejected'],
] as const)('confirms %s, saves the decision, and refreshes the queue', async (action, decision, status) => {
    const reviewed = status === 'Approved' ? 'approved' : 'rejected';
    vi.mocked(partnersApi.applications).mockResolvedValueOnce([applicant]).mockResolvedValue([
        { ...applicant, status: reviewed, note: 'Reviewed' },
    ]);
    vi.mocked(partnersApi.decideApplication).mockResolvedValue(undefined);
    renderPage(<PartnerApplications />);

    fireEvent.click(await screen.findByRole('button', { name: action }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(applicant.name!)).toBeInTheDocument();
    expect(partnersApi.decideApplication).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText('Decision note (optional)'), {
        target: { value: ' Reviewed ' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: `${action} application` }));
    expect(await screen.findByText('No applications match this status.')).toBeVisible();
    expect(partnersApi.decideApplication).toHaveBeenCalledWith(applicant.id, { decision, note: 'Reviewed' });
    fireEvent.click(screen.getByRole('radio', { name: status }));
    const row = (await screen.findByText(applicant.email!)).closest('tr')!;
    expect(within(row).getByText(status)).toBeVisible();
    expect(within(row).queryByRole('button', { name: 'Approve' })).toBeNull();
});
