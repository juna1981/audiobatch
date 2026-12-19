/** Dobles en memoria de los puertos de `core/`. */
import { win32 } from 'node:path';
import type {
  ClockPort,
  ConvertExit,
  ConvertProcess,
  ConvertProgress,
  ConverterPort,
  FileStat,
  FileSystemPort,
  ProbeResult,
  ProberPort,
  WalkedFile,
} from '../../src/core/ports';

interface Node {
  path: string;
  kind: 'file' | 'directory';
  sizeBytes: number;
  identity: string;
}

const key = (path: string) => win32.resolve(path).toLowerCase();

export class FakeFs implements FileSystemPort {
  private readonly nodes = new Map<string, Node>();
  /** Alias (enlace, unión, `subst`) → ruta a la que apunta. */
  private readonly aliases = new Map<string, string>();
  private nextIdentity = 1;
  private readonly readOnly = new Set<string>();
  private readonly unreadable = new Set<string>();
  /** Textos escritos, por ruta (clave en minúsculas). */
  readonly texts = new Map<string, string>();

  constructor(files: string[] = [], directories: string[] = []) {
    directories.forEach((path) => this.addDirectory(path));
    files.forEach((path) => this.addFile(path));
  }

  addDirectory(path: string): void {
    const parent = win32.dirname(path);
    if (parent !== path) this.addDirectory(parent);
    if (this.nodes.has(key(path))) return;
    this.nodes.set(key(path), {
      path,
      kind: 'directory',
      sizeBytes: 0,
      identity: `id${this.nextIdentity++}`,
    });
  }

  addFile(path: string, sizeBytes = 1000): void {
    this.addDirectory(win32.dirname(path));
    this.nodes.set(key(path), {
      path,
      kind: 'file',
      sizeBytes,
      identity: `id${this.nextIdentity++}`,
    });
  }

  addAlias(alias: string, target: string): void {
    this.aliases.set(key(alias), target);
  }

  delete(path: string): void {
    this.nodes.delete(key(path));
  }

  has(path: string): boolean {
    return this.nodes.has(this.resolveKey(path));
  }

  identityOf(path: string): string | undefined {
    return this.nodes.get(this.resolveKey(path))?.identity;
  }

  /** Rutas de todos los archivos. */
  files(): string[] {
    return [...this.nodes.values()]
      .filter((node) => node.kind === 'file')
      .map((node) => node.path);
  }

  makeReadOnly(directory: string): void {
    this.readOnly.add(key(directory));
  }

  makeUnreadable(path: string): void {
    this.unreadable.add(key(path));
  }

  private follow(path: string): string {
    const resolved = win32.resolve(path);
    const lower = resolved.toLowerCase();
    for (const [alias, target] of this.aliases) {
      const prefix = alias.endsWith('\\') ? alias : `${alias}\\`;
      if (lower === alias) return this.follow(target);
      if (lower.startsWith(prefix)) {
        return this.follow(win32.join(target, resolved.slice(prefix.length)));
      }
    }
    return resolved;
  }

  private resolveKey(path: string): string {
    return this.follow(path).toLowerCase();
  }

  async walk(
    root: string,
    options: { recursive: boolean },
  ): Promise<WalkedFile[]> {
    const prefix = `${this.resolveKey(root)}\\`;
    return [...this.nodes]
      .filter(([k, node]) => node.kind === 'file' && k.startsWith(prefix))
      .map(([, node]) => ({
        relativePath: node.path.slice(prefix.length),
        sizeBytes: node.sizeBytes,
      }))
      .filter((file) => options.recursive || !file.relativePath.includes('\\'));
  }

  async listNames(directory: string): Promise<string[]> {
    const parent = this.resolveKey(directory);
    return [...this.nodes]
      .filter(([k]) => win32.dirname(k) === parent)
      .map(([, node]) => win32.basename(node.path));
  }

  async stat(path: string): Promise<FileStat | null> {
    const node = this.nodes.get(this.resolveKey(path));
    if (!node) return null;
    const { kind, sizeBytes, identity } = node;
    return { kind, sizeBytes, identity };
  }

  async realPath(path: string): Promise<string> {
    const node = this.nodes.get(this.resolveKey(path));
    if (!node) throw Object.assign(new Error(path), { code: 'ENOENT' });
    return node.path;
  }

  async freeSpace(): Promise<number> {
    return 1_000_000_000;
  }

  driveLabel(path: string): string {
    return `Unidad ${win32.parse(path).root.slice(0, 2)}`;
  }

