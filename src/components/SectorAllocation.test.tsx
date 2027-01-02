// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { holding, show } from '../test/render';
import SectorAllocation from './SectorAllocation';

describe('sector allocation', () => {
  it('opens what is not identified, and saves the sector you choose', async () => {
    const onSector = vi.fn();
    const { user } = show(<SectorAllocation holdings={[holding('NEW', 1, 100)]} onSector={onSector} />);
    await user.click(screen.getByRole('button', { name: /^Not identified/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sector for NEW' }), 'Energy');
    expect(onSector).toHaveBeenCalledWith('NEW', 'Energy');
  });
});
