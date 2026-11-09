import * as SecureStore from 'expo-secure-store';

import {
  chunkKey,
  formatPointer,
  joinChunks,
  nextGeneration,
  parsePointer,
  pointerKey,
  splitIntoChunks,
  type ChunkPointer,
} from './chunking';

/**
 * Native session storage (plan D11): the Supabase session in the device keychain / keystore.
 * SecureStore may reject large values, so each value is split into chunks of at most 1800 bytes.
 *
 * Atomicity: a new value is written as a new generation of chunks; only then does the pointer
 * switch to it, and only after that is the previous generation deleted. A write killed at any
 * point leaves the pointer on a complete generation. Covered by the integration / native smoke
 * tests, not unit tests (excluded from coverage); the pure parts are in chunking.ts.
 */
export const CHUNK_BYTES = 1800;

async function readPointer(key: string): Promise<ChunkPointer | null> {
  return parsePointer(await SecureStore.getItemAsync(pointerKey(key)));
}

async function deleteGeneration(key: string, pointer: ChunkPointer | null): Promise<void> {
  if (!pointer) return;
  const indexes = Array.from({ length: pointer.count }, (_, i) => i);
  await Promise.all(indexes.map((i) => SecureStore.deleteItemAsync(chunkKey(key, pointer.generation, i))));
}

async function readGeneration(key: string, pointer: ChunkPointer | null): Promise<string | null> {
  if (!pointer) return null;
  const indexes = Array.from({ length: pointer.count }, (_, i) => i);
  const chunks = await Promise.all(
    indexes.map((i) => SecureStore.getItemAsync(chunkKey(key, pointer.generation, i))),
  );
  return joinChunks(chunks);
}

export const sessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const pointer = await readPointer(key);
    const value = await readGeneration(key, pointer);
    if (value !== null || !pointer) return value;
    // A read that overlapped a write may have seen the old generation being deleted. If the
    // pointer has moved on, read the new generation once (review round 2).
    const latest = await readPointer(key);
    if (!latest || latest.generation === pointer.generation) return null;
    return readGeneration(key, latest);
  },

  async setItem(key: string, value: string): Promise<void> {
    const previous = await readPointer(key);
    const generation = nextGeneration(previous?.generation ?? null, Date.now());
    const chunks = splitIntoChunks(value, CHUNK_BYTES);
    await Promise.all(
      chunks.map((chunk, i) => SecureStore.setItemAsync(chunkKey(key, generation, i), chunk)),
    );
    await SecureStore.setItemAsync(pointerKey(key), formatPointer({ generation, count: chunks.length }));
    await deleteGeneration(key, previous);
  },

  async removeItem(key: string): Promise<void> {
    const previous = await readPointer(key);
    await SecureStore.deleteItemAsync(pointerKey(key));
    await deleteGeneration(key, previous);
  },
};

/** Native has no "Remember me": the session always persists in the keychain. */
export function setRememberMe(_remember: boolean): void {}
