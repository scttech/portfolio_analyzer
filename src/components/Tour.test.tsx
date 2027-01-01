// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { STEPS } from '../lib/tour';
import { pageText, show } from '../test/render';
import Tour from './Tour';

const setup = (step: number) => {
  const onStep = vi.fn();
  const onEnd = vi.fn();
  return { ...show(<Tour step={step} onStep={onStep} onEnd={onEnd} />), onStep, onEnd };
};

describe('tour card', () => {
  it('moves with its buttons and the keyboard', async () => {
    const { user, onStep, onEnd } = setup(1);
    expect(pageText()).toContain(`Step 2 of ${STEPS.length}`);
    await user.click(screen.getByRole('button', { name: 'Next →' }));
    await user.click(screen.getByRole('button', { name: '← Back' }));
    await user.keyboard('{ArrowRight}{ArrowLeft}{Escape}');
    expect(onStep.mock.calls).toEqual([[2], [0], [2], [0]]);
    await user.click(screen.getByRole('button', { name: 'End the tour' }));
    expect(onEnd).toHaveBeenCalledTimes(2);
  });

  it('points at what it finds, and finishes at the end', async () => {
    document.body.insertAdjacentHTML('beforeend', '<button data-tour="settings">Settings</button>');
    const { user, onEnd } = setup(STEPS.length - 1);
    expect(await screen.findByText(STEPS[STEPS.length - 1].notes[0].text)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    expect(onEnd).toHaveBeenCalled();
    document.querySelector('[data-tour="settings"]')!.remove();
  });
});
