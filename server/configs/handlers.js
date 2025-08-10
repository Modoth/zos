module.exports = {
  handlers: [
    { prefix: '/notes', root: '../../../N0.Notes' },
    { prefix: '/diary', root: '../../../D0.Diary', encrypted: true },
    { prefix: '/lib/游戏/模拟器', root: '../../data/GameRoms' },
    { prefix: '/lib', root: '../../../L0.Library' },
    { prefix: '/apps', root: '../apps' },
    { prefix: '/adaptedApps', root: '../../adaptedApps' },
    { prefix: '/programs', root: '../programs' },
    { prefix: '/adaptedPrograms', root: '../../adaptedPrograms' },
    { prefix: '/server', root: '../server' },
    { prefix: '/data/npm', root: '../npm' },
    { prefix: '/data', root: '../../data' },
    { prefix: '/download', root: '../../Download', pwdRoot: true },
    { prefix: '/cdn', root: '../../cdn', reverseCache: true },
  ],
  handlerRedirects: [{ from: '/npm', to: '/cdn/cdn.jsdelivr.net/npm' }],
}
