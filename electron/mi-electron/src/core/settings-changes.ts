/** Comprueba los ajustes que llegan del renderer. */
import type { ConversionSettings } from '../../../../shared/ipc-contract';

type Check = (value: unknown) => boolean;

const isString: Check = (value) => typeof value === 'string';
const isNumber: Check = (value) => typeof value === 'number';
const isBoolean: Check = (value) => typeof value === 'boolean';

// El tipo y el rango de los valores de audio los corrige después `normalizeSettings`.
const CHECKS: Record<keyof ConversionSettings, Check> = {
  format: isString,
  bitrateKbps: isNumber,
  mode: isString,
  channels: isNumber,
  sampleRateHz: isNumber,
  normalize: isBoolean,
  includeSubfolders: isBoolean,
  keepStructure: isBoolean,
  onExisting: (value) =>
    value === 'skip' || value === 'overwrite' || value === 'rename',
};

/** Los cambios si son válidos, o `null`. */
export function parseSettingsChanges(
  value: unknown,
): Partial<ConversionSettings> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const valid = Object.entries(value).every(
    ([key, item]) =>
      Object.hasOwn(CHECKS, key) &&
      CHECKS[key as keyof ConversionSettings](item),
  );
  return valid ? { ...(value as Partial<ConversionSettings>) } : null;
}
