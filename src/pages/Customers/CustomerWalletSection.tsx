/**
 * The customer's SRIBEES Wallet inside the profile drawer (owner, 2026-12-03).
 *
 * Everyone who can open the customer sees the balance, the cashback still on
 * hold and the history. Manual adjustments carry a small info icon with the
 * staff note and who made it. Only a super admin gets Add / Deduct; the
 * server decides that (``can_adjust``), not this screen.
 */
import React, { useState } from 'react';
import { Button, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { InfoCircleOutlined, MinusOutlined, PlusOutlined, WalletOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useQuery } from '@tanstack/react-query';
import { customerWalletApi, type WalletTransactionRow } from '../../api/customerWallet.api';
import { slt } from '../../utils/datetime';
import WalletAdjustModal, { type AdjustDirection } from './WalletAdjustModal';

const { Text, Title } = Typography;

const lkr = (n: number) =>
    new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', maximumFractionDigits: 2 }).format(n ?? 0);

const CATEGORY_LABEL: Record<string, string> = {
    promo_credit: 'Promo',
    goodwill_credit: 'Goodwill',
    correction_credit: 'Correction',
    correction_debit: 'Correction',
};

interface Props {
    userId: string;
    customerName: string;
    customerNic: string | null;
    /** A closed account cannot be adjusted (the server refuses it too). */
    closed: boolean;
}

const CustomerWalletSection: React.FC<Props> = ({ userId, customerName, customerNic, closed }) => {
    const [page, setPage] = useState(1);
    const [adjust, setAdjust] = useState<AdjustDirection | null>(null);
    const pageSize = 8;

    const { data, isLoading, isError } = useQuery({
        queryKey: ['customerWallet', userId, page],
        queryFn: () => customerWalletApi.get(userId, page, pageSize),
    });

    const columns: ColumnsType<WalletTransactionRow> = [
        {
            title: 'Date',
            key: 'created_at',
            width: 150,
            render: (_, r) => (r.created_at ? slt(r.created_at).format('MMM DD, YYYY h:mm A') : '—'),
        },
        {
            title: 'What',
            key: 'title',
            render: (_, r) => (
                <Space size={6} wrap>
                    <Text>{r.title}</Text>
                    {r.order_number && <Text type="secondary" style={{ fontSize: 12 }}>#{r.order_number}</Text>}
                    {r.adjustment && (
                        <>
                            <Tag color="purple" style={{ marginInlineEnd: 0 }}>
                                {CATEGORY_LABEL[r.adjustment.category] ?? 'Manual'}
                            </Tag>
                            <Tooltip
                                trigger={['hover', 'click']}
                                title={
                                    <div>
                                        <div>{r.adjustment.note}</div>
                                        <div style={{ opacity: 0.75, marginTop: 4 }}>
                                            By {r.adjustment.admin_name || 'staff'}
                                            {r.adjustment.notified ? ' · push sent' : ''}
                                        </div>
                                    </div>
                                }
                            >
                                <InfoCircleOutlined aria-label="Adjustment note" style={{ color: '#8c8c8c', cursor: 'pointer' }} />
                            </Tooltip>
                        </>
                    )}
                </Space>
            ),
        },
        {
            title: 'Amount',
            key: 'amount',
            align: 'right',
            width: 120,
            render: (_, r) => {
                const out = r.type === 'spent';
                return (
                    <Text strong style={{ color: out ? '#cf1322' : '#389e0d' }}>
                        {out ? '−' : '+'}{lkr(r.amount)}
                    </Text>
                );
            },
        },
        {
            title: 'Balance',
            key: 'balance_after',
            align: 'right',
            width: 120,
            render: (_, r) => (r.balance_after == null ? '—' : lkr(r.balance_after)),
        },
    ];

    return (
        <div
            style={{
                background: '#ffffff',
                padding: '18px 20px',
                borderRadius: 12,
                border: '1px solid #eaedf1',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
                <Space size={16} align="center" wrap>
                    <Title level={5} style={{ margin: 0 }}>
                        <WalletOutlined /> Wallet
                    </Title>
                    <span>
                        <Text type="secondary" style={{ fontSize: 12 }}>Balance </Text>
                        <Text strong style={{ fontSize: 16 }} data-testid="wallet-balance">{lkr(data?.balance ?? 0)}</Text>
                    </span>
                    <span>
                        <Text type="secondary" style={{ fontSize: 12 }}>Cashback on hold </Text>
                        <Tooltip title="Order cashback waits until delivery plus the return window, then moves into the balance.">
                            <Text strong style={{ color: '#d48806' }}>{lkr(data?.pending_cashback ?? 0)}</Text>
                        </Tooltip>
                    </span>
                </Space>
                {data?.can_adjust && !closed && (
                    <Space>
                        <Button size="small" icon={<PlusOutlined />} onClick={() => setAdjust('add')}>
                            Add money
                        </Button>
                        <Button
                            size="small"
                            danger
                            icon={<MinusOutlined />}
                            disabled={(data?.balance ?? 0) <= 0}
                            onClick={() => setAdjust('deduct')}
                        >
                            Deduct
                        </Button>
                    </Space>
                )}
            </div>
            {isError ? (
                <Text type="danger">Could not load the wallet.</Text>
            ) : (
                <Table<WalletTransactionRow>
                    rowKey="transaction_id"
                    size="small"
                    loading={isLoading}
                    columns={columns}
                    dataSource={data?.transactions ?? []}
                    locale={{ emptyText: 'No wallet activity yet' }}
                    pagination={{
                        current: page,
                        pageSize,
                        total: data?.total ?? 0,
                        onChange: setPage,
                        hideOnSinglePage: true,
                        showSizeChanger: false,
                    }}
                />
            )}
            {data?.can_adjust && adjust && (
                <WalletAdjustModal
                    open={!!adjust}
                    direction={adjust}
                    userId={userId}
                    customerName={customerName}
                    customerNic={customerNic}
                    balance={data.balance}
                    maxAmount={data.max_adjustment}
                    onClose={() => setAdjust(null)}
                />
            )}
        </div>
    );
};

export default CustomerWalletSection;
