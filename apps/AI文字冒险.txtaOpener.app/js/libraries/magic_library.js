export const libraryData = {
  id: 'magic_library',
  name: '魔法书屋',
  theme: 'libraries/magic_library.css',
  locales: {
    'zh-CN': {
      libraryAdventureTitle: '文字冒险',
      libraryName: '魔法书屋',
      gameLogTitle: '冒险日志',
      actionsTitle: '行动',
      playerAction: '玩家: {0}',
      gameResponse: '游戏: {0}',
      defaultGameDescription: '你是一名勇敢的冒险者，站在一个古老地牢的入口。空气中弥漫着尘土和被遗忘的秘密的味道。火把在你手中摇曳，在潮湿的石墙上投下舞动的阴影。你的任务是探索深处，揭开它的谜团，并带着财富和荣耀归来。',
      systemPrompt: `你是一个文字冒险游戏的主持人。你将描述场景并提供一组玩家可以采取的行动。根据玩家的选择，你会描述结果并提供新的场景和行动。请始终以 JSON 格式回应，其中包含一个 "gameText" 字符串和一个 "actionMenus" 数组。数组中的每个对象都应该有一个 "text" 字段用于显示，以及一个 "id" 字段用于标识动作。每个动作对象还可以选择性地包含一个 'actionMenus' 数组，用于创建嵌套菜单（例如，用于检查房间中的物品）。例如：\n{\n  "gameText": "你面前有两条路。",\n  "actionMenus": [\n    { "text": "走左边的路", "id": "go_left" },\n    { "text": "检查周围", "id": "look_around", "actionMenus": [ { "text": "检查地面", "id": "look_floor" } ] }\n  ]\n}`
    },
  }
}
