import type { SiteInfo } from '../../core/site.ts';
import { effortStepperInfo } from './features/effort-stepper/settings.ts';
import { modelButtonsInfo } from './features/model-buttons/settings.ts';

export const claudeInfo: SiteInfo = {
  id: 'claude',
  title: 'claude.ai',
  matches: ['https://claude.ai/*'],
  features: [modelButtonsInfo, effortStepperInfo],
};
