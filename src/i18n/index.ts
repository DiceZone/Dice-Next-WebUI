import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import zhHant from './locales/zh-Hant.json';
import zhHans from './locales/zh-Hans.json';
import en from './locales/en.json';
import ja from './locales/ja.json';
import { uiRefresh } from './ui-refresh';
import { uiAudit } from './ui-audit';
import { weightedTemplates } from './weighted-templates';
import { pageHelp } from './page-help';
import { featureHelpCopy } from './feature-help';
import { availabilityCopy } from './availability';
import { runtimeLogsCopy } from './runtime-logs';
import { networkInfoCopy } from './network-info';
import { outcomeReplies } from './outcome-replies';
import { legacyTemplates } from './legacy-templates';
import { shortcuts } from './shortcuts';
import { legacyImport } from './legacy-import';
import { qqOfficialEditorCopy } from './qq-official-editor';
import { groupManagementCopy } from './group-management';
import { botMessageCopy } from './bot-message';
import { helpLibraryCopy } from './help-library';
import { imageResourcesCopy } from './image-resources';
import { resourceTransferCopy } from './resource-transfer';
import { noticeManagerCopy } from './notice-manager';
import { v2Copy } from './v2';
import { mcpCopy } from './mcp';
import { dashboardShortcutsCopy } from './dashboard-shortcuts';
import { skinEditorCopy } from './skin-editor';
import { logViewerCopy } from './log-viewer';
import { visualEditorCopy } from './visual-editor';

/**
 * Front-end i18n setup (繁體中文 / 简体中文 / English).
 *
 * Single source of truth for which languages exist; the language
 * switcher and any future UI iterate over SUPPORTED_LANGUAGES.
 */

import { SUPPORTED_LANGUAGES, type LanguageCode } from './languages';
export { SUPPORTED_LANGUAGES, type LanguageCode };

const STORAGE_KEY = 'dice-lang';

/** Pick the initial language: saved choice → browser hint → 简体中文. */
function detectInitialLanguage(): LanguageCode {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
    return saved as LanguageCode;
  }
  const nav = navigator.language || 'zh-Hans';
  if (nav.startsWith('ja')) return 'ja';
  if (nav.startsWith('en')) return 'en';
  if (nav === 'zh-TW' || nav === 'zh-HK' || nav === 'zh-MO' || nav.includes('Hant')) {
    return 'zh-Hant';
  }
  return 'zh-Hans';
}

const initialLanguage = detectInitialLanguage();
for (const [language, bundle] of Object.entries(visualEditorCopy)) {
  const resource = ({ 'zh-Hans': zhHans, 'zh-Hant': zhHant, en, ja } as Record<string, object>)[language];
  Object.assign(resource, { visual_editor: bundle });
}
for (const [language, bundle] of Object.entries(skinEditorCopy)) {
  const resource = ({ 'zh-Hans': zhHans, 'zh-Hant': zhHant, en, ja } as Record<string, object>)[language];
  Object.assign(resource, { skin_editor: bundle });
}
for (const [language, bundle] of Object.entries(logViewerCopy)) {
  const resource = ({ 'zh-Hans': zhHans, 'zh-Hant': zhHant, en, ja } as Record<string, object>)[language];
  Object.assign(resource, { log_viewer: bundle });
}
for (const [language, bundle] of Object.entries(dashboardShortcutsCopy)) {
  const resource = ({ 'zh-Hans': zhHans, 'zh-Hant': zhHant, en, ja } as Record<string, object>)[language];
  Object.assign(resource, { dashboard_shortcuts: bundle });
}
for (const [language, bundle] of Object.entries(v2Copy)) {
  const resource = language === 'zh-Hans' ? zhHans : language === 'zh-Hant' ? zhHant : language === 'ja' ? ja : en;
  Object.assign(resource, { v2: bundle });
}
for (const [language, bundle] of Object.entries(mcpCopy)) {
  const resource = language === 'zh-Hans' ? zhHans : language === 'zh-Hant' ? zhHant : language === 'ja' ? ja : en;
  Object.assign(resource, { mcp: bundle });
}
for (const [language,bundle] of Object.entries(noticeManagerCopy)) {
  const resource = ({ 'zh-Hans': zhHans, 'zh-Hant': zhHant, en, ja } as Record<string, object>)[language];
  Object.assign(resource, { notice_manager: bundle });
}
for (const [language, bundle] of Object.entries(resourceTransferCopy)) {
  const resource = language === 'zh-Hans' ? zhHans : language === 'zh-Hant' ? zhHant : language === 'ja' ? ja : en;
  Object.assign(resource, { resource_transfer: bundle });
}
for (const [language, bundle] of Object.entries(imageResourcesCopy)) {
  const resource = language === 'zh-Hans' ? zhHans : language === 'zh-Hant' ? zhHant : language === 'ja' ? ja : en;
  Object.assign(resource, { image_resources: bundle });
}
for (const [language, bundle] of Object.entries(helpLibraryCopy)) {
  const resource = language === 'zh-Hans' ? zhHans : language === 'zh-Hant' ? zhHant : language === 'ja' ? ja : en;
  Object.assign(resource, { help_library: bundle });
}
for (const [language, bundle] of Object.entries(botMessageCopy)) {
  const resource = language === 'zh-Hans' ? zhHans : language === 'zh-Hant' ? zhHant : language === 'ja' ? ja : en;
  Object.assign(resource, { bot_message: bundle });
}
for (const [language, bundle] of Object.entries(groupManagementCopy)) {
  const resource = language === 'zh-Hans' ? zhHans : language === 'zh-Hant' ? zhHant : language === 'ja' ? ja : en;
  Object.assign(resource, { group_management: bundle });
}
for (const [language, bundle] of Object.entries(legacyImport)) {
  const resource = language === 'zh-Hans' ? zhHans : language === 'zh-Hant' ? zhHant : language === 'ja' ? ja : en;
  Object.assign(resource, { legacy_import: bundle });
}
for (const [language, bundle] of Object.entries(qqOfficialEditorCopy)) {
  const resource = language === 'zh-Hans' ? zhHans : language === 'zh-Hant' ? zhHant : language === 'ja' ? ja : en;
  Object.assign(resource, { qq_editor: bundle });
}

