import type { SiteInfo } from '../core/site.ts';
import { claudeInfo } from './claude/info.ts';

/** Every website the extension knows. The popup and the settings page go through this list. */
export const sites: readonly SiteInfo[] = [claudeInfo];
