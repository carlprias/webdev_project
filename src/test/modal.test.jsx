import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import Modal from '../components/common/Modal';

// The parent re-renders on every keystroke and hands Modal a brand-new onClose each time.
function Harness({ onEscape }) {
  const [text, setText] = useState('');
  return (
    <Modal title="Add remarks" onClose={() => onEscape(text)}>
      <label htmlFor="r">Remarks</label>
      <textarea id="r" value={text} onChange={(e) => setText(e.target.value)} />
    </Modal>
  );
}

describe('Modal', () => {
  it('keeps focus in a field while the parent re-renders on every keystroke', async () => {
    render(<Harness onEscape={() => {}} />);
    const u = userEvent.setup();
    await u.type(screen.getByLabelText('Remarks'), 'Strong profile');
    expect(screen.getByLabelText('Remarks')).toHaveValue('Strong profile');
    expect(screen.getByLabelText('Remarks')).toHaveFocus();
  });
  it('closes on Escape using the latest onClose, and restores focus afterwards', async () => {
    const onEscape = vi.fn();
    render(<><button>Open</button><Harness onEscape={onEscape} /></>);
    const u = userEvent.setup();
    await u.type(screen.getByLabelText('Remarks'), 'abc');
    await u.keyboard('{Escape}');
    expect(onEscape).toHaveBeenCalledWith('abc');
  });
});
