export const libraryData = {
  id: 'cangjingge',
  name: '藏经阁',
  theme: 'libraries/cangjingge.css',
  reader: {
    themes: {
      fontSize: 18,
      color: '#8D6E63',
      hightcolor: 'red',
      fontFamily: 'serif',
      background: '#F5F1E9',
    },
  },
  locales: {
    'zh-CN': {
      libraryName: '藏经阁',
      libraryAdventureTitle: '文字冒险 - 藏经阁',
      selectALibrary: '选择藏书阁',
      gameLogTitle: '纪事',
      locationLabel: '所在',
      saveGame: '封存',
      welcome: '欢迎来到藏经阁。',
      yourTurn: '你的回合。',
      youAreIn: '你身处 {0}。',
      otherCharacters: '此处还有: {0}',
      noOneElse: '此处再无他人。',
      goTo: '前往...', 
      movedTo: '你行至 {0}。',
      characterArrived: '{0} 来到了此地。',
      characterLeft: '{0} 离开了此地。',
      actionsTitle: '行事',
      geoSystem: '地理',
      itemSystem: '经书',
      timeSystem: '天时',
      buildSystem: '营造',
      otherActions: '其他',
      backpack: '行囊',
      empty: '空的',
      interactAction: '交互',
      observeAction: '观察',
      useItemAction: '阅览',
      usedItem: '你花了一些时间阅览《{0}》。',
      askItemAction: '求取',
      askedForItem: '你从 {1} 处求得《{0}》。',
      tookItemFrom: '你从书架上取下了《{0}》。',
      giveItemAction: '归还',
      gaveItemTo: '你将《{0}》还给了 {1}。',
      putItemOn: '你将《{0}》置于 {1}之上。',
      select: '选择',
      noOptionsAvailable: '无事可做。',
      currentTime: '当前时间',
      ticks: '时刻',
      done: '完成',
      aiController: 'AI 控制',
      staticController: '静态',
      createLocationAction: '营造',
      destroyLocationAction: '摧毁',
      renameLocationAction: '更名',
      connectLocationAction: '连接',
      disconnectLocationAction: '断开',
      enterLocationName: '输入新地点名称:',
      enterNewLocationName: '为 {0} 输入新名称:', 
      createdLocation: '已营造新地点: {0}',
      destroyedLocation: '已摧毁地点: {0}',
      renamedLocation: '已将“{0}”更名为“{1}”。',
      connectedLocations: '已连接 {0} 与 {1}。',
      disconnectedLocations: '已断开 {0} 与 {1} 的连接。',
      locationGroup: '地点',
      characterGroup: '人物',
      addCharacterAction: '添加',
      removeCharacterAction: '移除',
      renameCharacterAction: '更名',
      changeAgentsAction: '修改',
      enterCharacterName: '输入新人物的名称:',
      selectAgentTypes: '选择代理类型',
      enterNewCharacterName: '为 {0} 输入新名称:',
      addedCharacter: '已添加人物: {0}',
      removedCharacter: '已移除人物: {0}',
      renamedCharacter: '已将 {0} 更名为 {1}。',
      changedCharacterAgents: '已更新 {0} 的代理。',
      creationCancelled: '已取消营造。',
      renameCancelled: '已取消更名。',
      defaultNewRoomName: '新房间',
      cannotDestroyLastLocation: '无法摧毁最后一个地点。',
      itemGroup: '物品',
      addItemAction: '添加',
      removeItemAction: '移除',
      renameItemAction: '更名',
      modifyItemAction: '修改',
      selectCharacterPrompt: '选择一个人物：',
      enterItemNamePrompt: '输入新物品名称：',
      enterItemMetaPrompt: '输入物品元属性（JSON格式）：',
      selectItemPrompt: '选择一个物品：',
      enterNewItemNamePrompt: '为 {0} 输入新名称：',
      enterModifiedItemMetaPrompt: '为 {0} 输入修改后的元数据（JSON）：',
      addedItem: '已将 {0} 添加到 {1}。',
      removedItem: '已从 {1} 移除 {0}。',
      renamedItem: '已将 {0} 重命名为 {1}。',
      modifiedItem: '已修改 {0} 的属性。',
      invalidJson: '无效的JSON格式。',
      enterReadingProgress: '输入当前阅读进度（例如：50%）：',
      overallReadingProgress: '总阅读进度',
      notStarted: '未开始'
    },
  },
  timeFormatter: (totalTicks) => {
    const shichenNames = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
    const ticksPerMinute = 1; // 1 tick = 1 minute
    const ticksPerHour = 60 * ticksPerMinute;
    const ticksPerDay = 24 * ticksPerHour;

    const day = Math.floor(totalTicks / ticksPerDay) + 1;
    const currentHour = Math.floor((totalTicks % ticksPerDay) / ticksPerHour);

    // Calculate shichen index based on 23:00-01:00 as 子时 (index 0)
    // This formula maps 23,0 to index 0; 1,2 to index 1; etc.
    const shichenIndex = Math.floor((currentHour + 1) / 2) % 12;
    const shichenName = shichenNames[shichenIndex];

    return `第${day}日 ${shichenName}时`;
  },
  template: {
    world: {
      locations: [
        { id: 'main_hall', name: '藏经阁大殿' },
        { id: 'west_wing', name: '西厢房' },
      ],
      connections: [['main_hall', 'west_wing']],
    },
    items: {
      sutra_1: {
        name: '金刚经',
        isUsable: true,
        content:
          '如是我闻。一时佛在舍卫国。祗树给孤独园。与大比丘众。千二百五十人俱。',
      },
    },
    characters: [
      {
        id: 'player',
        name: '求道者',
        type: 'player',
        agents: ['controller.player', 'time', 'geo', 'item', 'build'],
        locationId: 'main_hall',
        items: [],
      },
      {
        id: 'keeper',
        name: '扫地僧',
        type: 'person',
        agents: ['controller.ai', 'time', 'geo', 'item'],
        locationId: 'west_wing',
        items: ['sutra_1'],
      },
    ],
  },
}