import { createSettings } from '../../core/settings.ts';
import { browserStorage } from '../../platform/storage.ts';
import { createClaudeSection } from '../../sites/claude/options/section.ts';
import { sites } from '../../sites/index.ts';
import { getById } from '../../ui/dom.ts';
import { showSettings } from './settings-page.ts';

await showSettings(getById('sites'), {
  sites,
  sections: { claude: createClaudeSection },
  settings: createSettings(browserStorage),
  // The page follows changes for as long as it is open.
  signal: new AbortController().signal,
});
