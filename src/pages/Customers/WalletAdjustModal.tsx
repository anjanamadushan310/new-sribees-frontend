/**
 * Add money to, or deduct it from, a customer's SRIBEES Wallet (super admin).
 *
 * Two steps: the form (category, amount, note, push), then a confirm step
 * that repeats who and how much, so a wrong customer or an extra zero is
 * caught before the money moves. The server enforces the same rules.
 */
import React, { useState } from 'react';
import { Alert, App, Checkbox, Descriptions, Form, Input, InputNumber, Modal, Radio, Space, Typography } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
    customerWalletApi,
    walletErrorMessage,
    type WalletAdjustmentCategory,
} from '../../api/customerWallet.api';

const { Text } = Typography;

export type AdjustDirection = 'add' | 'deduct';

const CATEGORY_OPTIONS: Record<AdjustDirection, { value: WalletAdjustmentCategory; label: string; hint: string }[]> = {
    add: [
        { value: 'promo_credit', label: 'Promo', hint: 'Customer sees “SriBees Bonus Cashback”' },
        { value: 'goodwill_credit', label: 'Goodwill', hint: 'Customer sees “SriBees Goodwill Credit”' },
        { value: 'correction_credit', label: 'Fix a mistake', hint: 'Customer sees “Wallet adjustment”' },
    ],
    deduct: [
        { value: 'correction_debit', label: 'Fix a mistake', hint: 'Customer sees “Wallet adjustment”' },
    ],
};

const lkr = (n: number) =>
    new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', maximumFractionDigits: 2 }).format(n ?? 0);

