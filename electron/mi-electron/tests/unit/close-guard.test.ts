import { describe, expect, it } from 'vitest';
import { guardClose } from '../../src/window/close-guard';
import { flush } from '../helpers/fakes';

function setup(busy: boolean, answer: boolean) {
  let listener: (event: { preventDefault(): void }) => void = () => {};
  const calls: string[] = [];
  guardClose(
    {
      on: (_event, added) => (listener = added),
      destroy: () => calls.push('destroy'),
    },
    {
      busy: () => busy,
      confirm: async () => {
        calls.push('confirm');
        return answer;
      },
      cancel: async () => calls.push('cancel'),
    },
  );
  const close = () => listener({ preventDefault: () => calls.push('prevent') });
  return { calls, close };
}

describe('guardClose', () => {
  it('sin conversión, cierra sin preguntar', async () => {
    const { calls, close } = setup(false, true);
    close();
    await flush();
    expect(calls).toEqual([]);
  });

  it('si se acepta, cancela antes de cerrar', async () => {
    const { calls, close } = setup(true, true);
    close();
    await flush();
    expect(calls).toEqual(['prevent', 'confirm', 'cancel', 'destroy']);
  });

  it('si no se acepta, la ventana sigue abierta', async () => {
    const { calls, close } = setup(true, false);
    close();
    await flush();
    expect(calls).toEqual(['prevent', 'confirm']);
  });

  it('no abre dos preguntas a la vez', async () => {
    const { calls, close } = setup(true, false);
    close();
    close();
    await flush();
    expect(calls.filter((call) => call === 'confirm').length).toBe(1);
  });
});
