/** Pide confirmación antes de cerrar la ventana durante una conversión. */

/** Lo que hace falta de `BrowserWindow`. */
export interface GuardedWindow {
  on(event: 'close', listener: (event: CloseEvent) => void): void;
  /** Cierra sin volver a preguntar. */
  destroy(): void;
}

interface CloseEvent {
  preventDefault(): void;
}

export interface CloseGuardOptions {
  /** Si hay una conversión en marcha o en pausa. */
  busy: () => boolean;
  /** Pregunta a la persona; `true` si quiere salir. */
  confirm: () => Promise<boolean>;
  /** Cancela el lote sin dejar archivos a medias. */
  cancel: () => Promise<unknown>;
}

/** Retiene el cierre hasta que se confirme y se cancele el lote. */
export function guardClose(
  window: GuardedWindow,
  { busy, confirm, cancel }: CloseGuardOptions,
): void {
  let asking = false;
  window.on('close', (event) => {
    if (!busy()) return;
    event.preventDefault();
    if (asking) return;
    asking = true;
    void confirm()
      .then(async (accepted) => {
        if (!accepted) return;
        await cancel();
        window.destroy();
      })
      .finally(() => {
        asking = false;
      });
  });
}
