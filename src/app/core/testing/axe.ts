import axe from 'axe-core';

/** Incidencias de axe. El contraste no se calcula sin navegador: se revisa en la app. */
export async function accessibilityViolations(element: Element): Promise<string[]> {
  const result = await axe.run(element, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return result.violations.map((violation) => `${violation.id}: ${violation.help}`);
}
