import { LAYOUT_HEAD, LAYOUT_TAIL } from './views/layout.ts';
import { VIEW as DASHBOARD } from './views/dashboard.ts';
import { VIEW as SOURCES } from './views/sources.ts';
import { VIEW as NODES } from './views/nodes.ts';
import { VIEW as TEMPLATES } from './views/templates.ts';
import { VIEW as SETTINGS } from './views/settings.ts';
import { MODALS } from './views/modals.ts';

export function renderUi(): string {
  const body = LAYOUT_HEAD + DASHBOARD + SOURCES + NODES + TEMPLATES + SETTINGS + LAYOUT_TAIL + MODALS;
  return `${body}<script src="/app.js" defer></script>\n</body></html>`;
}
