import { healthSchema } from '@fit-track/contracts';
import { useEffect, useState } from 'react';

type Connection = { state: 'checking' | 'offline' } | { state: 'online'; version: string };

async function checkConnection(signal: AbortSignal): Promise<Connection> {
  const response = await fetch('/api/health', { signal });
  const health = healthSchema.parse(await response.json());
  return health.status === 'ok'
    ? { state: 'online', version: health.version }
    : { state: 'offline' };
}

/** Placeholder until milestone 2 brings the real app shell. */
export function App() {
  const [connection, setConnection] = useState<Connection>({ state: 'checking' });

  useEffect(() => {
    const controller = new AbortController();
    checkConnection(controller.signal)
      .then(setConnection)
      .catch(() => {
        if (!controller.signal.aborted) setConnection({ state: 'offline' });
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <h1 className="text-4xl font-bold tracking-tight">Fit-Track</h1>
      <section className="mt-6 rounded-3xl bg-surface p-5" role="status">
        {connection.state === 'checking' && <p className="text-muted">Checking server…</p>}
        {connection.state === 'offline' && <p>Server not reachable</p>}
        {connection.state === 'online' && (
          <>
            <p className="font-semibold text-accent">Server connected</p>
            <p className="text-sm text-muted">Version {connection.version}</p>
          </>
        )}
      </section>
    </main>
  );
}