i18n.use(initReactI18next).init({
  resources: {
    'zh-Hant': { translation: { ...zhHant, ui_refresh: uiRefresh['zh-Hant'], ui_audit: uiAudit['zh-Hant'], weighted: weightedTemplates['zh-Hant'], page_help: pageHelp['zh-Hant'], feature_help: featureHelpCopy['zh-Hant'], outcome: outcomeReplies['zh-Hant'], legacy_text: legacyTemplates['zh-Hant'], shortcuts: shortcuts['zh-Hant'], availability: availabilityCopy['zh-Hant'], runtime_logs: runtimeLogsCopy['zh-Hant'], network_info: networkInfoCopy['zh-Hant'] } },
    'zh-Hans': { translation: { ...zhHans, ui_refresh: uiRefresh['zh-Hans'], ui_audit: uiAudit['zh-Hans'], weighted: weightedTemplates['zh-Hans'], page_help: pageHelp['zh-Hans'], feature_help: featureHelpCopy['zh-Hans'], outcome: outcomeReplies['zh-Hans'], legacy_text: legacyTemplates['zh-Hans'], shortcuts: shortcuts['zh-Hans'], availability: availabilityCopy['zh-Hans'], runtime_logs: runtimeLogsCopy['zh-Hans'], network_info: networkInfoCopy['zh-Hans'] } },
    en: { translation: { ...en, ui_refresh: uiRefresh.en, ui_audit: uiAudit.en, weighted: weightedTemplates.en, page_help: pageHelp.en, feature_help: featureHelpCopy.en, outcome: outcomeReplies.en, legacy_text: legacyTemplates.en, shortcuts: shortcuts.en, availability: availabilityCopy.en, runtime_logs: runtimeLogsCopy.en, network_info: networkInfoCopy.en } },
    ja: { translation: { ...ja, ui_refresh: uiRefresh.ja, ui_audit: uiAudit.ja, weighted: weightedTemplates.ja, page_help: pageHelp.ja, feature_help: featureHelpCopy.ja, outcome: outcomeReplies.ja, legacy_text: legacyTemplates.ja, shortcuts: shortcuts.ja, availability: availabilityCopy.ja, runtime_logs: runtimeLogsCopy.ja, network_info: networkInfoCopy.ja } },
  },
  lng: initialLanguage,
  fallbackLng: 'zh-Hans',
  interpolation: {
    escapeValue: false, // React already escapes
  },
});

// Pick the <html lang> tag. Using "zh-Hans"/"zh-Hant" directly makes Chrome think
// the page language differs from the user's region preference (e.g. zh-CN / zh-HK)
// → it keeps offering to translate. So we honor the user's EXACT browser region
// tag when it belongs to the same script family as the shown content; otherwise
// fall back to a sensible default. (zh-HK 香港 / zh-MO 澳門 / zh-TW are all 繁體.)
function htmlLangFor(code: LanguageCode): string {
  const nav = navigator.language || '';
  if (code === 'zh-Hant') {
    if (/^zh-(HK|MO|TW)$/i.test(nav) || /Hant/i.test(nav)) return nav;  // 香港/澳門/台灣
    return 'zh-TW';
  }
  if (code === 'zh-Hans') {
    if (/^zh-(CN|SG)$/i.test(nav) || /Hans/i.test(nav)) return nav;
    return 'zh-CN';
  }
  if (code === 'en') return nav.toLowerCase().startsWith('en') ? nav : 'en';
  return code;
}

// Keep the <html lang> attribute in sync for accessibility / CSS / translate prompt.
document.documentElement.lang = htmlLangFor(initialLanguage);

/** Change the active language and persist the choice. */
export function changeLanguage(code: LanguageCode): void {
  localStorage.setItem(STORAGE_KEY, code);
  void i18n.changeLanguage(code);
  document.documentElement.lang = htmlLangFor(code);
}

export default i18n;
