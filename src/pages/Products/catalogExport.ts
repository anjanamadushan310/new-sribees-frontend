import { CATALOG_SOURCING_LABELS } from '../../api/inventory.api';
import { productsApi, type AdminProduct, type ProductListParams } from '../../api/products.api';

export async function downloadCatalogWorkbook(filters: ProductListParams, branchName?: string): Promise<number> {
    const first = await productsApi.list({ ...filters, page: 1, limit: 100 });
    if (!first.total) return 0;

    const products = new Map<string, AdminProduct>();
    for (const product of first.products) products.set(product.product_id, product);
    for (let page = 2; page <= first.total_pages; page += 1) {
        const result = await productsApi.list({ ...filters, page, limit: 100 });
        if (result.total !== first.total) throw new Error('The catalog changed during export.');
        for (const product of result.products) products.set(product.product_id, product);
    }
    if (products.size !== first.total) throw new Error('The catalog changed during export.');

    const byBranch = Boolean(filters.branch_id);
    if (byBranch && Array.from(products.values()).some((product) => !product.inventory_report)) {
        throw new Error('Branch reporting data is unavailable. Refresh and try again.');
    }
    const header = [
        'Product ID', 'Product Name', 'Brand', 'Sub-brand', 'SKU', 'Category', 'Subcategory',
        ...(byBranch ? ['Branch', 'Source', 'Base Price (LKR)', 'MRP (LKR)', 'Sale Price (LKR)',
            'Discount Amount (LKR)', 'Stock Quantity', 'Batch Expiry', 'Sold Quantity (All Time)',
            'Reserved', 'Available', 'Stock on hand (kg)', 'Stock count unit']
            : ['Base price (LKR)', 'Stock across branches']),
        'Units sold (30 days)', 'Quick Sale', 'Status',
    ];
    const rows = Array.from(products.values(), (p) => {
        const report = p.inventory_report;
        return [
            p.product_id, p.name, p.brand ?? null, p.sub_brand ?? null, p.sku ?? null,
            p.category?.name ?? null, p.subcategory?.name ?? null,
            ...(byBranch && report ? [
                branchName ?? filters.branch_id ?? null,
                p.sourcing_group ? CATALOG_SOURCING_LABELS[p.sourcing_group] : 'Unclassified',
                report.base_price, report.mrp, report.sale_price, report.discount_amount,
                p.stock_quantity,
                report.batches.length ? `${report.batches.length} (see Batches)` : 'No batches',
                report.sold_quantity,
                p.reserved_quantity ?? null, p.available_quantity ?? null,
                p.stock_grams == null ? null : p.stock_grams / 1000,
                p.stock_mode === 'loose' ? 'Smallest packs' : p.stock_mode === 'packed' ? 'Packs' : 'Units',
            ] : [p.price ?? null, p.stock_quantity]),
            p.units_sold_30d ?? null, p.is_on_quick_sale ? 'Yes' : 'No', p.is_active ? 'Active' : 'Inactive',
        ];
    });
    const filenameBranch = branchName?.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    const { default: writeWorkbook } = await import('write-excel-file/browser');
    const headerCells = (labels: string[]) => labels.map((value) => ({ value, fontWeight: 'bold' as const }));
    const columns = (labels: string[]) => labels.map((label) => ({
        width: label === 'Product Name' ? 50 : label === 'Product ID' || label === 'Batch ID' ? 40 : Math.max(15, label.length + 3),
    }));
    const batchHeader = ['Product ID', 'Product Name', 'SKU', 'Branch', 'Batch ID', 'Batch', 'Expiry Date',
        'Stock Remaining', 'Quantity Received'];
    const batches = Array.from(products.values()).flatMap((product) =>
        (product.inventory_report?.batches ?? []).map((batch) => [
            product.product_id, product.name, product.sku ?? null, branchName ?? filters.branch_id ?? null,
            batch.batch_id, batch.label, batch.expires_on ? {
                type: Date, value: new Date(`${batch.expires_on}T00:00:00Z`), format: 'yyyy-mm-dd',
            } : null, batch.remaining, batch.quantity_received,
        ]),
    );
    await writeWorkbook([
        {
            data: [headerCells(header), ...rows],
            sheet: 'Products',
            stickyRowsCount: 1,
            columns: columns(header),
        },
        ...(byBranch ? [{
            data: [headerCells(batchHeader), ...batches],
            sheet: 'Batches',
            stickyRowsCount: 1,
            columns: columns(batchHeader),
        }] : []),
    ]).toFile(`sribees-product-catalog${filenameBranch ? `-${filenameBranch}` : ''}.xlsx`);
    return products.size;
}
