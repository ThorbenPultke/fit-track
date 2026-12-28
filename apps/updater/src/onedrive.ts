import { putParts, remoteBackups, type CloudService, type RemoteFile } from './cloud.ts';

export interface OneDriveUrls {
  login: string;
  graph: string;
}

const FOLDER = '/me/drive/special/approot';

export const oneDrive = (urls: OneDriveUrls): CloudService => ({
  name: 'OneDrive',
  deviceUrl: `${urls.login}/devicecode`,
  tokenUrl: `${urls.login}/token`,
  /** Only the folder that OneDrive creates for this app, not the other files. */
  scope: 'offline_access Files.ReadWrite.AppFolder',
  open: (call) => ({
    async list() {
      const files: RemoteFile[] = [];
      let next: string | undefined =
        `${urls.graph}${FOLDER}/children?$select=id,name,size&$top=200`;
      while (next) {
        const page = (await (await call('GET', next)).json()) as {
          value: { id: string; name: string; size: number }[];
          '@odata.nextLink'?: string;
        };
        files.push(...remoteBackups(page.value));
        next = page['@odata.nextLink'];
        if (next && !next.startsWith(`${urls.graph}/`)) throw new Error('Unexpected next page');
      }
      return files;
    },
    async put(name, data) {
      const session = `${urls.graph}${FOLDER}:/${name}:/createUploadSession`;
      const created = await call('POST', session, {
        item: { '@microsoft.graph.conflictBehavior': 'replace' },
      });
      const { uploadUrl } = (await created.json()) as { uploadUrl: string };
      return putParts(uploadUrl, data);
    },
    async remove(id) {
      await call('DELETE', `${urls.graph}/me/drive/items/${id}`);
    },
  }),
});
