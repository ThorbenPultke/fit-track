import {
  cloudConnectSchema,
  cloudProviders,
  type CloudProvider,
  type CloudStatus,
  type UpdateStatus,
} from '@fit-track/contracts';
import { useId, useState } from 'react';
import { Button } from '../../components/ui.tsx';
import { connectCloud, runUpdateAction } from '../../data/api.ts';
import { useI18n } from '../../i18n.ts';

const HELP = 'https://github.com/ThorbenPultke/fit-track#';

const SERVICES = {
  google: {
    name: 'Google Drive',
    company: 'Google',
    example: '0000-xxxx.apps.googleusercontent.com',
    help: `${HELP}backups-in-google-drive`,
  },
  onedrive: {
    name: 'OneDrive',
    company: 'Microsoft',
    example: '00000000-0000-0000-0000-000000000000',
    help: `${HELP}backups-in-onedrive`,
  },
};

export function CloudPanel(props: {
  cloud: CloudStatus;
  onStatus: (status: UpdateStatus) => void;
}) {
  const { cloud, onStatus } = props;
  const { t, locale } = useI18n();
  const inputId = useId();
  const [choice, setChoice] = useState<CloudProvider | null>(null);
  const [clientId, setClientId] = useState(cloud.clientId ?? '');
  const [clientSecret, setClientSecret] = useState('');
  const [working, setWorking] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const { state, code, lastUpload } = cloud;
  const provider = state === 'off' ? choice : cloud.provider;
  const service = provider && SERVICES[provider];
  // Google shows the secret only once, so the server still knows it when the sign-in has expired.
  const secretKept = state === 'expired' && clientId === cloud.clientId;
  const connection = cloudConnectSchema.safeParse({
    provider,
    clientId,
    ...(clientSecret && { clientSecret }),
  });
  const complete = provider !== 'google' || clientSecret !== '' || secretKept;

  async function run(work: () => Promise<UpdateStatus>) {
    setWorking(true);
    setUnreachable(false);
    try {
      onStatus(await work());
      setClientSecret('');
    } catch {
      setUnreachable(true);
    }
    setWorking(false);
  }
  const connect = async () => {
    if (connection.success) await run(() => connectCloud(connection.data));
  };
  const disconnect = (
    <Button
      variant="plain"
      className="-ml-5"
      disabled={working}
      onClick={() => void run(() => runUpdateAction('cloud-disconnect'))}
    >
      {state === 'connecting' ? t.cloudCancel : t.cloudDisconnect}
    </Button>
  );

  return (
    <div className="p-4">
      <p className="font-semibold">{state === 'off' ? t.cloudTitle : service?.name}</p>
      {state === 'connected' && (
        <p>
          {t.cloudFiles(cloud.files)}
          {lastUpload &&
            ` · ${new Date(lastUpload).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}`}
        </p>
      )}
      {state === 'expired' && service && (
        <p role="alert" className="text-danger">
          {t.cloudExpired(service.company)}
        </p>
      )}
      {(unreachable || (cloud.failed && state !== 'expired')) && (
        <p role="alert" className="text-sm text-danger">
          {state !== 'connected'
            ? t.cloudConnectFailed
            : provider === 'google' && !lastUpload
              ? t.cloudFirstUploadFailed
              : t.cloudUploadFailed}
        </p>
      )}
      {code && service && (
        <>
          <p className="pt-1">{t.cloudCode(service.company)}</p>
          <p className="py-2 text-3xl font-bold tracking-widest select-all">{code.userCode}</p>
          <a
            href={code.url}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-12 items-center justify-center rounded-full bg-accent font-semibold text-on-accent"
          >
            {t.cloudOpen(service.company)}
          </a>
        </>
      )}
      {(state === 'connected' || state === 'connecting') && disconnect}
      {state === 'off' && (
        <>
          <p className="text-sm text-muted">{t.cloudHint}</p>
          <div className="flex gap-2 pt-3">
            {cloudProviders.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={choice === id}
                onClick={() => {
                  setChoice(choice === id ? null : id);
                  setClientId('');
                  setClientSecret('');
                }}
                className="min-h-11 flex-1 rounded-full bg-canvas px-4 font-medium aria-pressed:bg-accent aria-pressed:text-on-accent"
              >
                {SERVICES[id].name}
              </button>
            ))}
          </div>
        </>
      )}
      {(state === 'expired' || state === 'off') && provider && service && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void connect();
          }}
        >
          <label htmlFor={inputId} className="block pt-2 text-sm text-muted">
            {t.cloudClientId[provider]}
          </label>
          <input
            id={inputId}
            value={clientId}
            onChange={(event) => setClientId(event.target.value.trim())}
            placeholder={service.example}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-h-12 w-full bg-transparent"
          />
          {provider === 'google' && (
            <>
              <label htmlFor={`${inputId}-secret`} className="block pt-2 text-sm text-muted">
                {t.cloudClientSecret}
              </label>
              <input
                id={`${inputId}-secret`}
                value={clientSecret}
                onChange={(event) => setClientSecret(event.target.value.trim())}
                placeholder={secretKept ? t.cloudSecretKept : 'GOCSPX-…'}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="min-h-12 w-full bg-transparent"
              />
            </>
          )}
          <a
            href={service.help}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 items-center text-accent"
          >
            {t.cloudHelp}
          </a>
          <Button
            type="submit"
            className="mt-2 w-full"
            disabled={working || !connection.success || !complete}
          >
            {t.cloudConnect(service.name)}
          </Button>
          {state === 'expired' && disconnect}
        </form>
      )}
    </div>
  );
}
