import { createSerialWriter, isTempName, type AtomicFs } from './serial-writer';

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

interface FakeFs extends AtomicFs {
  files: Map<string, string>;
  temps: string[];
  failNextMove: boolean;
  gate: Map<string, Promise<void>>;
}

/** Like the phone: every step yields, and moving a missing temp file fails. */
function fakeFs(): FakeFs {
  const fs: FakeFs = {
    files: new Map(),
    temps: [],
    failNextMove: false,
    gate: new Map(),
    writeTemp: async (temp, text) => {
      fs.temps.push(temp);
      await tick();
      const target = temp.replace(/\.\d+\.tmp$/, '');
      await fs.gate.get(target);
      fs.files.set(temp, text);
    },
    moveOver: async (temp, target) => {
      await tick();
      if (fs.failNextMove) {
        fs.failNextMove = false;
        throw new Error('move failed');
      }
      const text = fs.files.get(temp);
      if (text === undefined) throw new Error(`missing ${temp}`);
      fs.files.delete(temp);
      fs.files.set(target, text);
    },
    removeIfExists: async (name) => {
      await tick();
      fs.files.delete(name);
    },
  };
  return fs;
}

const tempsLeft = (fs: FakeFs) => [...fs.files.keys()].filter((name) => name.endsWith('.tmp'));

describe('createSerialWriter', () => {
  const unhandled = jest.fn();
  beforeAll(() => process.on('unhandledRejection', unhandled));
  afterAll(() => process.off('unhandledRejection', unhandled));
  beforeEach(() => unhandled.mockClear());
  afterEach(async () => {
    await tick();
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('runs two writes to one name one after the other; the second text wins', async () => {
    const fs = fakeFs();
    const writer = createSerialWriter(fs);
    await Promise.all([writer.write('queue.json', 'first'), writer.write('queue.json', 'second')]);
    expect(fs.files.get('queue.json')).toBe('second');
    expect(tempsLeft(fs)).toEqual([]);
  });

  it('gives every write its own temporary name', async () => {
    const fs = fakeFs();
    const writer = createSerialWriter(fs);
    await Promise.all([
      writer.write('queue.json', 'a'),
      writer.write('queue.json', 'b'),
      writer.write('day.json', 'c'),
    ]);
    expect(new Set(fs.temps).size).toBe(3);
    fs.temps.forEach((temp) => expect(temp).toMatch(/^(queue|day)\.json\.\d+\.tmp$/));
  });

  it('rejects only the write whose move failed, removes its temp file, and keeps going', async () => {
    const fs = fakeFs();
    const writer = createSerialWriter(fs);
    fs.failNextMove = true;
    const failed = writer.write('queue.json', 'lost');
    const next = writer.write('queue.json', 'kept');
    await expect(failed).rejects.toThrow('move failed');
    await expect(next).resolves.toBeUndefined();
    expect(fs.files.get('queue.json')).toBe('kept');
    expect(tempsLeft(fs)).toEqual([]);
  });

  it('removes the temp file and rejects when writing the temp file fails', async () => {
    const fs = fakeFs();
    const removed: string[] = [];
    const writer = createSerialWriter({
      ...fs,
      writeTemp: async () => {
        throw new Error('disk full');
      },
      removeIfExists: async (name) => {
        removed.push(name);
      },
    });
    await expect(writer.write('queue.json', 'x')).rejects.toThrow('disk full');
    expect(removed).toHaveLength(1);
    expect(removed[0]).toMatch(/^queue\.json\.\d+\.tmp$/);
  });

  it('does not make writes to different names wait for each other', async () => {
    const fs = fakeFs();
    let open: () => void = () => {};
    fs.gate.set('slow.json', new Promise<void>((resolve) => (open = resolve)));
    const writer = createSerialWriter(fs);
    const slow = writer.write('slow.json', 'slow');
    await writer.write('fast.json', 'fast');
    expect(fs.files.get('fast.json')).toBe('fast');
    expect(fs.files.has('slow.json')).toBe(false);
    open();
    await slow;
    expect(fs.files.get('slow.json')).toBe('slow');
  });

  it('rejects an unsafe name without touching the files', async () => {
    const fs = fakeFs();
    const writer = createSerialWriter(fs);
    await expect(writer.write('../evil', 'x')).rejects.toThrow('Unsafe offline file name');
    await expect(writer.write('a'.repeat(120), 'x')).rejects.toThrow('Unsafe offline file name');
    expect(fs.temps).toEqual([]);
  });

  it('still rejects the caller when cleaning up after a failure also fails', async () => {
    const fs = fakeFs();
    const writer = createSerialWriter({
      ...fs,
      moveOver: async () => {
        throw new Error('move failed');
      },
      removeIfExists: async () => {
        throw new Error('remove failed');
      },
    });
    await expect(writer.write('queue.json', 'x')).rejects.toThrow('move failed');
    await expect(writer.write('queue.json', 'y')).rejects.toThrow('move failed');
  });
});

describe('isTempName', () => {
  it('spots temporary files and nothing else', () => {
    expect(isTempName('queue.json.3.tmp')).toBe(true);
    expect(isTempName('queue.json')).toBe(false);
  });
});
