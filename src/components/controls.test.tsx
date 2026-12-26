// @vitest-environment jsdom
// The holdings table and the smaller shared controls.
import { useMantineColorScheme } from '@mantine/core';
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Safety } from '../lib/safety';
import type { Holding } from '../lib/types';
import { holding, pageText, show } from '../test/render';
import BackupReminder from './BackupReminder';
import DataTable from './DataTable';
import DividendFlag from './DividendFlag';
import HoldingsTable from './HoldingsTable';
import KeyField from './KeyField';
import SafetySignals from './SafetySignals';
import ThemeToggle from './ThemeToggle';

const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const box = (name: string | RegExp) => screen.getByRole('textbox', { name }) as HTMLInputElement;
const symbols = () =>
  screen
    .getAllByRole('rowheader')
    .map((cell) => cell.textContent!.replace(/(Warning|Look)$/, ''));

describe('holdings table', () => {
  const list: Holding[] = [
    holding('VTI', 10, 100, 1, { priceAsOf: '2026-01-02' }),
    holding('KO', 2, 50, undefined, { name: 'Coca-Cola' }),
    holding('SPAXX', 500, 1, 0.04, { cash: true }),
  ];
  const setup = (holdings = list) => {
    const calls = { onAdd: vi.fn(), onChange: vi.fn(), onRemove: vi.fn() };
    return { ...show(<HoldingsTable holdings={holdings} {...calls} />), ...calls };
  };
  const edit = (name: string, value: string) => {
    fireEvent.change(box(name), { target: { value } });
    fireEvent.blur(box(name));
  };

  it('starts empty', () => {
    setup([]);
    expect(pageText()).toContain('No holdings yet.');
  });

  it('adds a holding, after checking what was typed', async () => {
    const { user, onAdd } = setup();
    await user.click(button('Add holding'));
    expect(screen.getByRole('alert').textContent).toContain('Enter a ticker symbol');
    await user.type(box('Symbol'), 'schd');
    await user.click(button('Add holding'));
    expect(screen.getByRole('alert').textContent).toContain('Enter a share count');
    await user.type(box('Shares (dollars for cash)'), '12');
    await user.click(button('Add holding'));
    expect(onAdd.mock.lastCall![0]).toMatchObject({ symbol: 'SCHD', shares: 12 });
    expect(screen.queryByRole('alert')).toBeNull();
    await user.type(box('Symbol'), 'SPAXX');
    await user.type(box('Shares (dollars for cash)'), '100{Enter}');
    expect(onAdd.mock.lastCall![0]).toMatchObject({ cash: true, price: 1 });
  });

  it('marks what you type as yours, and undoes what it cannot read', () => {
    const { onChange } = setup();
    edit('Price for VTI', '120');
    expect(onChange.mock.lastCall![0]).toMatchObject({ price: 120, priceManual: true, priceAsOf: undefined });
    edit('Annual div / share for KO', '2');
    expect(onChange.mock.lastCall![0]).toMatchObject({ annualDividend: 2, dividendManual: true });
    edit('Yield percent for SPAXX', '5%');
    expect(onChange.mock.lastCall![0].annualDividend).toBeCloseTo(0.05);
    edit('Price for KO', '');
    expect(onChange.mock.lastCall![0]).toMatchObject({ price: undefined, priceManual: false });
    onChange.mockClear();
    edit('Shares for VTI', 'abc');
    edit('Shares for VTI', '10');
    expect(onChange).not.toHaveBeenCalled();
    expect(box('Shares for VTI').value).toBe('10');
  });

  it('says where each figure came from', () => {
    setup([...list, holding('NEW', 0, undefined, 0, { targetAmount: 500, dividendAsOf: '2026-01-02' })]);
    expect(pageText()).toContain('as of 2026-01-02');
    expect(pageText()).toContain('yield %, typed by you');
    expect(pageText()).toContain('$500.00, needs a price');
    expect(pageText()).toContain('none reported, 2026-01-02');
  });

  it('sorts, filters and resets', async () => {
    const { user } = setup();
    await user.click(button(/^Symbol/));
    expect(symbols()).toEqual(['KO', 'SPAXX', 'VTI']);
    await user.click(button(/^Value/));
    expect(symbols()).toEqual(['VTI', 'SPAXX', 'KO']);
    await user.click(button(/^Value/));
    expect(symbols()).toEqual(['KO', 'SPAXX', 'VTI']);
    await user.type(box('Search'), 'coca');
    expect(symbols()).toEqual(['KO']);
    expect(pageText()).toContain('Showing 1 of 3: value $100.00, annual income $0.00.');
    await user.click(button('Reset'));
    expect(symbols()).toEqual(['VTI', 'KO', 'SPAXX']);
    fireEvent.change(screen.getByRole('combobox', { name: 'Show' }), { target: { value: 'dividend' } });
    expect(symbols()).toEqual(['KO']);
  });

  it('removes a holding', async () => {
    const { user, onRemove } = setup();
    await user.click(button('Remove KO'));
    expect(onRemove).toHaveBeenCalledWith('KO');
  });
});

