const messages = {
  'zh-CN': {
    customActionPlaceholder: '输入自定义行动...',
    gameInstruction: '你是一位杰出的故事叙述者，将引导玩家进行一场文字冒险。',
    defaultGameDescription: `请以引人入胜的描述开始游戏。`,
    choiceInstruction: `\n\n玩家交互选项以 A, B, C, D, ... 标记。`,
    noStructuredData: '接下来游戏不返回结构化数据。',
    editDescriptionTitle: '编辑游戏描述',
    save: '保存',
    cancel: '取消',
  }
};

const getLang = () => {
  // In a real system, this might come from system settings.
  return 'zh-CN';
};

export const t = (key) => messages[getLang()][key] ?? key;
