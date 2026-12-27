import { isDeepStrictEqual } from 'node:util';
import type { Container, Image } from './docker.ts';

/**
 * Describes a container with the same settings as `current` but a new image. Docker mixes the
 * image's own settings into the container, so those are taken out again: otherwise the new
 * container would keep, for example, the old image's version variable.
 */
export function withNewImage(current: Container, oldImage: Image, newImageId: string) {
  const defaults = oldImage.Config ?? {};
  const config = Object.fromEntries(
    Object.entries(current.Config).filter(
      ([key, value]) => key !== 'Hostname' && !isDeepStrictEqual(value, defaults[key]),
    ),
  );
  const imageEnv = new Set(defaults.Env ?? []);
  const imageLabels = defaults.Labels ?? {};
  const labels = Object.entries(current.Config.Labels ?? {}).filter(
    ([key, value]) => imageLabels[key] !== value && key !== 'com.docker.compose.replace',
  );

  return {
    ...config,
    // The usual name, such as …-web:latest, already points to the new image. Together with the
    // label it tells Compose that nothing is left to change.
    Image: current.Config.Image,
    Env: (current.Config.Env ?? []).filter((entry) => !imageEnv.has(entry)),
    Labels: { ...Object.fromEntries(labels), 'com.docker.compose.image': newImageId },
    HostConfig: current.HostConfig,
    NetworkingConfig: {
      EndpointsConfig: Object.fromEntries(
        Object.entries(current.NetworkSettings.Networks).map(([network, endpoint]) => [
          network,
          {
            Aliases: (endpoint.Aliases ?? []).filter((alias) => !current.Id.startsWith(alias)),
            DriverOpts: endpoint.DriverOpts ?? null,
          },
        ]),
      ),
    },
  };
}
