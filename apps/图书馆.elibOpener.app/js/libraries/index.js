export const libraries = [
    { id: 'modern_library', name: 'Modern Public Library', module: () => import('./modern_library.js') },
    { id: 'cangjingge', name: '藏经阁', module: () => import('./cangjingge.js') }
];