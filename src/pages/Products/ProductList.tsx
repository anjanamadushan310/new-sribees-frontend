/**
 * Product List (Admin Module 7.2)
 * Global-catalog product table with search, category filter, velocity analysis, and row actions.
 * Data layer is TanStack Query against /api/v1/admin/products.
 * Redesigned to executive modern SaaS standard (Shopify / Stripe aesthetics).
 */
import React, { useState, useMemo } from 'react';
import {
    Table,
    Button,
    Select,
    Space,
    Tag,
    Image,
    Input,
    Popconfirm,
    App,
    Checkbox,
    Tooltip,
    Row,
    Col,
    Popover,
    Typography,
} from 'antd';
import {
    PlusOutlined,
    DownloadOutlined,
    EditOutlined,
    DeleteOutlined,
    EyeOutlined,
    PictureOutlined,
    ThunderboltOutlined,
    ReloadOutlined,
    ShoppingOutlined,
    CheckCircleOutlined,
    AlertOutlined,
    FireOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { productsApi, PRICE_REVIEW_LEVELS } from '../../api/products.api';
import type { AdminProduct, ProductMovement, StockState, PriceReviewLevel, ProductListParams } from '../../api/products.api';
import { branchesApi } from '../../api/branches.api';
import { CATALOG_SOURCING_LABELS } from '../../api/inventory.api';
import { categoriesApi } from '../../api/categories.api';
import { usePermissions } from '../../hooks/usePermissions';
import { useAuthStore } from '../../store/authStore';
import { AdminRole } from '../../types/admin.types';
import { DebouncedSearchInput } from '../../components/common/DebouncedSearchInput';
import { downloadCatalogWorkbook } from './catalogExport';

const formatLKR = (value: number): string =>
    new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR' }).format(value ?? 0);

const primaryImage = (p: AdminProduct): string | undefined =>
    (p.images?.find((img) => img.is_primary) ?? p.images?.[0])?.image_url;

/**
 * What to show in the price column.
 * Price moved from the global catalog to per-branch inventory, so a product
 * added after that change carries no `price` on its catalog row at all.
 */
const displayPrice = (p: AdminProduct): number => p.branch_price ?? p.price ?? 0;

/** Sales velocity badges configuration */
const MOVEMENT_META: Record<ProductMovement, { label: string; color: string; bg: string; hint: string }> = {
    fast: { label: '🚀 Fast-Moving', color: '#059669', bg: '#ecfdf5', hint: 'High customer demand over the last 30 days' },
    steady: { label: '● Steady', color: '#2563eb', bg: '#eff6ff', hint: 'Selling at a healthy, consistent pace' },
    slow: {
        label: '❄️ Slow-Moving',
        color: '#d97706',
        bg: '#fffbeb',
        hint: 'Barely moving. If also perishable, consider a Quick Sale deal.',
    },
    none: { label: 'No Sales', color: '#dc2626', bg: '#fef2f2', hint: 'No units sold in the last 30 days' },
};

const STOCK_META: Record<StockState, { color: string; bg: string; label: (q: number) => string }> = {
    in: { color: '#059669', bg: '#ecfdf5', label: (q) => `In Stock (${q})` },
    low: { color: '#d97706', bg: '#fffbeb', label: (q) => `Low Stock (${q})` },
    out: { color: '#dc2626', bg: '#fef2f2', label: () => 'Out of Stock (0)' },
};

type StockFilter = StockState | 'low_or_out';
type SalesSort = 'asc' | 'desc';

const productListStyles = `
.product-page-container {
    padding-bottom: 32px;
}
.product-header-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 16px;
    margin-bottom: 24px;
}
.product-header-titles h2 {
    margin: 0;
    font-weight: 800;
    font-size: 26px;
    color: #0f172a;
    letter-spacing: -0.02em;
}
.product-header-sub {
    font-size: 13.5px;
    color: #64748b;
    margin-top: 4px;
    font-weight: 500;
}
.product-kpi-card {
    background: #ffffff;
    border-radius: 18px;
    padding: 16px 20px;
    border: 1px solid #ECEAF0;
    box-shadow: 0 2px 12px rgba(15, 23, 42, 0.03);
    transition: all 0.2s ease;
    display: flex;
    align-items: center;
    gap: 16px;
}
.product-kpi-card:hover {
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.06);
    transform: translateY(-1px);
}
.product-kpi-icon {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}
.product-kpi-value {
    font-size: 22px;
    font-weight: 800;
    color: #0f172a;
    line-height: 1.2;
}
.product-kpi-label {
    font-size: 12px;
    font-weight: 600;
    color: #64748b;
    margin-top: 2px;
}
.product-table-card {
    background: #ffffff;
    border-radius: 20px;
    border: 1px solid #ECEAF0;
    box-shadow: 0 4px 24px rgba(15, 23, 42, 0.04);
    overflow: hidden;
}
.product-filter-bar {
    padding: 20px 24px;
    border-bottom: 1px solid #F1F5F9;
    background: #ffffff;
}
.product-table-custom .ant-table-thead > tr > th {
    background: #f8fafc !important;
    color: #475569 !important;
    font-size: 11.5px !important;
    font-weight: 700 !important;
    text-transform: uppercase !important;
    letter-spacing: 0.05em !important;
    border-bottom: 1px solid #e2e8f0 !important;
    padding: 14px 16px !important;
}
.product-table-custom .ant-table-tbody > tr > td {
    padding: 14px 16px !important;
    border-bottom: 1px solid #f1f5f9 !important;
    vertical-align: middle !important;
}
.product-table-custom .ant-table-tbody > tr:hover > td {
    background: #fcfdfe !important;
}
.product-name-link {
    font-weight: 700;
    font-size: 14px;
    color: #0f172a;
    transition: color 0.15s ease;
    display: block;
    line-height: 1.35;
}
.product-name-link:hover {
    color: #D81B60;
}
.product-sku-pill {
    display: inline-block;
    font-family: monospace;
    font-size: 11px;
    color: #64748b;
    background: #f1f5f9;
    padding: 2px 6px;
    border-radius: 6px;
    font-weight: 600;
    margin-top: 3px;
}
.product-thumb-container {
    width: 48px;
    height: 48px;
    border-radius: 10px;
    overflow: hidden;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 1px 4px rgba(0,0,0,0.04);
    flex-shrink: 0;
}
.product-stock-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 10px;
    border-radius: 20px;
    font-size: 12px;
    font-weight: 700;
}
.product-price-main {
    font-weight: 800;
    font-size: 14.5px;
    color: #0f172a;
}
.product-price-strike {
    font-size: 11.5px;
    color: #94a3b8;
    text-decoration: line-through;
    font-weight: 500;
    margin-top: 1px;
}
.product-action-btn {
    border-radius: 8px;
    font-weight: 600;
    font-size: 12.5px;
    padding: 4px 10px;
}
`;

const ProductList: React.FC = () => {
    const navigate = useNavigate();
    const { message } = App.useApp();
    const queryClient = useQueryClient();

    const { canCreate, canUpdate, canDelete } = usePermissions();
    const role = useAuthStore((state) => state.user?.role);
    const branchId = useAuthStore((state) => state.user?.branch_id);
    const isBranchScoped =
        role !== undefined &&
        role !== AdminRole.SUPER_ADMIN &&
        (role !== AdminRole.CUSTOMER_SUPPORT || Boolean(branchId));

    const canAddProduct = canCreate('products');
    const canEditProduct = canUpdate('products');
    const canDeleteProduct = canDelete('products');

    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [search, setSearch] = useState('');
    const [brand, setBrand] = useState('');
    const [subBrand, setSubBrand] = useState('');
    const isSuperAdmin = role === AdminRole.SUPER_ADMIN;
    const [reportBranchId, setReportBranchId] = useState<string>();
    const [sourcingGroup, setSourcingGroup] = useState<ProductListParams['sourcing_group']>();
    const { data: branches = [], isError: branchesUnavailable } = useQuery({
        queryKey: ['admin', 'branches'],
        queryFn: branchesApi.list,
        enabled: isSuperAdmin,
    });
    const reportBranch = branches.find((branch) => branch.branch_id === reportBranchId);
    const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
    const [subcategoryId, setSubcategoryId] = useState<string | undefined>(undefined);
    const [isActive, setIsActive] = useState<boolean | undefined>(undefined);
    const [priceReviewLevel, setPriceReviewLevel] = useState<PriceReviewLevel | undefined>(undefined);
    const [stockFilter, setStockFilter] = useState<StockFilter>();
    const [movement, setMovement] = useState<ProductMovement>();
    const [salesSort, setSalesSort] = useState<SalesSort>();
    const [quickSale, setQuickSale] = useState(false);
    const [perishable, setPerishable] = useState(false);

    // Category options for filter
    const { data: categories = [] } = useQuery({
        queryKey: ['admin', 'categories'],
        queryFn: categoriesApi.list,
    });

    const rootCategories = useMemo(
        () => categories.filter((c) => !c.parent_category_id),
        [categories]
    );

    const subcategories = useMemo(
        () => (categoryId ? categories.filter((c) => c.parent_category_id === categoryId) : []),
        [categories, categoryId]
    );

    const filters: ProductListParams = {
        search: search || undefined,
        brand: isSuperAdmin ? brand.trim() || undefined : undefined,
        sub_brand: isSuperAdmin ? subBrand.trim() || undefined : undefined,
        branch_id: isSuperAdmin ? reportBranchId : undefined,
        sourcing_group: isSuperAdmin && reportBranchId ? sourcingGroup : undefined,
        category_id: categoryId,
        subcategory_id: subcategoryId,
        is_active: isActive,
        price_review_level: priceReviewLevel,
        stock_state: stockFilter,
        movement,
        sort_by: salesSort ? 'units_sold_30d' : undefined,
        sort_order: salesSort,
        on_quick_sale: quickSale || undefined,
        perishable_only: perishable || undefined,
    };
    const listParams = { ...filters, page, limit: pageSize };
    const { data, isLoading, isFetching, isError } = useQuery({
        queryKey: ['admin', 'products', listParams],
        queryFn: () => productsApi.list(listParams),
    });

    const exportCatalog = useMutation({
        mutationFn: (params: ProductListParams) => downloadCatalogWorkbook(params, reportBranch?.name),
        onSuccess: (count) => message.success(count
            ? `Exported ${count} products. Open the workbook in Google Sheets.`
            : 'No matching products to export.'),
        onError: () => message.error('Could not export the catalog. Refresh the list and try again.'),
    });

    const deleteMutation = useMutation({
        mutationFn: (id: string) => productsApi.remove(id),
        onSuccess: () => {
            message.success('Product deleted.');
            queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
        },
        onError: (err: unknown) => {
            const apiErr = err as { response?: { data?: { detail?: string } } };
            message.error(apiErr.response?.data?.detail || 'Failed to delete product.');
        },
    });

    // KPI Metrics derived from current results
    const totalCount = data?.total ?? 0;
    const activeCount = useMemo(
        () => (data?.products ?? []).filter((p) => p.is_active).length,
        [data?.products]
    );
    const stockAlertCount = useMemo(
        () => (data?.products ?? []).filter((p) => p.stock_quantity <= 0 || p.stock_state === 'low' || p.stock_state === 'out').length,
        [data?.products]
    );
    const dealsCount = useMemo(
        () => (data?.products ?? []).filter((p) => p.is_on_quick_sale).length,
        [data?.products]
    );

    const hasActiveFilters = Boolean(
        search || filters.brand || filters.sub_brand || filters.branch_id || categoryId || subcategoryId || priceReviewLevel !== undefined || isActive !== undefined || stockFilter || movement || salesSort || quickSale || perishable
    );

    const handleResetFilters = () => {
        setPage(1);
        setSearch('');
        setBrand('');
        setSubBrand('');
        setReportBranchId(undefined);
        setSourcingGroup(undefined);
        setCategoryId(undefined);
        setSubcategoryId(undefined);
        setPriceReviewLevel(undefined);
        setIsActive(undefined);
        setStockFilter(undefined);
        setMovement(undefined);
        setSalesSort(undefined);
        setQuickSale(false);
        setPerishable(false);
    };

    const columns: ColumnsType<AdminProduct> = [
        {
            title: 'Product',
            key: 'product_info',
            width: 280,
            render: (_, record) => {
                const url = primaryImage(record);
                return (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div className="product-thumb-container">
                            {url ? (
                                <Image
                                    src={url}
                                    width={48}
                                    height={48}
                                    style={{ objectFit: 'cover', borderRadius: 8 }}
                                    preview={{ mask: null }}
                                />
                            ) : (
                                <PictureOutlined style={{ fontSize: 20, color: '#94a3b8' }} />
                            )}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                            <a
                                className="product-name-link"
                                onClick={() => navigate(`/products/${record.product_id}/edit`)}
                                title={record.name}
                            >
                                {record.name}
                            </a>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                {(record.brand || record.sub_brand) && (
                                    <div>{[record.brand, record.sub_brand].filter(Boolean).join(' / ')}</div>
                                )}
                                {record.sku ? (
                                    <span className="product-sku-pill">{record.sku}</span>
                                ) : (
                                    <span style={{ fontSize: 11, color: '#cbd5e1' }}>No SKU</span>
                                )}
                            </div>
                            {reportBranchId && (
                                <Typography.Text copyable style={{ fontSize: 11, overflowWrap: 'anywhere' }}>
                                    {record.product_id}
                                </Typography.Text>
                            )}
                        </div>
                    </div>
                );
            },
        },
        {
            title: 'Category',
            key: 'category',
            width: 170,
            render: (_, record) =>
                record.category ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <Tag
                            color="blue"
                            style={{
                                borderRadius: 8,
                                fontWeight: 600,
                                margin: 0,
                                background: '#eff6ff',
                                color: '#1d4ed8',
                                border: '1px solid #bfdbfe',
                                alignSelf: 'flex-start',
                            }}
                        >
                            {record.category.name}
                        </Tag>
                        {record.subcategory && (
                            <Tag
                                color="purple"
                                style={{
                                    borderRadius: 8,
                                    fontWeight: 500,
                                    margin: 0,
                                    background: '#faf5ff',
                                    color: '#7e22ce',
                                    border: '1px solid #e9d5ff',
                                    fontSize: 11,
                                    alignSelf: 'flex-start',
                                }}
                            >
                                {record.subcategory.name}
                            </Tag>
                        )}
                    </div>
                ) : (
                    <span style={{ color: '#94a3b8', fontSize: 12 }}>Uncategorized</span>
                ),
        },
        {
            title: 'Weight / Size',
            key: 'weight',
            width: 130,
            render: (_, record: AdminProduct) => {
                if (record.weight !== null && record.weight !== undefined) {
                    const unit = record.weight_unit || 'kg';
                    return (
                        <span
                            style={{
                                background: '#f0fdfa',
                                color: '#0f766e',
                                border: '1px solid #ccfbf1',
                                padding: '3px 8px',
                                borderRadius: 8,
                                fontWeight: 600,
                                fontSize: 12,
                            }}
                        >
                            {record.weight} {unit}
                        </span>
                    );
                }
                return <span style={{ color: '#cbd5e1' }}>—</span>;
            },
        },
        {
            title: isBranchScoped || reportBranchId ? 'Stock on Hand' : 'Stock Across Branches',
            key: 'stock',
            width: 145,
            render: (_: unknown, record: AdminProduct) => {
                if (!record.stock_state) return '—';
                const meta = STOCK_META[record.stock_state];
                return (
                    <div
                        className="product-stock-badge"
                        style={{ background: meta.bg, color: meta.color }}
                    >
                        <span
                            style={{
                                width: 6,
                                height: 6,
                                borderRadius: '50%',
                                background: meta.color,
                            }}
                        />
                        <span>{record.stock_grams == null
                            ? meta.label(record.stock_quantity)
                            : `${(record.stock_grams / 1000).toLocaleString()} kg`}</span>
                    </div>
                );
            },
            sorter: (a: AdminProduct, b: AdminProduct) =>
                a.stock_quantity - b.stock_quantity,
        },
        ...(reportBranchId ? [{
            title: 'Batch Expiry',
            key: 'batch_expiry',
            width: 145,
            render: (_: unknown, record: AdminProduct) => {
                const batches = record.inventory_report?.batches;
                if (!batches) return 'Unavailable';
                if (!batches.length) return 'No batches';
                return (
                    <Popover
                        trigger="click"
                        title={`Batch expiry for ${record.name}`}
                        content={
                            <div style={{ maxHeight: 300, maxWidth: '85vw', overflow: 'auto' }}>
                                <Table
                                    size="small"
                                    rowKey="batch_id"
                                    pagination={false}
                                    dataSource={batches}
                                    columns={[
                                        { title: 'Batch', dataIndex: 'label' },
                                        { title: 'Expiry date', dataIndex: 'expires_on', render: (date: string | null) => date ?? 'Not recorded' },
                                        { title: 'Remaining', dataIndex: 'remaining', align: 'right' },
                                    ]}
                                />
                            </div>
                        }
                    >
                        <Button type="link" style={{ paddingInline: 0 }}>
                            {batches.length} {batches.length === 1 ? 'batch' : 'batches'}
                        </Button>
                    </Popover>
                );
            },
        }] : []),
        ...(reportBranchId ? [{
            title: (
                <Tooltip title="All recorded delivered units for this branch, excluding free gifts.">
                    Sold Quantity
                </Tooltip>
            ),
            key: 'sold_quantity',
            width: 145,
            render: (_: unknown, record: AdminProduct) =>
                record.inventory_report?.sold_quantity.toLocaleString('en-LK') ?? '—',
        }] : []),
        ...(reportBranchId ? [{
            title: 'Source',
            key: 'sourcing_group',
            width: 115,
            render: (_: unknown, record: AdminProduct) => record.sourcing_group
                ? CATALOG_SOURCING_LABELS[record.sourcing_group]
                : 'Unclassified',
        }] : []),
        ...(reportBranchId ? [{
            title: 'Available Stock',
            key: 'available_quantity',
            width: 135,
            render: (_: unknown, record: AdminProduct) => (
                <div>
                    <Tooltip title={record.stock_mode === 'loose' ? 'Count based on the smallest weight option.' : undefined}>
                        {record.available_quantity ?? '—'}{record.stock_mode === 'loose' || record.stock_mode === 'packed' ? ' packs' : ''}
                    </Tooltip>
                    <div style={{ fontSize: 12, color: '#64748b' }}>{record.reserved_quantity ?? 0} reserved</div>
                </div>
            ),
        }] : []),
        {
            title: (
                <Tooltip title="Units sold on delivered orders placed within the last 30 days.">
                    <span>Sales (30 Days)</span>
                </Tooltip>
            ),
            key: 'velocity',
            width: 165,
            render: (_: unknown, record: AdminProduct) => {
                const meta = MOVEMENT_META[record.movement ?? 'none'];
                return (
                    <div>
                        <div style={{ fontWeight: 800, fontSize: 13, color: '#0f172a' }}>
                            {record.units_sold_30d ?? 0} sold
                        </div>
                        <Tooltip title={meta.hint}>
                            <span
                                style={{
                                    display: 'inline-block',
                                    fontSize: 11,
                                    fontWeight: 600,
                                    color: meta.color,
                                    background: meta.bg,
                                    padding: '1px 8px',
                                    borderRadius: 12,
                                    marginTop: 2,
                                }}
                            >
                                {meta.label}
                            </span>
                        </Tooltip>
                    </div>
                );
            },
        },
        {
            title: reportBranchId ? 'Sale Price' : isBranchScoped ? 'Selling Price' : 'Base Price',
            key: 'price',
            width: reportBranchId ? 190 : 140,
            render: (_, record) => reportBranchId ? (
                record.inventory_report ? (
                    <div>
                        <div className="product-price-main">{formatLKR(record.inventory_report.sale_price)}</div>
                        <div style={{ fontSize: 12 }}>Base Price {formatLKR(record.inventory_report.base_price)}</div>
                        <Tooltip title="The current batch's listed price, the marked price, or the branch base price when a marked price is unavailable.">
                            <div style={{ fontSize: 12 }}>MRP {formatLKR(record.inventory_report.mrp)}</div>
                        </Tooltip>
                        <div style={{ fontSize: 12 }}>Discount {formatLKR(record.inventory_report.discount_amount)}</div>
                    </div>
                ) : 'Unavailable'
            ) : (
                <div>
                    <div className="product-price-main">{formatLKR(displayPrice(record))}</div>
                    {isBranchScoped && record.branch_price == null ? (
                        <span style={{ fontSize: 10.5, color: '#64748b', background: '#f8fafc', padding: '1px 5px', borderRadius: 4 }}>
                            Catalog price
                        </span>
                    ) : null}
                    {record.compare_at_price ? (
                        <div className="product-price-strike">
                            {formatLKR(record.compare_at_price)}
                        </div>
                    ) : null}
                </div>
            ),
        },
        {
            title: 'Status',
            dataIndex: 'is_active',
            key: 'is_active',
            width: 135,
            render: (active: boolean, record) => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '3px 8px',
                            borderRadius: 16,
                            fontSize: 11.5,
                            fontWeight: 700,
                            background: active ? '#ecfdf5' : '#f1f5f9',
                            color: active ? '#059669' : '#64748b',
                            alignSelf: 'flex-start',
                        }}
                    >
                        <span
                            style={{
                                width: 5,
                                height: 5,
                                borderRadius: '50%',
                                background: active ? '#10b981' : '#94a3b8',
                            }}
                        />
                        {active ? 'Active' : 'Inactive'}
                    </span>
                    {record.price_review_level && (
                        <span
                            style={{
                                display: 'inline-block',
                                fontSize: 10.5,
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: 6,
                                alignSelf: 'flex-start',
                                background:
                                    record.price_review_level === 'daily'
                                        ? '#fff7ed'
                                        : record.price_review_level === 'weekly'
                                        ? '#eff6ff'
                                        : record.price_review_level === 'monthly'
                                        ? '#faf5ff'
                                        : '#f1f5f9',
                                color:
                                    record.price_review_level === 'daily'
                                        ? '#c2410c'
                                        : record.price_review_level === 'weekly'
                                        ? '#1d4ed8'
                                        : record.price_review_level === 'monthly'
                                        ? '#7e22ce'
                                        : '#475569',
                                border:
                                    record.price_review_level === 'daily'
                                        ? '1px solid #ffedd5'
                                        : record.price_review_level === 'weekly'
                                        ? '1px solid #dbeafe'
                                        : record.price_review_level === 'monthly'
                                        ? '1px solid #f3e8ff'
                                        : '1px solid #e2e8f0',
                            }}
                        >
                            {record.price_review_level === 'daily'
                                ? 'Daily Review'
                                : record.price_review_level === 'weekly'
                                ? 'Weekly Review'
                                : record.price_review_level === 'monthly'
                                ? 'Monthly Review'
                                : 'Long Review'}
                        </span>
                    )}
                    {record.is_on_quick_sale && <Tag color="purple">Quick Sale</Tag>}
                    {record.is_perishable && (
                        <Tag
                            color="orange"
                            style={{
                                borderRadius: 8,
                                fontWeight: 600,
                                fontSize: 10.5,
                                margin: 0,
                                alignSelf: 'flex-start',
                            }}
                        >
                            Perishable
                        </Tag>
                    )}
                </div>
            ),
        },
        {
            title: 'Actions',
            key: 'actions',
            width: isBranchScoped ? 260 : 160,
            render: (_, record) => (
                <Space size={6}>
                    {isBranchScoped &&
                        (record.is_on_quick_sale ? (
                            <Tooltip title="Already discounted in your Quick Sale feed.">
                                <Button
                                    type="text"
                                    size="small"
                                    icon={<ThunderboltOutlined />}
                                    style={{
                                        color: '#059669',
                                        background: '#ecfdf5',
                                        fontWeight: 700,
                                        borderRadius: 8,
                                        fontSize: 12,
                                    }}
                                    onClick={() => navigate('/quick-sale')}
                                >
                                    In Deal
                                </Button>
                            </Tooltip>
                        ) : record.stock_quantity <= 0 ? (
                            <Tooltip title="Nothing on the shelf to clear.">
                                <Button
                                    type="text"
                                    size="small"
                                    disabled
                                    icon={<ThunderboltOutlined />}
                                    style={{ borderRadius: 8, fontSize: 12 }}
                                >
                                    Add Deal
                                </Button>
                            </Tooltip>
                        ) : (
                            <Button
                                type="text"
                                size="small"
                                icon={<ThunderboltOutlined />}
                                style={{
                                    color: '#7c3aed',
                                    background: '#f5f3ff',
                                    fontWeight: 700,
                                    borderRadius: 8,
                                    fontSize: 12,
                                }}
                                onClick={() =>
                                    navigate(
                                        `/quick-sale?action=new_deal&sku=${encodeURIComponent(
                                            record.sku ?? record.product_id,
                                        )}`,
                                    )
                                }
                            >
                                Add Deal
                            </Button>
                        ))}
                    {isBranchScoped ? (
                        <Button
                            type="text"
                            size="small"
                            icon={<EyeOutlined />}
                            style={{ color: '#2563eb', background: '#eff6ff', borderRadius: 8, fontWeight: 600 }}
                            onClick={() => navigate(`/products/${record.product_id}/edit`)}
                        >
                            View
                        </Button>
                    ) : canEditProduct ? (
                        <Button
                            type="text"
                            size="small"
                            icon={<EditOutlined />}
                            style={{ color: '#2563eb', background: '#eff6ff', borderRadius: 8, fontWeight: 600 }}
                            onClick={() => navigate(`/products/${record.product_id}/edit`)}
                        >
                            Edit
                        </Button>
                    ) : (
                        <Button
                            type="text"
                            size="small"
                            icon={<EyeOutlined />}
                            style={{ color: '#475569', background: '#f1f5f9', borderRadius: 8, fontWeight: 600 }}
                            onClick={() => navigate(`/products/${record.product_id}/edit`)}
                        >
                            View
                        </Button>
                    )}
                    {canDeleteProduct && (
                        <Popconfirm
                            title="Delete product"
                            description="This permanently removes the product from the catalog."
                            okText="Yes, Delete"
                            okButtonProps={{ danger: true }}
                            onConfirm={() => deleteMutation.mutate(record.product_id)}
                        >
                            <Button
                                type="text"
                                size="small"
                                danger
                                icon={<DeleteOutlined />}
                                style={{ borderRadius: 8, fontWeight: 600 }}
                            >
                                Delete
                            </Button>
                        </Popconfirm>
                    )}
                </Space>
            ),
        },
    ];

    return (
        <div className="product-page-container">
            <style>{productListStyles}</style>

            {/* Executive Header Row */}
            <div className="product-header-row">
                <div className="product-header-titles">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <h2>Product Catalog</h2>
                        <span
                            style={{
                                background: '#f1f5f9',
                                color: '#475569',
                                fontWeight: 700,
                                fontSize: 12,
                                padding: '3px 10px',
                                borderRadius: 12,
                            }}
                        >
                            {totalCount} Items
                        </span>
                    </div>
                    <div className="product-header-sub">
                        Manage global catalog inventory, branch selling prices, categories, and sales velocity.
                    </div>
                </div>
                <Space wrap>
                    {isSuperAdmin && (
                        <Button icon={<DownloadOutlined />} loading={exportCatalog.isPending}
                            disabled={isFetching || isError || !data?.total}
                            onClick={() => exportCatalog.mutate(filters)}>
                            Download for Google Sheets
                        </Button>
                    )}
                    {canAddProduct && (
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            onClick={() => navigate('/products/new')}
                            style={{
                                background: 'linear-gradient(135deg, #E11D48 0%, #D81B60 100%)',
                                border: 'none',
                                borderRadius: 12,
                                height: 42,
                                padding: '0 20px',
                                fontWeight: 700,
                                fontSize: 13.5,
                                boxShadow: '0 4px 14px rgba(216, 27, 96, 0.25)',
                            }}
                        >
                            Add Product
                        </Button>
                    )}
                </Space>
            </div>

            {/* Quick Overview Metric Cards (Shopify Style) */}
            <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
                <Col xs={12} sm={6}>
                    <div className="product-kpi-card">
                        <div className="product-kpi-icon" style={{ background: '#EFF6FF', color: '#2563EB' }}>
                            <ShoppingOutlined style={{ fontSize: 20 }} />
                        </div>
                        <div>
                            <div className="product-kpi-value">{totalCount.toLocaleString()}</div>
                            <div className="product-kpi-label">Matching Products</div>
                        </div>
                    </div>
                </Col>
                <Col xs={12} sm={6}>
                    <div className="product-kpi-card">
                        <div className="product-kpi-icon" style={{ background: '#ECFDF5', color: '#059669' }}>
                            <CheckCircleOutlined style={{ fontSize: 20 }} />
                        </div>
                        <div>
                            <div className="product-kpi-value">{activeCount}</div>
                            <div className="product-kpi-label">Active on this page</div>
                        </div>
                    </div>
                </Col>
                <Col xs={12} sm={6}>
                    <div className="product-kpi-card">
                        <div className="product-kpi-icon" style={{ background: '#FFFBEB', color: '#D97706' }}>
                            <AlertOutlined style={{ fontSize: 20 }} />
                        </div>
                        <div>
                            <div className="product-kpi-value">{stockAlertCount}</div>
                            <div className="product-kpi-label">Low / Out on this page</div>
                        </div>
                    </div>
                </Col>
                <Col xs={12} sm={6}>
                    <div className="product-kpi-card">
                        <div className="product-kpi-icon" style={{ background: '#FAF5FF', color: '#7C3AED' }}>
                            <FireOutlined style={{ fontSize: 20 }} />
                        </div>
                        <div>
                            <div className="product-kpi-value">{dealsCount}</div>
                            <div className="product-kpi-label">Quick Sales on this page</div>
                        </div>
                    </div>
                </Col>
            </Row>

            {/* Main Table Card with Filters */}
            <div className="product-table-card">
                {/* Filter and Search Bar */}
                <div className="product-filter-bar">
                    <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
                        <Space wrap size={12}>
                            <DebouncedSearchInput
                                placeholder="Search by name, SKU or barcode…"
                                value={search}
                                onChange={(v) => {
                                    setPage(1);
                                    setSearch(v);
                                }}
                                urlParam="q"
                                style={{ width: 280, borderRadius: 10 }}
                            />
                            {isSuperAdmin && (
                                <Select<string>
                                    aria-label="Filter by branch"
                                    placeholder={branchesUnavailable ? 'Could not load branches' : 'All branches'}
                                    allowClear showSearch optionFilterProp="label"
                                    style={{ width: 190 }}
                                    value={reportBranchId}
                                    onChange={(value) => {
                                        setPage(1);
                                        setReportBranchId(value);
                                        if (!value) setSourcingGroup(undefined);
                                    }}
                                    options={branches.map((branch) => ({ label: branch.name, value: branch.branch_id }))}
                                />
                            )}
                            {isSuperAdmin && (
                                <Select<'store' | 'external'>
                                    aria-label="Filter by product source"
                                    placeholder={reportBranchId ? 'All sources' : 'Select branch for source'}
                                    disabled={!reportBranchId}
                                    allowClear
                                    style={{ width: 190 }}
                                    value={sourcingGroup}
                                    onChange={(value) => { setPage(1); setSourcingGroup(value); }}
                                    options={[
                                        { label: 'Our Store', value: 'store' },
                                        { label: 'Other', value: 'external' },
                                    ]}
                                />
                            )}
                            {isSuperAdmin && (
                                <Input aria-label="Filter by brand" placeholder="Brand, e.g. CBL" allowClear
                                    maxLength={100} value={brand} style={{ width: 200 }}
                                    onChange={(event) => { setPage(1); setBrand(event.target.value); }} />
                            )}
                            {isSuperAdmin && (
                                <Input aria-label="Filter by sub-brand" placeholder="Sub-brand, e.g. Munchee" allowClear
                                    maxLength={100} value={subBrand} style={{ width: 210 }}
                                    onChange={(event) => { setPage(1); setSubBrand(event.target.value); }} />
                            )}
                            <Select<string>
                                placeholder="All categories"
                                style={{ width: 190 }}
                                allowClear
                                value={categoryId}
                                onChange={(value) => {
                                    setPage(1);
                                    setCategoryId(value);
                                    setSubcategoryId(undefined);
                                }}
                                options={rootCategories.map((c) => ({ label: c.name, value: c.category_id }))}
                            />
                            <Select<string>
                                placeholder={categoryId ? 'All subcategories' : 'Select category first'}
                                style={{ width: 190 }}
                                allowClear
                                disabled={!categoryId}
                                value={subcategoryId}
                                onChange={(value) => {
                                    setPage(1);
                                    setSubcategoryId(value);
                                }}
                                options={subcategories.map((c) => ({ label: c.name, value: c.category_id }))}
                            />
                            <Select<StockFilter>
                                aria-label="Stock level"
                                placeholder="All stock levels"
                                style={{ width: 170 }}
                                allowClear
                                value={stockFilter}
                                onChange={(value) => { setPage(1); setStockFilter(value); }}
                                options={[
                                    { label: 'Low / Out of Stock', value: 'low_or_out' },
                                    { label: 'Low Stock', value: 'low' },
                                    { label: 'Out of Stock', value: 'out' },
                                    { label: 'In Stock', value: 'in' },
                                ]}
                            />
                            <Select<SalesSort>
                                aria-label="Sort by sales in the last 30 days"
                                placeholder="Sort by sales (30 days)"
                                style={{ width: 215 }}
                                allowClear
                                value={salesSort}
                                onChange={(value) => { setPage(1); setSalesSort(value); }}
                                options={[
                                    { label: 'Best selling first', value: 'desc' },
                                    { label: 'Least selling first', value: 'asc' },
                                ]}
                            />
                            <Select<ProductMovement>
                                aria-label="Sales activity"
                                placeholder="All sales activity"
                                style={{ width: 175 }}
                                allowClear
                                value={movement}
                                onChange={(value) => { setPage(1); setMovement(value); }}
                                options={Object.entries(MOVEMENT_META).map(([value, meta]) => ({ value, label: meta.label }))}
                            />
                            <Checkbox checked={quickSale} onChange={(event) => { setPage(1); setQuickSale(event.target.checked); }}>
                                On Quick Sale
                            </Checkbox>
                            <Checkbox checked={perishable} onChange={(event) => { setPage(1); setPerishable(event.target.checked); }}>
                                Perishable
                            </Checkbox>
                            <Select<PriceReviewLevel>
                                placeholder="All price reviews"
                                style={{ width: 195 }}
                                allowClear
                                popupMatchSelectWidth={false}
                                value={priceReviewLevel}
                                onChange={(value) => {
                                    setPage(1);
                                    setPriceReviewLevel(value);
                                }}
                                options={PRICE_REVIEW_LEVELS}
                            />
                            <Select<boolean, { label: string; value: boolean }>
                                placeholder="All statuses"
                                style={{ width: 140 }}
                                allowClear
                                value={isActive}
                                onChange={(value) => {
                                    setPage(1);
                                    setIsActive(value);
                                }}
                                options={[
                                    { label: 'Active', value: true },
                                    { label: 'Inactive', value: false },
                                ]}
                            />
                        </Space>

                        {hasActiveFilters && (
                            <Button
                                type="text"
                                icon={<ReloadOutlined />}
                                onClick={handleResetFilters}
                                style={{ color: '#64748b', fontWeight: 600 }}
                            >
                                Reset Filters
                            </Button>
                        )}
                    </Space>
                </div>

                {/* Data Table */}
                <Table
                    className="product-table-custom"
                    rowKey="product_id"
                    columns={columns}
                    dataSource={data?.products ?? []}
                    loading={isLoading}
                    locale={{
                        emptyText: isError ? 'Failed to load products.' : 'No products found.',
                    }}
                    scroll={{ x: 'max-content' }}
                    sticky
                    pagination={{
                        current: page,
                        pageSize,
                        total: totalCount,
                        showSizeChanger: true,
                        showTotal: (total, range) => (
                            <span style={{ fontSize: 13, color: '#64748b', fontWeight: 500 }}>
                                Showing {range[0]}–{range[1]} of <strong>{total}</strong> products
                            </span>
                        ),
                        onChange: (nextPage, nextSize) => {
                            setPage(nextPage);
                            setPageSize(nextSize);
                        },
                    }}
                />
            </div>
        </div>
    );
};

export default ProductList;
