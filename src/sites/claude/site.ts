import type { SiteDefinition } from '../../core/site.ts';
import { type ClaudePage, openClaudePage } from './adapter/page.ts';
import { effortStepper } from './features/effort-stepper/feature.ts';
import { modelButtons } from './features/model-buttons/feature.ts';
import { claudeInfo } from './info.ts';

/** Pages that are about the account. There is no message box on them, so there is nothing to look for. */
const ACCOUNT_PAGES =
  /^\/(login|logout|magic-link|oauth|sso|onboarding|invite|settings|admin-settings|upgrade|security)(\/|$)/;

export const claudeSite: SiteDefinition<ClaudePage> = {
  info: claudeInfo,
  isActiveOn: (address) => !ACCOUNT_PAGES.test(address.pathname),
  openPage: openClaudePage,
  features: [modelButtons, effortStepper],
};
