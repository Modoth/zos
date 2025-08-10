export const libraries = [
    { id: 'modern_library', name: '赛博典藏馆', module: () => import('./modern_library.js') },
    { id: 'cangjingge', name: '藏经阁', module: () => import('./cangjingge.js') },
    { id: 'magic_library', name: '魔法屋', module: () => import('./magic_library.js') },
];
