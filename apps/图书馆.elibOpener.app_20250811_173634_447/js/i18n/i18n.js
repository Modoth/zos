let locales = {};
let currentLocale = 'zh-CN';

export function loadLocaleData(data) {
  locales = data;
}

export function setLocale(locale) {
  if (locales[locale]) {
    currentLocale = locale;
  }
}

export function t(key, fallback, ...args) {
  const template = locales[currentLocale]?.[key] || fallback || key;
  return template.replace(/{(\d+)}/g, (match, number) => {
    return typeof args[number] !== 'undefined' ? args[number] : match;
  });
}
