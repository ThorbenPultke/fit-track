import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Card, Page, SectionTitle, Switch } from '../../components/ui.tsx';
import { ApiError, fetchVersion, saveProfile } from '../../data/api.ts';
import { isIPhoneBrowser } from '../../data/device.ts';
import { changeSettings, useSettings } from '../../data/settings.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { DeleteProfile, useProfileDeleted } from './DeleteProfile.tsx';
import { UpdatesSection } from './UpdatesSection.tsx';
import { useSyncText } from './use-sync-text.ts';

export function ProfilePage() {
  const { t, locale } = useI18n();
  const { store, sync, setProfile } = useSession();
  const { text } = useSyncText();
  const deleted = useProfileDeleted();
  const meta = useLiveQuery(() => store.db.meta.get('meta'), [store]);
  const version = useServerVersion();
  const lastSynced = meta?.lastSyncedAt
    ? t.lastSynced(
        new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
          meta.lastSyncedAt,
        ),
      )
    : t.neverSynced;

  return (
    <Page title={t.profile}>
      {/* Saving a name would create the deleted profile again, but without its data. */}
      {!deleted && <RenameForm />}
      <Card className="mt-6 divide-y divide-line">
        <Link to="/exercises" className="flex min-h-14 items-center justify-between px-4">
          {t.exercises}
          <ChevronRight aria-hidden className="size-5 text-muted" />
        </Link>
        <Link to="/import" className="flex min-h-14 items-center justify-between px-4">
          {t.importData}
          <ChevronRight aria-hidden className="size-5 text-muted" />
        </Link>
        <Link to="/agents" className="flex min-h-14 items-center justify-between px-4">
          {t.agents}
          <ChevronRight aria-hidden className="size-5 text-muted" />
        </Link>
      </Card>
      <SettingsCard />
      {isIPhoneBrowser() && <InstallHint />}
      <SectionTitle>{t.sync}</SectionTitle>
      <Card className="p-4">
        <p className="font-semibold" role="status">
          {text}
        </p>
        <p className="text-sm text-muted">{lastSynced}</p>
        <Button variant="plain" className="-ml-5" onClick={sync.requestSync}>
          {t.syncNow}
        </Button>
      </Card>
      <Card className="mt-6 divide-y divide-line">
        <div>
          {' '}
          <Button variant="plain" className="w-full text-left" onClick={() => setProfile(null)}>
            {t.switchProfile}
          </Button>
        </div>
        <div>
          <DeleteProfile />
        </div>
      </Card>
      <UpdatesSection />
      {version && <p className="p-4 text-center text-sm text-muted">Fit-Track {version}</p>}
    </Page>
  );
}

function SettingsCard() {
  const { t } = useI18n();
  const settings = useSettings();
  return (
    <>
      <SectionTitle>{t.settings}</SectionTitle>
      <Card className="divide-y divide-line">
        <Switch
          label={t.showCoach}
          checked={settings.showCoach}
          onChange={(showCoach) => changeSettings({ showCoach })}
        />
        <Switch
          label={t.showHints}
          hint={t.showHintsHint}
          checked={settings.showHints}
          onChange={(showHints) => changeSettings({ showHints })}
        />
        <Switch
          label={t.previewRecap}
          hint={t.previewRecapHint}
          checked={settings.previewRecap}
          onChange={(previewRecap) => changeSettings({ previewRecap })}
        />
      </Card>
    </>
  );
}

export function InstallHint() {
  const { t } = useI18n();
  return (
    <Card className="mt-6 p-4">
      <p className="font-semibold">{t.install}</p>
      <p className="text-sm text-muted">{t.installHint}</p>
    </Card>
  );
}

function RenameForm() {
  const { t } = useI18n();
  const { profile, setProfile } = useSession();
  const [name, setName] = useState(profile.name);
  const [error, setError] = useState<string | null>(null);
  const changed = name.trim() !== '' && name.trim() !== profile.name;

  async function submit(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (!changed) return;
    try {
      setProfile(await saveProfile({ id: profile.id, name }));
      setError(null);
    } catch (cause) {
      const offline = cause instanceof ApiError && cause.problem === 'offline';
      setError(offline ? t.noServer : t.requestFailed);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex items-center gap-2 p-2 pl-4">
        <input
          aria-label={t.name}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-xl font-semibold"
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        {changed && <Button type="submit">{t.save}</Button>}
      </form>
      {error && (
        <p role="alert" className="px-4 pb-3 text-sm text-danger">
          {error}
        </p>
      )}
    </Card>
  );
}

function useServerVersion() {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetchVersion().then(
      (value) => active && setVersion(value),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  return version;
}
