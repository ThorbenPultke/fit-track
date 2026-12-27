import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows the server version when connected', async () => {
  const health = { status: 'ok', database: 'up', version: '1.2.3' };
  vi.stubGlobal('fetch', async () => Response.json(health));
  render(<App />);
  expect(await screen.findByText('Version 1.2.3')).toBeDefined();
});

it('says so when the server cannot be reached', async () => {
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('Failed to fetch');
  });
  render(<App />);
  expect(await screen.findByText('Server not reachable')).toBeDefined();
});
