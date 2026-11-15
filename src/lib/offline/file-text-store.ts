import { Directory, File, Paths } from 'expo-file-system';

import { isSafeName, type TextStore } from '@/data/offline/text-store';

const FOLDER = 'medify-offline';
const TEMP = '.tmp';

function checked(name: string): string {
  if (!isSafeName(name)) throw new Error('Unsafe offline file name');
  return name;
}

/**
 * Offline files on the phone (it-11 D13), in the app's private storage via the
 * expo-file-system File API (SDK 58). `document` is kept by the system (the queue); `cache`
 * may be cleared by it (the saved Today list). A write goes to a temporary file first and is
 * then moved over the old one, so a crash mid-write never leaves half a queue.
 * Excluded from unit coverage; exercised in the phone walkthrough.
 */
export function fileTextStore(location: 'document' | 'cache'): TextStore {
  const folder = new Directory(location === 'document' ? Paths.document : Paths.cache, FOLDER);
  const ensureFolder = () => {
    if (!folder.exists) folder.create({ idempotent: true, intermediates: true });
  };
  return {
    read: async (name) => {
      const file = new File(folder, checked(name));
      return file.exists ? file.text() : null;
    },
    write: async (name, text) => {
      ensureFolder();
      const target = new File(folder, checked(name));
      const temp = new File(folder, `${checked(name)}${TEMP}`);
      if (temp.exists) temp.delete();
      temp.create();
      await temp.write(text);
      temp.move(target, { overwrite: true });
    },
    remove: async (name) => {
      const file = new File(folder, checked(name));
      if (file.exists) file.delete();
    },
    list: async () => {
      if (!folder.exists) return [];
      return folder
        .list()
        .filter((entry): entry is File => entry instanceof File && !entry.name.endsWith(TEMP))
        .map((entry) => entry.name);
    },
  };
}
