/**
 * Suspende y reanuda un proceso de Windows con `NtSuspendProcess` y `NtResumeProcess`
 * (research.md §4). No es una API documentada: por eso está aislada aquí.
 */
import koffi from 'koffi';

const PROCESS_SUSPEND_RESUME = 0x0800;

type NativeCall = (handle: unknown) => number;

interface Native {
  openProcess: (access: number, inherit: boolean, pid: number) => unknown;
  closeHandle: (handle: unknown) => boolean;
  suspend: NativeCall;
  resume: NativeCall;
}

let native: Native | null = null;

function load(): Native {
  if (native) return native;
  const kernel32 = koffi.load('kernel32.dll');
  const ntdll = koffi.load('ntdll.dll');
  native = {
    openProcess: kernel32.func(
      'void * __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)',
    ),
    closeHandle: kernel32.func('bool __stdcall CloseHandle(void *handle)'),
    suspend: ntdll.func('int32_t __stdcall NtSuspendProcess(void *handle)'),
    resume: ntdll.func('int32_t __stdcall NtResumeProcess(void *handle)'),
  };
  return native;
}

function apply(pid: number, action: 'suspend' | 'resume'): void {
  const api = load();
  const handle = api.openProcess(PROCESS_SUSPEND_RESUME, false, pid);
  // El proceso ya no existe: no hay nada que detener ni reanudar.
  if (!handle) return;
  try {
    const status = api[action](handle);
    if (status < 0) throw new Error(`No se pudo ${action} el proceso ${pid}`);
  } finally {
    api.closeHandle(handle);
  }
}

/** Detiene todos los hilos del proceso. */
export function suspendProcess(pid: number): void {
  apply(pid, 'suspend');
}

/** Reanuda un proceso suspendido. */
export function resumeProcess(pid: number): void {
  apply(pid, 'resume');
}