function newKey(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

interface Props {
    open: boolean;
    direction: AdjustDirection;
    userId: string;
    customerName: string;
    customerNic: string | null;
    balance: number;
    maxAmount: number;
    onClose: () => void;
}

interface FormValues {
    category: WalletAdjustmentCategory;
    amount: number;
    note: string;
    notify: boolean;
}

const WalletAdjustModal: React.FC<Props> = ({
    open, direction, userId, customerName, customerNic, balance, maxAmount, onClose,
}) => {
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const [form] = Form.useForm<FormValues>();
    const [step, setStep] = useState<'form' | 'confirm'>('form');
    const [values, setValues] = useState<FormValues | null>(null);
    // The section mounts this modal fresh each time it opens, so this is one
    // key per opened form: a retry of the same form never credits twice.
    const [idempotencyKey] = useState(newKey);
    const isAdd = direction === 'add';
    const limit = isAdd ? maxAmount : Math.min(maxAmount, balance);


    const mutation = useMutation({
        mutationFn: (v: FormValues) =>
            customerWalletApi.adjust(
                userId,
                { category: v.category, amount: v.amount, note: v.note.trim(), notify: isAdd && v.notify },
                idempotencyKey,
            ),
        onSuccess: (res) => {
            const what = isAdd ? `${lkr(res.amount)} added` : `${lkr(res.amount)} deducted`;
            if (isAdd && values?.notify && !res.push_sent) {
                message.warning(`${what}. New balance ${lkr(res.balance_after)}. The push could not be sent.`);
            } else {
                message.success(`${what}. New balance ${lkr(res.balance_after)}.`);
            }
            queryClient.invalidateQueries({ queryKey: ['customerWallet', userId] });
            onClose();
        },
        onError: (err) => {
            message.error(walletErrorMessage(err, 'The wallet was not changed.'));
            setStep('form');
        },
    });

    const handleOk = async () => {
        if (step === 'form') {
            let v: FormValues;
            try {
                v = await form.validateFields();
            } catch {
                return; // the form shows what is missing
            }
            setValues(v);
            setStep('confirm');
            return;
        }
        if (values) mutation.mutate(values);
    };

    const chosen = CATEGORY_OPTIONS[direction].find((c) => c.value === values?.category);

    return (
        <Modal
            open={open}
            title={isAdd ? 'Add money to wallet' : 'Deduct money from wallet'}
            okText={step === 'form' ? 'Next' : isAdd ? 'Confirm and add' : 'Confirm and deduct'}
            okButtonProps={{ danger: !isAdd && step === 'confirm' }}
            cancelText={step === 'form' ? 'Cancel' : 'Back'}
            onOk={handleOk}
            onCancel={() => (step === 'confirm' && !mutation.isPending ? setStep('form') : onClose())}
            confirmLoading={mutation.isPending}
            destroyOnHidden
            maskClosable={false}
        >
            <div style={{ display: step === 'form' ? 'block' : 'none' }}>
                <Form
                    form={form}
                    layout="vertical"
                    requiredMark
                    initialValues={{ category: CATEGORY_OPTIONS[direction][0].value, note: '', notify: true }}
                >
                    <Form.Item name="category" label="Reason type" rules={[{ required: true }]}>
                        <Radio.Group>
                            <Space direction="vertical">
                                {CATEGORY_OPTIONS[direction].map((c) => (
                                    <Radio key={c.value} value={c.value}>
                                        {c.label} <Text type="secondary" style={{ fontSize: 12 }}>· {c.hint}</Text>
                                    </Radio>
                                ))}
                            </Space>
                        </Radio.Group>
                    </Form.Item>
                    <Form.Item
                        name="amount"
                        label="Amount (Rs)"
                        extra={isAdd ? `At most ${lkr(maxAmount)} at a time.` : `At most ${lkr(limit)} (the wallet cannot go below zero).`}
                        rules={[
                            { required: true, message: 'Enter an amount.' },
                            {
                                validator: (_, v) =>
                                    v == null || (v > 0 && v <= limit)
                                        ? Promise.resolve()
                                        : Promise.reject(new Error(`Enter an amount from 0.01 up to ${lkr(limit)}.`)),
                            },
                        ]}
                    >
                        <InputNumber aria-label="Amount (Rs)" min={0.01} step={100} precision={2} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item
                        name="note"
                        label="Note (staff only)"
                        rules={[
                            { required: true, whitespace: true, message: 'Write why.' },
                            { min: 3, max: 300, message: 'Write 3 to 300 characters.' },
                        ]}
                    >
                        <Input.TextArea aria-label="Note (staff only)" rows={2} maxLength={300} showCount placeholder="e.g. YouTube cashback video" />
                    </Form.Item>
                    {isAdd && (
                        <Form.Item name="notify" valuePropName="checked" style={{ marginBottom: 0 }}>
                            <Checkbox>Send the customer a push notification</Checkbox>
                        </Form.Item>
                    )}
                </Form>
            </div>
            {step === 'confirm' && values && (
                <Space direction="vertical" style={{ width: '100%' }}>
                    <Alert
                        type={isAdd ? 'info' : 'warning'}
                        showIcon
                        message={isAdd ? 'This is real money the customer can spend.' : 'This takes money out of the customer’s wallet.'}
                    />
                    <Descriptions column={1} size="small" bordered>
                        <Descriptions.Item label="Customer">{customerName}</Descriptions.Item>
                        <Descriptions.Item label="NIC">{customerNic || '—'}</Descriptions.Item>
                        <Descriptions.Item label={isAdd ? 'Add' : 'Deduct'}>
                            <Text strong>{lkr(values.amount)}</Text>
                        </Descriptions.Item>
                        <Descriptions.Item label="New balance">
                            {lkr(isAdd ? balance + values.amount : balance - values.amount)}
                        </Descriptions.Item>
                        <Descriptions.Item label="Reason">{chosen?.label}</Descriptions.Item>
                        <Descriptions.Item label="Note">{values.note.trim()}</Descriptions.Item>
                        {isAdd && (
                            <Descriptions.Item label="Push">{values.notify ? 'Yes' : 'No'}</Descriptions.Item>
                        )}
                    </Descriptions>
                </Space>
            )}
        </Modal>
    );
};

export default WalletAdjustModal;
