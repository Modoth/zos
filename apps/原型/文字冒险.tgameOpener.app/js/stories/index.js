export const stories = [
    { id: 'base', name: 'Base Story', module: () => import('./base.js') },
    { id: 'jttw', name: '西游记 (Journey to the West)', module: () => import('./jttw.js') },
    { id: 'gotham', name: 'Gotham', module: () => import('./gotham.js') },
    { id: 'spongebob', name: 'SpongeBob SquarePants', module: () => import('./spongebob.js') }
];
