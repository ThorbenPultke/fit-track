import {
  agentSchema,
  apiErrorSchema,
  epochChangedSchema,
  healthSchema,
  newAgentSchema,
  profileSchema,
  syncResponseSchema,
  updateStatusSchema,
  type Agent,
  type AgentInput,
  type NewAgent,
  type Profile,
  type UpdateStatus,
  type updateActions,
  type CloudConnect,
} from '@fit-track/contracts';
import type { SyncTransport } from '@fit-track/sync';
import { z } from 'zod';

export type ApiProblem =
  'offline' | 'server_error' | 'host_not_allowed' | 'outdated' | 'profile_deleted';

export class ApiError extends Error {
  readonly problem: ApiProblem;

  constructor(problem: ApiProblem, options?: ErrorOptions) {
    super(problem, options);
    this.problem = problem;
  }
}

const TIMEOUT_MS = 10_000;

async function request(
  path: string,
  method = 'GET',
  body?: unknown,
  timeout = TIMEOUT_MS,
): Promise<Response> {
  try {
    return await fetch(`/api${path}`, {
      method,
      signal: AbortSignal.timeout(timeout),
      ...(body !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    throw new ApiError('offline', { cause: error });
  }
}

function problemOf(response: Response): ApiProblem {
  if (response.status === 403) return 'host_not_allowed';
  if (response.status === 426) return 'outdated';
  // The proxy answers with these while the server itself is down.
  if ([502, 503, 504].includes(response.status)) return 'offline';
  return 'server_error';
}

async function parse<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  if (!response.ok) throw new ApiError(problemOf(response));
  try {
    return schema.parse(await response.json());
  } catch (error) {
    throw new ApiError('server_error', { cause: error });
  }
}

export async function fetchProfiles(): Promise<Profile[]> {
  return parse(await request('/profiles'), z.array(profileSchema));
}

export async function saveProfile(profile: Profile): Promise<Profile> {
  const response = await request(`/profiles/${profile.id}`, 'PUT', { name: profile.name });
  return parse(response, profileSchema);
}

export async function deleteProfile(id: string): Promise<void> {
  const response = await request(`/profiles/${id}`, 'DELETE');
  if (!response.ok) throw new ApiError(problemOf(response));
}

export async function fetchAgents(profileId: string): Promise<Agent[]> {
  return parse(await request(`/profiles/${profileId}/agents`), z.array(agentSchema));
}

export async function createAgent(profileId: string, agent: AgentInput): Promise<NewAgent> {
  return parse(await request(`/profiles/${profileId}/agents`, 'POST', agent), newAgentSchema);
}

export async function deleteAgent(profileId: string, id: string): Promise<void> {
  const response = await request(`/profiles/${profileId}/agents/${id}`, 'DELETE');
  if (!response.ok) throw new ApiError(problemOf(response));
}

export async function fetchVersion(): Promise<string> {
  return (await parse(await request('/health'), healthSchema)).version;
}

export async function fetchUpdates(): Promise<UpdateStatus> {
  return parse(await request('/updates'), updateStatusSchema);
}

export async function runUpdateAction(
  action: (typeof updateActions)[number],
): Promise<UpdateStatus> {
  // Backups of years of training can take a while.
  return parse(await request(`/updates/${action}`, 'POST', undefined, 60_000), updateStatusSchema);
}

export async function connectCloud(connection: CloudConnect): Promise<UpdateStatus> {
  const response = await request('/updates/cloud-connect', 'POST', connection, 60_000);
  return parse(response, updateStatusSchema);
}

export function createTransport(profile: Profile): SyncTransport {
  return {
    async sync(body) {
      const response = await request(`/profiles/${profile.id}/sync`, 'POST', body);
      if (response.status === 409) {
        const { epoch } = epochChangedSchema.parse(await response.json());
        return { kind: 'epoch_changed', epoch };
      }
      if (response.status === 404) {
        const answer = apiErrorSchema.safeParse(await response.json().catch(() => null));
        const deleted = answer.data?.code === 'profile_not_found';
        throw new ApiError(deleted ? 'profile_deleted' : 'server_error');
      }
      return { kind: 'ok', response: await parse(response, syncResponseSchema) };
    },
    async ensureProfile() {
      const known = await fetchProfiles();
      if (!known.some(({ id }) => id === profile.id)) await saveProfile(profile);
    },
  };
}
