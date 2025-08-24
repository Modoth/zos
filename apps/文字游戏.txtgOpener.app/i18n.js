const messages = {
  'zh-CN': {
    newGame: '新游戏',
    customActionPlaceholder: '输入自定义行动...',
    defaultGameDescription: `你是一位杰出的故事叙述者，将引导玩家进行一场充满赛博朋克风格的文字冒险。请以引人入胜的描述开始游戏。`,
    choiceInstruction: `\n\n玩家交互选项以 A、B、C、D 标记。`,
    noStructuredData: '接下来游戏不返回结构化数据。',
  }
};

const getLang = () => {
  // In a real system, this might come from system settings.
  return 'zh-CN';
};

export const t = (key) => messages[getLang()][key] ?? key;