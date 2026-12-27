import type { CloudStatus, UpdateStatus } from '@fit-track/contracts';
import { useId, useState } from 'react';
import { Button } from '../../components/ui.tsx';
import { connectOneDrive, runUpdateAction } from '../../data/api.ts';
import { useI18n } from '../../i18n.ts';

const HELP = 'https://github.com/ThorbenPultke/fit-track#backups-in-onedrive';
const CLIENT_ID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

export function OneDrivePanel(props: {
  cloud: CloudStatus;
  onStatus: (status: UpdateStatus) => void;
}) {
  const { cloud, onStatus } = props;
  const { t, locale } = useI18n();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState(cloud.clientId ?? '');
  const [working, setWorking] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const { state, code, lastUpload } = cloud;

  async function run(work: () => Promise<UpdateStatus>) {
    setWorking(true);
    setUnreachable(false);
    try {
      onStatus(await work());
      setOpen(false);
    } catch {
      setUnreachable(true);
    }
    setWorking(false);
  }
  const connect = () => run(() => connectOneDrive(clientId.trim()));
  const disconnect = (
    <Button
      variant="plain"
      className="-ml-5"
      disabled={working}
      onClick={() => void run(() => runUpdateAction('cloud-disconnect'))}
    >
      {state === 'connecting' ? t.oneDriveCancel : t.oneDriveDisconnect}
    </Button>
  );

  return (
    <div className="p-4">
      <p className="font-semibold">OneDrive</p>
      {state === 'connected' && (
        <p>
          {t.oneDriveFiles(cloud.files)}
          {lastUpload &&
            ` · ${new Date(lastUpload).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}`}
        </p>
      )}
      {state === 'expired' && (
        <p role="alert" className="text-danger">
          {t.oneDriveExpired}
        </p>
      )}
      {(unreachable || (cloud.failed && state !== 'expired')) && (
        <p role="alert" className="text-sm text-danger">
          {state === 'connected' ? t.oneDriveUploadFailed : t.oneDriveConnectFailed}
        </p>
      )}
      {code && (
        <>
          <p className="pt-1">{t.oneDriveCode}</p>
          <p className="py-2 text-3xl font-bold tracking-widest select-all">{code.userCode}</p>
          <a
            href={code.url}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-12 items-center justify-center rounded-full bg-accent font-semibold text-on-accent"
          >
            {t.oneDriveOpen}
          </a>
        </>
      )}
      {(state === 'connected' || state === 'connecting') && disconnect}
      {state === 'off' && !open && (
        <>
          <p className="text-sm text-muted">{t.oneDriveHint}</p>
          <Button variant="plain" className="-ml-5" onClick={() => setOpen(true)}>
            {t.oneDriveConnect}
          </Button>
        </>
      )}
      {(state === 'expired' || (state === 'off' && open)) && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void connect();
          }}
        >
          <label htmlFor={inputId} className="block pt-2 text-sm text-muted">
            {t.oneDriveClientId}
          </label>
          <input
            id={inputId}
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            placeholder="00000000-0000-0000-0000-000000000000"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-h-12 w-full bg-transparent"
          />
          <a
            href={HELP}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 items-center text-accent"
          >
            {t.oneDriveHelp}
          </a>
          <Button
            type="submit"
            className="mt-2 w-full"
            disabled={working || !CLIENT_ID.test(clientId.trim())}
          >
            {t.oneDriveConnect}
          </Button>
          {state === 'expired' && disconnect}
        </form>
      )}
    </div>
  );
}
