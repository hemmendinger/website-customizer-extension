import type { Health } from '../../core/health.ts';
import { asText } from '../../core/parse.ts';
import type { ActiveTabPort } from '../../core/ports.ts';
import type { Settings } from '../../core/settings.ts';
import type { SiteInfo } from '../../core/site.ts';
import { createStatusRequest, parseSiteStatus, type SiteStatus } from '../../core/status.ts';
import { createButton, createElement } from '../../ui/dom.ts';

/** Short enough to see at once what a switch has done. */
const ASK_AGAIN_MS = 500;

export interface PopupParts {
  readonly sites: readonly SiteInfo[];
  readonly settings: Settings;
  readonly tab: ActiveTabPort;
  readonly openSettingsPage: () => Promise<void>;
  readonly close: () => void;
}

type FeatureInfo = SiteInfo['features'][number];

type ShowProblem = (text: string) => void;

export async function showPopup(root: HTMLElement, parts: PopupParts): Promise<void> {
  const { sites, settings, tab, openSettingsPage, close } = parts;
  // An alert is read out when text appears in it, so it is on the page from the start.
  const problem = createElement('p', { role: 'alert', className: 'problem' });
  const showProblem = (text: string) => {
    problem.textContent = text;
  };
  const views = await Promise.all(sites.map((site) => createSiteView(site, settings, showProblem)));
  const showStatus = async () => {
    const status = parseSiteStatus(await tab.ask(createStatusRequest()));
    for (const view of views) view.showStatus(status);
    // The page may change at any time. The next question waits for this answer, so that they never pile up.
    window.setTimeout(() => void showStatus(), ASK_AGAIN_MS);
  };
  // Closing first would end this script before the settings page opens.
  const settingsButton = createButton('Settings', () => void openSettingsPage().then(close));
  root.replaceChildren(...views.map(({ element }) => element), problem, settingsButton);
  await showStatus();
}

async function createSiteView(site: SiteInfo, settings: Settings, showProblem: ShowProblem) {
  // Empty until the tab has had its chance to answer.
  const notRunning = createElement('p', { className: 'note' });
  const rows = await Promise.all(site.features.map((info) => createFeatureRow(info, settings, showProblem)));

  return {
    element: createElement(
      'section',
      {},
      createElement('h1', { textContent: site.title }),
      notRunning,
      ...rows.map(({ element }) => element),
    ),
    showStatus(status: SiteStatus | null): void {
      const features = status?.siteId === site.id ? status.features : null;
      // A tab that was open before the extension was loaded or updated has no content script yet.
      const advice = `Not running on this page. If this is ${site.title}, reload it.`;
      setText(notRunning, features === null ? advice : '');
      for (const { id, line } of rows) setText(line, features === null ? '' : describeHealth(features[id]));
    },
  };
}

async function createFeatureRow(info: FeatureInfo, settings: Settings, showProblem: ShowProblem) {
  const { enabled } = await settings.read(info.id);
  let saved = enabled ?? info.enabledByDefault;
  const id = `${info.id}/status`;
  const line = createElement('p', { id, className: 'note' });
  const toggle = createElement('input', {
    type: 'checkbox',
    role: 'switch',
    checked: saved,
    onchange: async () => {
      const wanted = toggle.checked;
      try {
        await settings.setEnabled(info.id, wanted);
        saved = wanted;
        showProblem('');
      } catch (error) {
        console.error(error);
        showProblem('This change could not be saved.');
      }
      toggle.checked = saved;
    },
  });
  toggle.setAttribute('aria-describedby', id);
  const label = createElement('label', {}, info.title, toggle);
  return { id: info.id, line, element: createElement('div', { className: 'feature' }, label, line) };
}

function describeHealth(health: Health | undefined): string {
  if (health?.state === 'ok') return 'Working';
  // Every other state says why, unless the page still runs another version of the extension.
  return asText(health?.reason) ?? 'Status unknown. Reload the page.';
}

/** Leaves the page alone when nothing is new: a screen reader may read out a line that is written again. */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}
