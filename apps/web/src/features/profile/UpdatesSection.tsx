import type { UpdateStatus } from '@fit-track/contracts';
import { useCallback, useEffect, useState } from 'react';
import { Button, Card, SectionTitle } from '../../components/ui.tsx';
import { fetchUpdates, runUpdateAction } from '../../data/api.ts';
import { useI18n } from '../../i18n.ts';
import { OneDrivePanel } from './OneDrivePanel.tsx';
import { parseNotes } from './release-notes.ts';

const POLL_MS = 2_000;

/** Hidden while the server cannot be reached, except during an update, when that is expected. */
export function UpdatesSection() {
  const { t, locale } = useI18n();
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [working, setWorking] = useState<'check' | 'backup' | null>(null);
  const phase = status?.phase ?? null;
  // Something is going on that this page did not start or that ends by itself.
  const cloud = status?.cloud;
  const firstUpload = cloud?.state === 'connected' && cloud.files === 0 && !cloud.failed;
  const waiting = phase !== null || cloud?.state === 'connecting' || firstUpload;

  const load = useCallback(() => {
    fetchUpdates().then(setStatus, () => undefined);
  }, []);

  useEffect(load, [load]);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, load]);

  async function run(action: 'check' | 'backup' | 'update') {
    if (action !== 'update') setWorking(action);
    try {
      setStatus(await runUpdateAction(action));
    } catch {
      load();
    }
    setWorking(null);
  }

  if (!status) return null;
  const { latest, last, backup } = status;
  const troubled = last && last.result !== 'updated' && (latest === last.version || !latest);
  return (
    <>
      <SectionTitle>{t.updates}</SectionTitle>
      <Card className="divide-y divide-line">
        <div className="p-4">
          <p className="font-semibold" role="status">
            {phase
              ? t.updatePhases[phase]
              : latest
                ? t.versionAvailable(latest)
                : status.checkFailed
                  ? t.checkFailed
                  : t.upToDate}
          </p>
          {phase && <p className="text-sm text-muted">{t.updateMeanwhile}</p>}
          {!phase && troubled && (
            <p role="alert" className="text-sm text-danger">
              {last.result === 'failed'
                ? t.updateFailed(last.version)
                : t.updateRolledBack(last.version)}
            </p>
          )}
          {!phase && status.action === 'manual' && <p className="text-sm">{t.updateManual}</p>}
          {!phase && status.action === 'pinned' && <p className="text-sm">{t.updatePinned}</p>}
          {status.notes.length > 0 && <ReleaseNotes notes={status.notes} />}
          {!phase && status.action === 'update' && (
            <Button className="mt-3 w-full" onClick={() => void run('update')}>
              {t.installUpdate}
            </Button>
          )}
          {!phase && !latest && (
            <Button
              variant="plain"
              className="-ml-5"
              disabled={working !== null}
              onClick={() => void run('check')}
            >
              {t.checkNow}
            </Button>
          )}
        </div>
        <div className="p-4">
          <p className={status.backupFailed ? 'text-danger' : undefined}>
            {status.backupFailed
              ? t.backupFailed
              : backup
                ? t.lastBackup(
                    new Date(backup.at).toLocaleString(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  )
                : t.noBackup}
          </p>
          <Button
            variant="plain"
            className="-ml-5"
            disabled={working !== null || phase !== null}
            onClick={() => void run('backup')}
          >
            {t.backupNow}
          </Button>
        </div>
        {status.cloud && <OneDrivePanel cloud={status.cloud} onStatus={setStatus} />}
      </Card>
    </>
  );
}

function ReleaseNotes({ notes }: { notes: UpdateStatus['notes'] }) {
  const { t } = useI18n();
  return (
    <details className="mt-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-accent">
        {t.releaseNotes}
      </summary>
      {notes.map(({ version, body }) => (
        <section key={version} className="pb-2">
          <h3 className="font-semibold">{version}</h3>
          {parseNotes(body).map((line, index) =>
            line.kind === 'heading' ? (
              <p key={index} className="text-sm text-muted">
                {line.text}
              </p>
            ) : (
              <p key={index}>• {line.text}</p>
            ),
          )}
        </section>
      ))}
    </details>
  );
}
