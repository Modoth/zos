const resources = {
    'en-US': {
        'error.divideByZero': 'Cannot divide by zero',
        'menu.save': 'Save',
        'menu.load': 'Load',
    },
    'zh-CN': {
        'error.divideByZero': '不能除以零',
        'menu.save': '保存',
        'menu.load': '加载',
    },
};

const getLocale = () => {
    const lang = navigator.language || 'zh-CN';
    return resources[lang] ? lang : 'zh-CN';
};

const i18n = resources[getLocale()];

export const t = (key) => i18n[key] || key;
