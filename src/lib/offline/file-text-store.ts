import { Directory, File, Paths } from 'expo-file-system';

import { isSafeName, type TextStore } from '@/data/offline/text-store';

import { createSerialWriter, isTempName, type AtomicFs } from './serial-writer';

const FOLDER = 'medify-offline';

function checked(name: string): string {
  if (!isSafeName(name)) throw new Error('Unsafe offline file name');
  return name;
}

/**
 * Offline files on the phone (it-11 D13), in the app's private storage via the
 * expo-file-system File API (SDK 58). `document` is kept by the system (the queue); `cache`
 * may be cleared by it (the saved Today list). Writes go through the serial writer (it-19 D4):
 * a temporary file per write, moved over the old one, one write per name at a time.
 * `File.move` returns a promise in SDK 58 and is awaited, so a failed move reaches the caller.
 * Excluded from unit coverage; the write rules are tested in `serial-writer.test.ts`.
 */
export function fileTextStore(location: 'document' | 'cache'): TextStore {
  const folder = new Directory(location === 'document' ? Paths.document : Paths.cache, FOLDER);
  const ensureFolder = () => {
    if (!folder.exists) folder.create({ idempotent: true, intermediates: true });
  };
  const fs: AtomicFs = {
    writeTemp: async (temp, text) => {
      ensureFolder();
      const file = new File(folder, temp);
      if (file.exists) file.delete();
      file.create();
      await file.write(text);
    },
    moveOver: async (temp, target) => {
      await new File(folder, temp).move(new File(folder, target), { overwrite: true });
    },
    removeIfExists: async (name) => {
      const file = new File(folder, name);
      if (file.exists) file.delete();
    },
  };
  const writer = createSerialWriter(fs);
  return {
    read: async (name) => {
      const file = new File(folder, checked(name));
      return file.exists ? file.text() : null;
    },
    write: (name, text) => writer.write(name, text),
    remove: async (name) => {
      const file = new File(folder, checked(name));
      if (file.exists) file.delete();
    },
    list: async () => {
      if (!folder.exists) return [];
      return folder
        .list()
        .filter((entry): entry is File => entry instanceof File && !isTempName(entry.name))
        .map((entry) => entry.name);
    },
  };
}
