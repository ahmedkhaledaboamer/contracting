import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import '../../lib/i18n';
import { store } from '../../store';
import { Dialog } from './Dialog';

const nextFrames = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

function renderDialog(body: React.ReactNode) {
  return render(
    <Provider store={store}>
      <Dialog open onClose={vi.fn()} title="Title">
        {body}
      </Dialog>
    </Provider>
  );
}

describe('Dialog focus', () => {
  it('moves focus to the first field when focus is outside the dialog', async () => {
    renderDialog(<input aria-label="first" />);
    await waitFor(() => expect(screen.getByLabelText('first')).toHaveFocus());
  });

  it('never takes focus from a field the user is already typing in', async () => {
    renderDialog(
      <>
        <input aria-label="first" />
        <input aria-label="second" />
      </>
    );
    const second = screen.getByLabelText('second');
    second.focus();
    await nextFrames();
    expect(second).toHaveFocus();
  });

  it('prefers an element marked for initial focus', async () => {
    renderDialog(
      <>
        <input aria-label="first" />
        <button type="button" data-autofocus>
          Confirm
        </button>
      </>
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus());
  });
});
