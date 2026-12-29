import type { Agent, NewAgent } from '@fit-track/contracts';
import { useNavigate } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Card, Page, SectionTitle } from '../../components/ui.tsx';
import { ApiError, createAgent, deleteAgent, fetchAgents } from '../../data/api.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';

export function AgentsPage() {
  const { t, locale } = useI18n();
  const { profile } = useSession();
  const navigate = useNavigate();
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [created, setCreated] = useState<NewAgent | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAgents(profile.id).then(
      (found) => active && setAgents(found),
      () => active && setError(t.noServer),
    );
    return () => {
      active = false;
    };
  }, [profile.id, t]);

  async function run(work: () => Promise<void>) {
    setWorking(true);
    setError(null);
    try {
      await work();
      setAgents(await fetchAgents(profile.id));
    } catch (cause) {
      const offline = cause instanceof ApiError && cause.problem === 'offline';
      setError(offline ? t.noServer : t.requestFailed);
    } finally {
      setWorking(false);
    }
  }

  const time = (value: string) =>
    new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <Page title={t.agents}>
      <Button variant="plain" className="-ml-4" onClick={() => void navigate({ to: '/coach' })}>
        <ChevronLeft aria-hidden className="inline size-5" />
        {t.coach}
      </Button>
      <Card className="mt-2 p-4">
        <p>{t.agentsIntro}</p>
        <p className="pt-2 text-sm text-warning">{t.agentsPrivacy}</p>
      </Card>
      {error && (
        <p role="alert" className="px-4 pt-4 text-danger">
          {error}
        </p>
      )}
      {created && <Connection created={created} onDone={() => setCreated(null)} />}
      {!created && (
        <Card className="mt-4">
          <form
            className="flex items-center gap-2 p-2 pl-4"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
                setCreated(await createAgent(profile.id, { name: name.trim(), timeZone }));
                setName('');
              });
            }}
          >
            <input
              aria-label={t.agentName}
              placeholder={t.agentName}
              maxLength={60}
              className="min-h-11 min-w-0 flex-1 bg-transparent placeholder:text-muted"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Button type="submit" disabled={working || name.trim() === ''}>
              {t.connectAgent}
            </Button>
          </form>
        </Card>
      )}
      {agents && agents.length > 0 && (
        <>
          <SectionTitle>{t.connectedAgents}</SectionTitle>
          <Card className="divide-y divide-line">
            {agents.map((agent) => (
              <div key={agent.id} className="flex items-center gap-2 py-2 pr-1 pl-4">
                <p className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{agent.name}</span>
                  <span className="block text-sm text-muted">
                    {agent.lastUsedAt ? t.agentLastUsed(time(agent.lastUsedAt)) : t.neverUsed}
                  </span>
                </p>
                <Button
                  variant="danger"
                  disabled={working}
                  aria-label={t.removeAgentNamed(agent.name)}
                  onClick={() =>
                    void run(async () => {
                      await deleteAgent(profile.id, agent.id);
                      if (created?.agent.id === agent.id) setCreated(null);
                    })
                  }
                >
                  {t.removeAgent}
                </Button>
              </div>
            ))}
          </Card>
        </>
      )}
    </Page>
  );
}

function Connection({ created, onDone }: { created: NewAgent; onDone: () => void }) {
  const { t } = useI18n();
  const url = `${window.location.origin}/api/mcp`;
  const headers = { Authorization: `Bearer ${created.token}` };
  const config = JSON.stringify(
    { mcpServers: { 'fit-track': { type: 'http', url, headers } } },
    null,
    2,
  );
  return (
    <Card className="mt-4 p-4">
      <p className="font-semibold">{t.agentReady(created.agent.name)}</p>
      <p className="text-sm text-muted">{t.tokenOnce}</p>
      <CopyField label={t.agentAddress} value={url} />
      <CopyField label={t.agentToken} value={created.token} />
      <CopyField label={t.agentConfig} value={config} />
      <p className="pt-3 text-sm text-muted">{t.agentConfigHint}</p>
      <Button className="mt-4 w-full" onClick={onDone}>
        {t.agentDone}
      </Button>
    </Card>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  // Browsers offer the clipboard only over HTTPS.
  const canCopy = 'clipboard' in navigator;
  return (
    <div className="pt-4">
      <div className="flex min-h-11 items-center justify-between">
        <span className="text-sm text-muted">{label}</span>
        {canCopy && (
          <Button
            variant="plain"
            className="-mr-5"
            aria-label={t.copyNamed(label)}
            onClick={() =>
              void navigator.clipboard.writeText(value).then(
                () => setCopied(true),
                () => undefined,
              )
            }
          >
            {copied ? t.copied : t.copy}
          </Button>
        )}
      </div>
      <pre
        aria-label={label}
        className="rounded-xl bg-canvas p-3 text-sm break-all whitespace-pre-wrap select-all"
      >
        {value}
      </pre>
    </div>
  );
}
