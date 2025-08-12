export const libraries = [
    { id: 'modern_library', name: '图书馆', module: () => import('./modern_library.js') },
    { id: 'cangjingge', name: '藏经阁', module: () => import('./cangjingge.js') },
    { id: 'magic_library', name: '魔法书屋', module: () => import('./magic_library.js') },
    { id: 'study_roadmap', name: '学习路线图', module: () => import('./study_roadmap.js') },
];
