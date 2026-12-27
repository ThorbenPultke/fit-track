import { z } from 'zod';

const releaseSchema = z.object({
  tag_name: z.string(),
  draft: z.boolean(),
  prerelease: z.boolean(),
  body: z.string().nullable(),
  assets: z.array(z.object({ name: z.string(), browser_download_url: z.url() })),
});

export const services = ['server', 'web', 'updater'] as const;

/** Accepts images of this project only, by exact digest. */
export function manifestSchema(imagePrefix: string) {
  const image = (service: string) =>
    z.string().refine((value) => {
      const [name, digest] = value.split('@');
      return name === `${imagePrefix}-${service}` && /^sha256:[0-9a-f]{64}$/.test(digest ?? '');
    }, 'Unexpected image');
  return z.object({
    schema: z.literal(1),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    /** Raised when a release needs a new Compose file. */
    compose: z.number().int(),
    images: z.object({ server: image('server'), web: image('web'), updater: image('updater') }),
  });
}

export type Manifest = z.infer<ReturnType<typeof manifestSchema>>;

export interface Release {
  manifest: Manifest;
  notes: { version: string; body: string }[];
}

export function isNewer(version: string, than: string): boolean {
  const parts = (text: string) => text.split('.').map(Number);
  const [a, b] = [parts(version), parts(than)];
  for (let index = 0; index < 3; index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** The newest complete release after `current`, or null. */
export async function findRelease(
  releasesUrl: string,
  imagePrefix: string,
  current: string,
): Promise<Release | null> {
  const releases = z.array(releaseSchema).parse(await getJson(releasesUrl));
  const newer = releases
    .filter((release) => !release.draft && !release.prerelease)
    .map((release) => ({ ...release, version: release.tag_name.replace(/^v/, '') }))
    .filter(({ version }) => /^\d+\.\d+\.\d+$/.test(version) && isNewer(version, current))
    .toSorted((a, b) => (isNewer(a.version, b.version) ? -1 : 1));

  for (const [index, release] of newer.entries()) {
    // The manifest is attached last, so without it the images may still be missing.
    const asset = release.assets.find(({ name }) => name === 'release-manifest.json');
    if (!asset) continue;
    const manifest = manifestSchema(imagePrefix).parse(await getJson(asset.browser_download_url));
    if (manifest.version !== release.version) throw new Error('Manifest of another version');
    const notes = newer.slice(index).map(({ version, body }) => ({ version, body: body ?? '' }));
    return { manifest, notes };
  }
  return null;
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { 'user-agent': 'fit-track-updater' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}
