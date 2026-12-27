import type { Profile } from '@fit-track/contracts';
import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Card, Page } from '../../components/ui.tsx';
import { ApiError, fetchProfiles, saveProfile } from '../../data/api.ts';
import { isIPhoneBrowser } from '../../data/device.ts';
import { useI18n } from '../../i18n.ts';
import { InstallHint } from './ProfilePage.tsx';

export function ProfileChoice({ onChoose }: { onChoose: (profile: Profile) => void }) {
  const { t } = useI18n();
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState('');

  useEffect(() => {
    let active = true;
    fetchProfiles().then(
      (found) => {
        if (!active) return;
        setProfiles(found);
        setProblem(null);
      },
      (error: unknown) => {
        if (active) setProblem(error instanceof ApiError ? error.problem : 'server_error');
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  async function create(event: { preventDefault: () => void }) {
    event.preventDefault();
    try {
      onChoose(await saveProfile({ id: crypto.randomUUID(), name }));
    } catch (error) {
      setProblem(error instanceof ApiError ? error.problem : 'server_error');
    }
  }

  const message = {
    offline: t.noServer,
    host_not_allowed: t.hostNotAllowed,
  }[problem ?? ''];

  return (
    <Page title={t.whoTrains}>
      {isIPhoneBrowser() && (
        <div className="mb-6">
          <InstallHint />
        </div>
      )}
      {problem && (
        <Card className="mb-6 p-4">
          <p role="alert" className="font-semibold">
            {message ?? t.requestFailed}
          </p>
          {problem === 'offline' && <p className="text-sm text-muted">{t.noServerHint}</p>}
          <Button className="mt-3" onClick={() => setAttempt((count) => count + 1)}>
            {t.retry}
          </Button>
        </Card>
      )}
      {profiles && profiles.length > 0 && (
        <Card className="mb-6 divide-y divide-line">
          {profiles.map((profile) => (
            <button
              key={profile.id}
              type="button"
              onClick={() => onChoose(profile)}
              className="flex min-h-16 w-full items-center justify-between px-4 text-left text-lg font-semibold"
            >
              {profile.name}
              <ChevronRight aria-hidden className="size-5 text-muted" />
            </button>
          ))}
        </Card>
      )}
      {profiles && (
        <Card>
          <form onSubmit={create} className="flex items-center gap-2 p-2 pl-4">
            <input
              aria-label={t.newProfile}
              placeholder={t.newProfile}
              className="min-h-11 min-w-0 flex-1 bg-transparent text-lg"
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Button type="submit" disabled={name.trim() === ''}>
              {t.create}
            </Button>
          </form>
        </Card>
      )}
    </Page>
  );
}
