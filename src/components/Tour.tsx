import '@fontsource/caveat/400.css';
import '@fontsource/caveat/700.css';
import { useEffect, useRef, useState } from 'react';
import { arrowPaths, placeNote, ringPath, scrollFor, STEPS, washPath, type Box, type Target } from '../lib/tour';
import './Tour.css';

interface Props {
  step: number;
  onStep: (step: number) => void;
  onEnd: () => void;
}

const NOTE_WIDTH = 190;

/** The first match that is not in a hidden view. */
function find({ selector, text }: Target) {
  return [...document.querySelectorAll<HTMLElement>(selector)].find(
    (el) => !el.closest('[style*="display: none"]') && (!text || el.textContent!.toLowerCase().includes(text.toLowerCase())),
  );
}

const boxOf = (el: Element): Box => {
  // A heading or paragraph is as wide as its panel, so measure its words.
  let r = el.getBoundingClientRect();
  if (/^(H[1-6]|P)$/.test(el.tagName)) {
    const words = document.createRange();
    words.selectNodeContents(el);
    r = words.getBoundingClientRect?.() ?? r;
  }
  return { x: r.x, y: r.y, w: r.width, h: r.height };
};

export default function Tour({ step, onStep, onEnd }: Props) {
  const { title, body, notes } = STEPS[step];
  const last = step === STEPS.length - 1;
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [drawn, setDrawn] = useState<{ step: number; targets: (Box | undefined)[] }>({ step, targets: [] });

  // Views load and move as you go, so keep measuring.
  useEffect(() => {
    let frame = 0;
    let before = '';
    let scrolled = false;
    const measure = () => {
      const found = STEPS[step].notes.map((n) => find(n.target));
      if (!scrolled && found[0]) {
        scrolled = true;
        const boxes = found.filter((el) => !!el).map(boxOf);
        window.scrollTo({ top: scrollFor(boxes, window.innerHeight, window.scrollY) });
      }
      const targets = found.map((el) => el && boxOf(el));
      const now = JSON.stringify(targets);
      if (now !== before) {
        before = now;
        setDrawn({ step, targets });
      }
      frame = requestAnimationFrame(measure);
    };
    measure();
    next.current?.focus({ preventScroll: true });
    return () => cancelAnimationFrame(frame);
  }, [step]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEnd();
      if (e.key === 'ArrowRight' && !last) onStep(step + 1);
      if (e.key === 'ArrowLeft' && step > 0) onStep(step - 1);
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [step, last, onStep, onEnd]);

  const view = { w: window.innerWidth, h: window.innerHeight };
  // Nothing is drawn for what is off the screen; it appears when scrolled to.
  const targets = (drawn.step === step ? drawn.targets : []).map((t) => (t && t.y < view.h && t.y + t.h >= 0 ? t : undefined));

  // The card moves out of the way of what it is talking about.
  const first = targets[0];
  const low = first && first.y + first.h > view.h * 0.55;
  const wide = view.w > 600;
  const place = !low ? '' : wide && first.x + first.w / 2 > view.w / 2 ? ' left' : wide ? '' : ' top';
  const size = { w: Math.min(360, view.w - 32), h: card.current?.offsetHeight || view.h * 0.35 };
  const cardBox: Box = {
    x: place === ' left' ? 16 : view.w - size.w - 16,
    y: place === ' top' ? 16 : view.h - size.h - 16,
    ...size,
  };

  const taken: Box[] = [cardBox, ...targets.filter((t): t is Box => !!t)];
  const drawings = notes.map((note, i) => {
    const target = targets[i];
    if (!target) return undefined;
    const height = Math.ceil(note.text.length / 17) * 27 + 6;
    const box = placeNote(target, { w: NOTE_WIDTH, h: height }, view, taken);
    taken.push(box);
    return { note, box, ring: ringPath(target), arrow: arrowPaths(box, target), delay: i * 0.6 };
  });

  const ink = (d: string, delay: number) => <path d={d} pathLength={1} style={{ ['--delay' as string]: `${delay}s` }} />;

  return (
    <div className="tour">
      <svg aria-hidden>
        <path className="tour-wash" fillRule="evenodd" d={washPath(view, targets.filter((t): t is Box => !!t))} />
      </svg>
      <svg aria-hidden key={`ink-${step}`}>
        {drawings.map(
          (x) =>
            x && (
              <g key={x.note.text}>
                {ink(x.ring, x.delay)}
                {ink(x.arrow.shaft, x.delay + 0.35)}
                {ink(x.arrow.head, x.delay + 0.8)}
              </g>
            ),
        )}
      </svg>
      {drawings.map(
        (x) =>
          x && (
            <div
              key={`${step}-${x.note.text}`}
              className="tour-note"
              style={{ left: x.box.x, top: x.box.y, width: x.box.w, height: x.box.h, ['--delay' as string]: `${x.delay + 0.2}s` }}
            >
              <span>{x.note.text}</span>
            </div>
          ),
      )}

      <div ref={card} className={`tour-card${place}`} role="dialog" aria-label="Tour">
        <div className="tour-row">
          <span className="tour-count">
            Step {step + 1} of {STEPS.length}
          </span>
          <button type="button" className="tour-close" aria-label="End the tour" onClick={onEnd}>
            ✕
          </button>
        </div>
        <h2>{title}</h2>
        {body.map((p) => (
          <p key={p}>{p}</p>
        ))}
        <div className="tour-row">
          <button type="button" disabled={step === 0} onClick={() => onStep(step - 1)}>
            ← Back
          </button>
          <button type="button" className="primary" ref={next} onClick={last ? onEnd : () => onStep(step + 1)}>
            {last ? 'Finish' : 'Next →'}
          </button>
        </div>
      </div>
    </div>
  );
}
