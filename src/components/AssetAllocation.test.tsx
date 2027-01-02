// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { holding, show } from '../test/render';
import AssetAllocation from './AssetAllocation';

describe('asset allocation', () => {
  it('opens a class to its holdings, where the category can be changed', async () => {
    const onCategory = vi.fn();
    const holdings = [holding('VTI', 3, 100), holding('VOO', 1, 100), holding('BND', 1, 100)];
    const { user } = show(<AssetAllocation holdings={holdings} onReview={() => {}} onCategory={onCategory} />);
    const legend = screen.getByRole('button', { name: /^Domestic stock/ });
    await user.click(legend);
    const rows = within(screen.getByRole('table')).getAllByRole('rowheader');
    expect(rows.map((r) => r.textContent)).toEqual(['VTI', 'VOO']);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Category for VOO' }), 'bonds');
    expect(onCategory).toHaveBeenCalledWith('VOO', 'bonds');
    await user.click(legend);
    expect(screen.queryByRole('table')).toBeNull();
  });
});
