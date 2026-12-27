// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { holding, pageText, show } from '../test/render';
import Gains from './Gains';
import IncomeSources from './IncomeSources';
import StressTest from './StressTest';

describe('gain and loss view', () => {
  it('totals the gain and yield on cost, and names what is left out', () => {
    show(<Gains holdings={[holding('KO', 10, 60, 2, { costPerShare: 40 }), holding('NOCOST', 1, 5, 1)]} />);
    expect(pageText()).toContain('+$200.00');
    expect(pageText()).toContain('+50.0%');
    expect(pageText()).toContain('5.00%');
    expect(pageText()).toContain('3.33% at today');
    expect(pageText()).toContain('Left out for lack of an average cost: NOCOST.');
    expect(screen.getByRole('row', { name: /^KO/ }).textContent).toBe('KO$400.00$600.00+$200.00+50.0%$20.003.33%5.00%');
  });

  it('calls a loss a loss', () => {
    show(<Gains holdings={[holding('DOWN', 5, 8, 1, { costPerShare: 10 })]} />);
    expect(pageText()).toContain("Loss");
    expect(pageText()).toContain("-$10.00");
    expect(pageText()).toContain("-20.0%");
  });

  it('says what it needs', () => {
    show(<Gains holdings={[holding('KO', 10, 60, 2)]} />);
    expect(pageText()).toContain('needs holdings with both a price and an average cost');
  });
});

describe('income sources view', () => {
  const list = [holding('A', 10, 10, 1), holding('B', 10, 30, 6), holding('C', 10, 10, 3), holding('E', 1, 10)];

  it('shows how much rests on the largest, and what a cut would cost', async () => {
    const { user } = show(<IncomeSources holdings={list} />);
    expect(pageText()).toContain("Largest payer");
    expect(pageText()).toContain("60%");
    expect(pageText()).toContain('1 holding has no dividend figure');
    expect(screen.getByRole('status').textContent).toContain('lose $50.00 a year, 50.0% of your income, leaving $50.00');
    await user.click(screen.getByRole('radio', { name: 'Largest' }));
    await user.click(screen.getByRole('radio', { name: 'to nothing' }));
    expect(screen.getByRole('status').textContent).toContain('lose $60.00 a year, 60.0% of your income, leaving $40.00. That is B.');
  });

  it('says when there is no income', () => {
    show(<IncomeSources holdings={[holding('E', 1, 10)]} />);
    expect(pageText()).toContain('No dividend income to break down yet.');
  });
});

describe('stress test view', () => {
  const list = [holding('KO', 10, 10, 6), holding('SPAXX', 100, 1, 0.6, { cash: true })];
  const figures = () => screen.getByRole('status').textContent;

  it('shows what a scenario does to value, income and the goal', async () => {
    const { user } = show(<StressTest holdings={list} incomeGoal={10} />);
    // A bear market: stock down 35%, its dividend 10%, and cash interest halved.
    expect(figures()).toContain('$165.00');
    expect(figures()).toContain('$84.00');
    expect(figures()).toContain('70%');
    expect(figures()).toContain('now 100%');
    await user.selectOptions(screen.getByLabelText('Scenario'), 'Severe crash');
    expect(figures()).toContain('$150.00');
    screen.getByRole('slider', { name: 'Stock prices change' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(figures()).toContain('$151.00');
    expect((screen.getByLabelText('Scenario') as HTMLSelectElement).value).toBe('custom');
    await user.click(screen.getByRole('checkbox'));
    expect(pageText()).toContain('None of these holdings has warning signs');
  });

  it('needs holdings, and says what is missing', () => {
    show(<StressTest holdings={[]} />);
    expect(pageText()).toContain('Add or import holdings');
    show(<StressTest holdings={[holding('NEW', 1)]} />);
    expect(pageText()).toContain('Holdings missing a price: 1. Missing a dividend: 1.');
  });
});
