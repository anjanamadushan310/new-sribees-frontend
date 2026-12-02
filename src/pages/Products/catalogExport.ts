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
    const header = [
        'Product', 'Brand', 'Sub-brand', 'SKU', 'Category', 'Subcategory',
        ...(byBranch ? ['Branch', 'Source', 'Base price (LKR)', 'Selling price (LKR)', 'Marked price (LKR)',
            'Stock on hand', 'Reserved', 'Available', 'Stock on hand (kg)', 'Stock count unit']
            : ['Base price (LKR)', 'Stock across branches']),
        'Units sold (30 days)', 'Quick Sale', 'Status',
    ];
    const rows = Array.from(products.values(), (p) => [
        p.name, p.brand ?? null, p.sub_brand ?? null, p.sku ?? null, p.category?.name ?? null, p.subcategory?.name ?? null,
        ...(byBranch ? [branchName ?? null, p.sourcing_group ? CATALOG_SOURCING_LABELS[p.sourcing_group] : 'Unclassified',
            p.price ?? null, p.discount_price ?? p.price ?? null,
            p.compare_at_price ?? null, p.stock_quantity, p.reserved_quantity ?? null,
            p.available_quantity ?? null, p.stock_grams == null ? null : p.stock_grams / 1000,
            p.stock_mode === 'loose' ? 'Smallest packs' : p.stock_mode === 'packed' ? 'Packs' : 'Units']
            : [p.price ?? null, p.stock_quantity]),
        p.units_sold_30d ?? null, p.is_on_quick_sale ? 'Yes' : 'No', p.is_active ? 'Active' : 'Inactive',
    ]);
    const filenameBranch = branchName?.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    const { default: writeWorkbook } = await import('write-excel-file/browser');
    await writeWorkbook(
        [header.map((value) => ({ value, fontWeight: 'bold' as const })), ...rows],
        {
            sheet: 'Products',
            stickyRowsCount: 1,
            columns: header.map((label, index) => ({ width: index === 0 ? 40 : Math.max(15, label.length + 3) })),
        },
    ).toFile(`sribees-product-catalog${filenameBranch ? `-${filenameBranch}` : ''}.xlsx`);
    return products.size;
}
