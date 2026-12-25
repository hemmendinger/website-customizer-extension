import { createSettings } from '../../core/settings.ts';
import { activeTab } from '../../platform/active-tab.ts';
import { openSettingsPage } from '../../platform/extension.ts';
import { browserStorage } from '../../platform/storage.ts';
import { sites } from '../../sites/index.ts';
import { getById } from '../../ui/dom.ts';
import { showPopup } from './popup.ts';

await showPopup(getById('popup'), {
  sites,
  settings: createSettings(browserStorage),
  tab: activeTab,
  openSettingsPage,
  close: () => window.close(),
});
