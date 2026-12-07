import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { eventsApi, getActiveEventSlug } from '../../api/client';
import { EventProvider, useEvent } from '../EventContext';

const slugsSeen: (string | undefined)[] = [];

function Child() {
  const { slug } = useEvent();
  useEffect(() => {
    slugsSeen.push(getActiveEventSlug());
  }, [slug]);
  return null;
}

describe('EventProvider', () => {
  afterEach(() => vi.restoreAllMocks());

  it('already uses the token of the new event when switching events', async () => {
    const getBySlug = vi.spyOn(eventsApi, 'getBySlug').mockRejectedValue(new Error('egal'));
    const { rerender, unmount } = render(<EventProvider slug="sommer"><Child /></EventProvider>);
    rerender(<EventProvider slug="winter"><Child /></EventProvider>);
    await waitFor(() => expect(getBySlug).toHaveBeenCalledTimes(2));

    expect(slugsSeen).toEqual(['sommer', 'winter']);

    unmount();
    expect(getActiveEventSlug()).toBeUndefined();
  });
});