describe('API key field', () => {
  const field = (saved: { key: string; fromEnv: boolean }) => {
    const onSave = vi.fn();
    const ui = show(<KeyField name="Test" hint="A hint." url="https://example.com" saved={saved} disabled={false} onSave={onSave} />);
    return { ...ui, onSave };
  };

  it('saves a key that is typed', async () => {
    const { user, onSave } = field({ key: '', fromEnv: false });
    expect(button('Save Test key').disabled).toBe(true);
    await user.type(screen.getByLabelText('Test API key'), '  abc ');
    await user.click(button('Save Test key'));
    expect(onSave).toHaveBeenCalledWith('abc');
  });

  it('forgets a saved key without showing it', async () => {
    const { user, onSave } = field({ key: 'secret', fromEnv: false });
    expect(pageText()).not.toContain('secret');
    await user.click(button('Forget Test key'));
    expect(onSave).toHaveBeenCalledWith('');
  });

  it('cannot forget a key from the env file', () => {
    field({ key: 'secret', fromEnv: true });
    expect(pageText()).toContain('Test key from .env.local.');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('backup reminder', () => {
  it('shows only when due', async () => {
    const onDownload = vi.fn();
    const onLater = vi.fn();
    const { user } = show(<BackupReminder due="changed" onDownload={onDownload} onLater={onLater} />);
    expect(pageText()).toContain('You have changes that are not backed up');
    await user.click(button('Back up now'));
    await user.click(button('Not now'));
    expect(onDownload).toHaveBeenCalled();
    expect(onLater).toHaveBeenCalled();
  });

  it('is otherwise absent', () => {
    show(<BackupReminder due={undefined} onDownload={() => {}} onLater={() => {}} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

const signal = (level: Safety['level'], concerns: string[] = [], strengths: string[] = []): Safety => ({ level, concerns, strengths, yield: undefined });

describe('dividend flag', () => {
  it('opens to the reasons', async () => {
    const { user } = show(<DividendFlag symbol="KO" safety={signal('warning', ['It was cut.'])} />);
    await user.click(button('Dividend signals for KO'));
    expect(await screen.findByText('It was cut.')).toBeTruthy();
  });

  it('shows nothing without signals', () => {
    show(<DividendFlag symbol="KO" safety={signal('ok')} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('safety signals', () => {
  it('lists warnings first, then what is quiet or unjudged', () => {
    show(
      <SafetySignals
        rows={[
          { symbol: 'LOOK', income: 100, safety: signal('watch', ['Cut before.'], ['No cuts since.']) },
          { symbol: 'BAD', income: 10, safety: signal('warning', ['Stopped.']) },
          { symbol: 'FINE', income: 90, safety: signal('ok') },
          { symbol: 'NEW', safety: signal('unknown') },
        ]}
      />,
    );
    expect(pageText()).toContain('2 of 4 payers checked have something to look at, together $110.00 of $200.00 yearly income.');
    const rows = within(screen.getByRole('table')).getAllByRole('rowheader');
    expect(rows.map((r) => r.textContent)).toEqual(['BADWarning signs', 'LOOKWorth a look']);
    expect(pageText()).toContain('In its favor: No cuts since.');
    expect(pageText()).toContain('No warning signs: FINE.');
    expect(pageText()).toContain('Too little history to judge: NEW.');
  });

  it('says when nothing is flagged', () => {
    show(<SafetySignals rows={[{ symbol: 'FINE', safety: signal('ok') }]} />);
    expect(pageText()).toContain('No warning signs among the holdings checked.');
  });
});

describe('data table', () => {
  const rows = ['b', 'a', 'c'].map((name, i) => ({ name, n: i }));
  const table = () =>
    show(
      <DataTable
        rows={rows}
        rowKey={(r) => r.name}
        search={(r) => r.name}
        filters={[{ label: 'Size', options: [{ label: 'Big', test: (r) => r.n > 0 }] }]}
        limit={2}
        columns={[
          { label: 'Name', value: (r) => r.name, cell: (r) => r.name },
          { label: 'Number', value: (r) => r.n, cell: (r) => r.n },
        ]}
      />,
    );
  const names = () => screen.getAllByRole('rowheader').map((c) => c.textContent);

  it('sorts text upward and numbers downward, within its limit', async () => {
    const { user } = table();
    expect(names()).toEqual(['b', 'a']);
    expect(pageText()).toContain('Showing 2 of 3.');
    await user.click(button(/^Name/));
    expect(names()).toEqual(['a', 'b']);
    await user.click(button(/^Number/));
    expect(names()).toEqual(['c', 'a']);
  });

  it('filters, searches and resets', async () => {
    const { user } = table();
    fireEvent.change(screen.getByRole('combobox', { name: 'Size' }), { target: { value: 'Big' } });
    expect(names()).toEqual(['a', 'c']);
    expect(pageText()).toContain('Showing 2 of 2 matching (3 in all).');
    await user.type(box('Search'), 'zzz');
    expect(pageText()).toContain('Nothing matches.');
    await user.click(button('Reset'));
    expect(names()).toEqual(['b', 'a']);
  });
});

describe('theme toggle', () => {
  it('changes the color scheme', async () => {
    function Current() {
      return <p>scheme: {useMantineColorScheme().colorScheme}</p>;
    }
    const { user } = show(
      <>
        <ThemeToggle />
        <Current />
      </>,
    );
    await user.click(screen.getByRole('radio', { name: 'Dark theme' }));
    expect(pageText()).toContain('scheme: dark');
  });
});
