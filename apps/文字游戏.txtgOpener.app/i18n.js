const messages = {
  'zh-CN': {
    newGame: '新游戏',
    customActionPlaceholder: '输入自定义行动...',
    defaultGameDescription: `你是一位杰出的故事叙述者，将引导玩家进行一场充满赛博朋克风格的文字冒险。请以引人入胜的描述开始游戏。`,
    choiceInstruction: `\n\n玩家将通过选择 A、B、C、D 或输入自定义动作与游戏互动。你的回应应推动故事发展，并清晰地呈现四个标记为 A、B、C、D 的选项。`
  },
  'en': {
    newGame: 'New Game',
    customActionPlaceholder: 'Enter custom action...',
    defaultGameDescription: `You are a master storyteller, guiding a player through a cyberpunk-themed text adventure. Start the game with an immersive description.`,
    choiceInstruction: `\n\nThe player will interact by choosing A, B, C, D, or typing a custom action. Your responses should advance the narrative and present four distinct choices labeled A, B, C, and D.`
  }
};

const getLang = () => {
  // In a real system, this might come from system settings.
  return 'zh-CN';
};

export const t = (key) => messages[getLang()][key] ?? key;