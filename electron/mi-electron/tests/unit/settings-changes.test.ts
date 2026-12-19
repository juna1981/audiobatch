import { describe, expect, it } from 'vitest';
import { parseSettingsChanges } from '../../src/core/settings-changes';

describe('parseSettingsChanges', () => {
  it('acepta cambios con los tipos correctos', () => {
    expect(
      parseSettingsChanges({ keepStructure: false, onExisting: 'rename' }),
    ).toEqual({ keepStructure: false, onExisting: 'rename' });
    expect(parseSettingsChanges({ bitrateKbps: 128 })).toEqual({
      bitrateKbps: 128,
    });
  });

  it.each([
    null,
    'x',
    [],
    { desconocido: 1 },
    { keepStructure: 'no' },
    { onExisting: 'borrar' },
    { bitrateKbps: '128' },
    { format: 3 },
  ])('rechaza %o', (value) => {
    expect(parseSettingsChanges(value)).toBeNull();
  });
});
