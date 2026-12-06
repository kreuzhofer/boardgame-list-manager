import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AdminPage } from '../AdminPage';
import { ToastProvider } from '../../components/ToastProvider';
import { accountsApi, bggApi } from '../../api/client';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ account: { id: 'admin-1', role: 'admin' } }),
}));

vi.mock('../../hooks/useAdminSSE', () => ({ useAdminSSE: () => undefined }));

const BUTTON = 'Fehlende Vorschaubilder zurücksetzen';

describe('AdminPage: reset missing thumbnails', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(accountsApi, 'getAll').mockResolvedValue({ accounts: [] });
    vi.spyOn(bggApi, 'getImportStatus').mockRejectedValue(new Error('not needed'));
    vi.spyOn(bggApi, 'getEnrichmentStatus').mockRejectedValue(new Error('not needed'));
  });

  async function clickReset() {
    render(
      <ToastProvider>
        <AdminPage />
      </ToastProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: BUTTON }));
  }

  it.each([
    [0, 'Keine Markierungen vorhanden.'],
    [1, '1 Markierung gelöscht.'],
    [12, '12 Markierungen gelöscht.'],
  ])('reports the result when %i markers were cleared', async (cleared, message) => {
    vi.spyOn(bggApi, 'clearImageMarkers').mockResolvedValue({ cleared });

    await clickReset();

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('is disabled while the request is running', async () => {
    let finish: (result: { cleared: number }) => void = () => undefined;
    vi.spyOn(bggApi, 'clearImageMarkers').mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    await clickReset();

    expect(screen.getByRole('button', { name: BUTTON })).toBeDisabled();
    finish({ cleared: 2 });
    await waitFor(() => expect(screen.getByRole('button', { name: BUTTON })).toBeEnabled());
  });

  it('shows the error when the request fails', async () => {
    vi.spyOn(bggApi, 'clearImageMarkers').mockRejectedValue(new Error('Keine Verbindung'));

    await clickReset();

    expect(await screen.findByText('Fehler: Keine Verbindung')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: BUTTON })).toBeEnabled();
  });
});