  async canWrite(directory: string): Promise<boolean> {
    return !this.readOnly.has(key(directory));
  }

  async canRead(path: string): Promise<boolean> {
    return !this.unreadable.has(key(path));
  }

  async makeDirectory(directory: string): Promise<void> {
    this.addDirectory(directory);
  }

  async rename(from: string, to: string): Promise<void> {
    const node = this.nodes.get(this.resolveKey(from));
    if (!node) throw Object.assign(new Error(from), { code: 'ENOENT' });
    this.nodes.delete(this.resolveKey(from));
    this.nodes.set(this.resolveKey(to), { ...node, path: to });
  }

  async remove(path: string): Promise<void> {
    this.nodes.delete(this.resolveKey(path));
  }

  /** Como el disco: falla si la carpeta no existe. */
  async writeText(path: string, content: string): Promise<void> {
    if (!this.nodes.has(key(win32.dirname(path)))) {
      throw Object.assign(new Error(path), { code: 'ENOENT' });
    }
    if (!this.nodes.has(this.resolveKey(path))) {
      this.addFile(path, Buffer.byteLength(content));
    }
    this.texts.set(this.resolveKey(path), content);
  }
}

export const probeResult = (durationSec = 10): ProbeResult => ({
  durationSec,
  audio: [{ index: 1, codec: 'aac', bitrateKbps: 128, isDefault: true }],
});

export class FakeProber implements ProberPort {
  /** Resultado por nombre de archivo; `Error` hace fallar el análisis. */
  readonly results = new Map<string, ProbeResult | Error>();
  /** Si se activa, los análisis no terminan hasta llamar a `release()`. */
  hold = false;
  private waiting: (() => void)[] = [];

  release(): void {
    this.hold = false;
    this.waiting.splice(0).forEach((resume) => resume());
  }

  async probe(path: string): Promise<ProbeResult> {
    if (this.hold) {
      await new Promise<void>((resume) => this.waiting.push(resume));
    }
    const result = this.results.get(win32.basename(path)) ?? probeResult();
    if (result instanceof Error) throw result;
    return result;
  }
}

export class FakeProcess implements ConvertProcess {
  killed = false;
  suspended = false;
  private finish!: (exit: ConvertExit) => void;
  readonly done = new Promise<ConvertExit>((resolve) => {
    this.finish = resolve;
  });

  constructor(
    readonly args: string[],
    private readonly fs: FakeFs,
    readonly progress: (value: ConvertProgress) => void,
  ) {
    // FFmpeg crea el temporal al arrancar.
    fs.addFile(this.output, 10);
  }

  get output(): string {
    return this.args[this.args.length - 1];
  }

  succeed(sizeBytes = 500): void {
    this.fs.addFile(this.output, sizeBytes);
    this.finish({ code: 0, errorTail: '' });
  }

  fail(errorTail = 'algo ha fallado'): void {
    this.finish({ code: 1, errorTail });
  }

  suspend(): void {
    this.suspended = true;
  }

  resume(): void {
    this.suspended = false;
  }

  kill(): void {
    this.killed = true;
    this.finish({ code: null, errorTail: '' });
  }
}

export class FakeConverter implements ConverterPort {
  readonly processes: FakeProcess[] = [];
  /** Procesos que aún no han terminado. */
  running: FakeProcess[] = [];

  constructor(private readonly fs: FakeFs) {}

  start(
    args: string[],
    onProgress: (value: ConvertProgress) => void,
  ): ConvertProcess {
    const child = new FakeProcess(args, this.fs, onProgress);
    this.processes.push(child);
    this.running.push(child);
    void child.done.then(() => {
      this.running = this.running.filter((other) => other !== child);
    });
    return child;
  }
}

export class FakeClock implements ClockPort {
  private time = 0;
  private timers: { at: number; callback: () => void }[] = [];

  now(): number {
    return this.time;
  }

  schedule(callback: () => void, delayMs: number): () => void {
    const timer = { at: this.time + delayMs, callback };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((other) => other !== timer);
    };
  }

  advance(ms: number): void {
    this.time += ms;
    const due = this.timers.filter((timer) => timer.at <= this.time);
    this.timers = this.timers.filter((timer) => timer.at > this.time);
    due.forEach((timer) => timer.callback());
  }
}

/** Deja que avancen todas las promesas pendientes. */
export const flush = () => new Promise<void>((done) => setImmediate(done));
