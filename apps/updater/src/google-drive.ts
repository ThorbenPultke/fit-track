import { putParts, remoteBackups, type CloudService, type RemoteFile } from './cloud.ts';

export interface GoogleDriveUrls {
  login: string;
  api: string;
}

const FOLDER = 'application/vnd.google-apps.folder';

interface Page {
  files: { id: string; name: string; size?: string }[];
  nextPageToken?: string;
}

export const googleDrive = (urls: GoogleDriveUrls): CloudService => ({
  name: 'Google Drive',
  deviceUrl: `${urls.login}/device/code`,
  tokenUrl: `${urls.login}/token`,
  /** Only files that this app has created. The others do not even show up in a search. */
  scope: 'https://www.googleapis.com/auth/drive.file',
  open(call) {
    const files = `${urls.api}/drive/v3/files`;
    let folder: Promise<string> | undefined;

    async function search(q: string, pageToken?: string): Promise<Page> {
      const query = new URLSearchParams({
        q: `trashed = false and ${q}`,
        fields: 'nextPageToken,files(id,name,size)',
        orderBy: 'createdTime',
        pageSize: '1000',
        ...(pageToken && { pageToken }),
      });
      return (await (await call('GET', `${files}?${query}`)).json()) as Page;
    }

    /** There is only one folder of this app, so it is found again after being renamed or moved. */
    async function findFolder(): Promise<string> {
      const [found] = (await search(`mimeType = '${FOLDER}'`)).files;
      if (found) return found.id;
      const created = await call('POST', files, { name: 'Fit-Track', mimeType: FOLDER });
      return ((await created.json()) as { id: string }).id;
    }

    return {
      async list() {
        const found: RemoteFile[] = [];
        let token: string | undefined;
        do {
          const page = await search(`mimeType != '${FOLDER}'`, token);
          found.push(...remoteBackups(page.files));
          token = page.nextPageToken;
        } while (token);
        return found;
      },
      async put(name, data, replaces) {
        const upload = `${urls.api}/upload/drive/v3/files`;
        const query = 'uploadType=resumable&fields=id,size';
        // Google allows several files of the same name, so an existing one is named by its id.
        const session = replaces
          ? await call('PATCH', `${upload}/${replaces}?${query}`, {})
          : await call('POST', `${upload}?${query}`, {
              name,
              mimeType: 'application/octet-stream',
              parents: [await (folder ??= findFolder())],
            });
        const address = session.headers.get('location');
        if (!address) throw new Error('Google Drive gave no address for the upload');
        return putParts(address, data);
      },
      async remove(id) {
        await call('DELETE', `${files}/${id}`);
      },
    };
  },
});
