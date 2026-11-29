import { useState } from 'react';
import { Alert, App, Button, Card, Input, Modal, Segmented, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { partnersApi, type PartnerApplication, type PartnerApplicationDecision } from '../../api/partners.api';
import { slt } from '../../utils/datetime';

const APPLICATIONS_KEY = ['admin', 'partners', 'applications'] as const;
const STATUS = {
    pending: { color: 'gold', label: 'Pending' },
    approved: { color: 'green', label: 'Approved' },
    rejected: { color: 'red', label: 'Rejected' },
} as const;

type Review = { application: PartnerApplication; decision: PartnerApplicationDecision['decision'] };

export default function PartnerApplications() {
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const [filter, setFilter] = useState<PartnerApplication['status'] | 'all'>('pending');
    const [review, setReview] = useState<Review>();
    const [note, setNote] = useState('');
    const applications = useQuery({ queryKey: APPLICATIONS_KEY, queryFn: partnersApi.applications });
    const decision = useMutation({
        mutationFn: ({ id, payload }: { id: string; payload: PartnerApplicationDecision }) =>
            partnersApi.decideApplication(id, payload),
        onSuccess: (_, { payload }) => {
            message.success(payload.decision === 'approve' ? 'Application approved.' : 'Application rejected.');
            setReview(undefined);
            void queryClient.invalidateQueries({ queryKey: ['admin', 'partners'] });
        },
        onError: (error) => {
            const detail = isAxiosError(error) ? error.response?.data?.detail : undefined;
            message.error(typeof detail === 'string' ? detail : 'Could not save the decision. Try again.');
            if (isAxiosError(error) && error.response?.status === 409) {
                setReview(undefined);
                void queryClient.invalidateQueries({ queryKey: APPLICATIONS_KEY });
            }
        },
    });

    function startReview(application: PartnerApplication, action: Review['decision']) {
        setNote('');
        setReview({ application, decision: action });
    }

    const columns: ColumnsType<PartnerApplication> = [
        { title: 'Applicant', dataIndex: 'name', render: (name) => name || '—' },
        { title: 'Email', dataIndex: 'email', render: (email) => email || '—' },
        { title: 'Phone', dataIndex: 'phone', render: (phone) => phone || '—' },
        { title: 'Submitted', dataIndex: 'date', render: (date) => slt(date).format('DD MMM YYYY, h:mm A') },
        { title: 'Status', dataIndex: 'status', render: (status: PartnerApplication['status']) => (
            <Tag color={STATUS[status].color}>{STATUS[status].label}</Tag>
        ) },
        { title: 'Decision note', dataIndex: 'note', render: (value) => value || '—' },
        {
            title: 'Actions',
            key: 'actions',
            render: (_, row) => row.status === 'pending' && (
                <Space>
                    <Button size="small" type="primary" onClick={() => startReview(row, 'approve')}>Approve</Button>
                    <Button size="small" danger onClick={() => startReview(row, 'reject')}>Reject</Button>
                </Space>
            ),
        },
    ];

    const rows = (applications.data ?? []).filter((row) => filter === 'all' || row.status === filter);
    const approving = review?.decision === 'approve';
    return (
        <Card>
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                <Segmented<PartnerApplication['status'] | 'all'>
                    aria-label="Application status"
                    options={[
                        { value: 'pending', label: STATUS.pending.label },
                        { value: 'approved', label: STATUS.approved.label },
                        { value: 'rejected', label: STATUS.rejected.label },
                        { value: 'all', label: 'All' },
                    ]}
                    value={filter}
                    onChange={setFilter}
                />
                {applications.isError && (
                    <Alert type="error" showIcon title="Could not load Partner applications."
                        action={<Button size="small" onClick={() => void applications.refetch()}>Retry</Button>} />
                )}
                <Table rowKey="id" columns={columns} dataSource={rows} loading={applications.isFetching}
                    scroll={{ x: 'max-content' }}
                    pagination={{ pageSize: 10 }}
                    locale={{ emptyText: applications.isError ? 'Applications unavailable.' : 'No applications match this status.' }}
                />
            </Space>
            <Modal
                title={approving ? 'Approve Partner application' : 'Reject Partner application'}
                open={Boolean(review)}
                okText={approving ? 'Approve application' : 'Reject application'}
                okButtonProps={{ danger: !approving, disabled: decision.isPending }}
                confirmLoading={decision.isPending}
                cancelButtonProps={{ disabled: decision.isPending }}
                closable={!decision.isPending}
                maskClosable={!decision.isPending}
                keyboard={!decision.isPending}
                onCancel={() => setReview(undefined)}
                onOk={() => {
                    if (!review || decision.isPending) return;
                    decision.mutate({
                        id: review.application.id,
                        payload: { decision: review.decision, ...(note.trim() ? { note: note.trim() } : {}) },
                    });
                }}
            >
                {review && (
                    <>
                        <p><strong>{review.application.name || review.application.email}</strong></p>
                        <p>{approving
                            ? 'The applicant can sign in using the email and password they submitted.'
                            : 'This application will be marked as rejected.'}</p>
                        <label htmlFor="partner-decision-note">Decision note (optional)</label>
                        <Input.TextArea id="partner-decision-note" rows={3} maxLength={500}
                            value={note} onChange={(event) => setNote(event.target.value)} disabled={decision.isPending} />
                    </>
                )}
            </Modal>
        </Card>
    );
}
