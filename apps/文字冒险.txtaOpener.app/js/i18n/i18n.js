let locales = {
  'zh-CN': {
    gameStart: '游戏加载中...',
    resumingGame: '游戏恢复中...',
    resumeGame: '根据下文描述的游戏内容、游戏进度以及上次游戏状态继续玩游戏\n',

    summaryPrompt: '归纳当前游戏进度和状态以供日后继续游戏',
    libraryName: '文字冒险',
    libraryAdventureTitle: '文字冒险',
    gameLogTitle: '冒险日志',
    actionsTitle: '菜单',
    playerAction: '玩家: {0}',
    gameResponse: '游戏: {0}',
    systemPrompt: '你是一个文字冒险游戏的主持人...',
    gameDescriptionPrefix:
      '\n这是一个文字游戏, 所有界面与游戏内容都使用中文。游戏内容如下:\n',
    defaultGameDescription:
      '你是一名勇敢的冒险者，站在一个古老地牢的入口。空气中弥漫着尘土和被遗忘的秘密的味道。火把在你手中摇曳，在潮湿的石墙上投下舞动的阴影。你的任务是探索深处，揭开它的谜团，并带着财富和荣耀归来。',
    manualInputAction: '输入',
    manualInputPrompt: '输入指令：',
    editGameDescriptionTitle: '编辑游戏描述',
    manualInputTooltip: '输入自定义指令',
    pasteDebugAction: '粘贴',
    pasteDebugTooltip: '从剪贴板粘贴调试数据以更新界面。',
    pasteDataTitle: '粘贴调试数据',
    clipboardError: '无法访问剪贴板。请手动粘贴数据。',
    cancelButton: '取消',
    submitButton: '提交',
    applyButton: '应用',
    playerStatsTitle: '玩家状态',
    noDescription: '无可用描述。',
    useItemAction: '使用',
    dropItemAction: '丢弃',
    attachmentFile: '附件: {0}',
    newGame: '新游戏',
    saveGame: '保存',
    gameSaved: '游戏已成功保存。',
    gameSummaryContext: '\n这是到目前为止的故事摘要：\n{0}',
    lastSuccessAIResponse: '\n余下全文为上一次的游戏状态：\n{0}',
  },
}
let currentLocale = 'zh-CN'

export function setLocale(locale) {
  if (locales[locale]) {
    currentLocale = locale
  }
}

export function t(key, fallback, ...args) {
  const template = locales[currentLocale]?.[key] || fallback || key
  return template.replace(/{(\d+)}/g, (match, number) => {
    return typeof args[number] !== 'undefined' ? args[number] : match
  })
}
