import { expect, it, vi } from 'vitest';
import { productsApi, type AdminProduct } from '../../api/products.api';
import { downloadCatalogWorkbook } from './catalogExport';

const { writeWorkbook, toFile } = vi.hoisted(() => {
    const toFile = vi.fn().mockResolvedValue(undefined);
    return { toFile, writeWorkbook: vi.fn(() => ({ toFile })) };
});

vi.mock('write-excel-file/browser', () => ({ default: writeWorkbook }));

it('exports every page with the selected filters and preserves SKU text', async () => {
    const product = (id: string, sku: string) => ({
        product_id: id, name: 'Munchee Cream Cracker', sku, brand: 'CBL', sub_brand: 'Munchee',
        sourcing_group: 'external_daily', price: 420, discount_price: 400, stock_quantity: 11, reserved_quantity: 2,
        available_quantity: 9, units_sold_30d: 5, is_active: true,
        inventory_report: {
            base_price: 420, mrp: 480, sale_price: 400, discount_amount: 80, sold_quantity: 17,
            batches: [{
                batch_id: `batch-${id}`, label: 'Lot A', expires_on: '2027-06-30', remaining: 9, quantity_received: 24,
            }],
        },
    }) as AdminProduct;
    const filters = { brand: 'cbl', sub_brand: 'munchee', category_id: 'snacks', branch_id: 'matugama', sourcing_group: 'external' } as const;
    const list = vi.spyOn(productsApi, 'list')
        .mockResolvedValueOnce({ products: [product('1', '001')], total: 2, page: 1, limit: 100, total_pages: 2 })
        .mockResolvedValueOnce({ products: [product('2', '002')], total: 2, page: 2, limit: 100, total_pages: 2 });

    try {
        expect(await downloadCatalogWorkbook(filters, 'Matugama')).toBe(2);
        expect(list.mock.calls).toEqual([
            [{ ...filters, page: 1, limit: 100 }],
            [{ ...filters, page: 2, limit: 100 }],
        ]);
        expect(writeWorkbook).toHaveBeenCalledWith([
            expect.objectContaining({
                sheet: 'Products',
                data: [
                    expect.any(Array),
                    ['1', 'Munchee Cream Cracker', 'CBL', 'Munchee', '001', null, null, 'Matugama',
                        'Other', 420, 480, 400, 80, 11, '1 (see Batches)', 17, 2, 9, null, 'Units', 5, 'No', 'Active'],
                    expect.arrayContaining(['2', '002']),
                ],
            }),
            expect.objectContaining({
                sheet: 'Batches',
                data: [
                    expect.any(Array),
                    ['1', 'Munchee Cream Cracker', '001', 'Matugama', 'batch-1', 'Lot A',
                        { type: Date, value: new Date('2027-06-30T00:00:00Z'), format: 'yyyy-mm-dd' }, 9, 24],
                    expect.arrayContaining(['2', 'batch-2']),
                ],
            }),
        ]);
        expect(toFile).toHaveBeenCalledWith('sribees-product-catalog-Matugama.xlsx');
    } finally {
        list.mockRestore();
    }
});
