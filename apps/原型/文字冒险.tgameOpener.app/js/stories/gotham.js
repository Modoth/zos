export const storyData = {
    id: "gotham",
    extends: "base",
    "locales+": {
        "en-US": {
            "textAdventureTitle": "Gotham Adventures",
            "welcome": "Welcome to Gotham. The night is dark and full of terrors.",
            "currency": "$",
            "currencyAmount": "${0}",
            "fastFightSystem": "Combat",
            "life": "Health",
            "experience": "XP",
            "practiceAction": "Train",
            "slotAccessory": "Gadget"
        },
        "zh-CN": {
            "textAdventureTitle": "哥谭奇遇",
            "welcome": "欢迎来到哥谭。长夜黑暗，处处险恶。",
            "geoSystem": "哥谭地图",
            "itemSystem": "装备库",
            "businessSystem": "交易",
            "fastFightSystem": "战斗",
            "equipmentSystem": "战衣系统",
            "timeSystem": "时间",
            "life": "生命值",
            "experience": "经验",
            "practiceAction": "训练",
            "slotAccessory": "道具",
            "currency": "美元",
            "currencyAmount": "{0} 美元",
            "crime_alley": "犯罪巷",
            "crime_alley_desc": "一条阴暗的小巷，悲剧曾在这里发生。",
            "wayne_tower": "韦恩塔",
            "wayne_tower_desc": "黑暗城市中的希望灯塔。",
            "batcave": "蝙蝠洞",
            "batcave_desc": "你在韦恩庄园地下的秘密总部。",
            "arkham_asylum": "阿卡姆疯人院",
            "arkham_asylum_desc": "收容罪犯疯人的地方。",
            "gcpd_hq": "哥谭警局总部",
            "gcpd_hq_desc": "哥谭警察部队的总部。",
            "batarang": "蝙蝠镖",
            "grapple_gun": "抓钩枪",
            "batsuit": "蝙蝠战衣",
            "player": "蝙蝠侠",
            "npc1": "阿尔弗雷德·潘尼沃斯",
            "npc2": "小丑",
            "npc3": "戈登局长"
        }
    },
    "world+": {
        "locations+": [
            { "id": "crime_alley", "name": "Crime Alley", "description": "A dark, grim alley where tragedy struck.", "type": "District" },
            { "id": "wayne_tower", "name": "Wayne Tower", "description": "A beacon of hope in a dark city.", "type": "Building" },
            { "id": "batcave", "name": "Batcave", "description": "Your secret headquarters beneath Wayne Manor.", "type": "Interior" },
            { "id": "arkham_asylum", "name": "Arkham Asylum", "description": "A house for the criminally insane.", "type": "Building" },
            { "id": "gcpd_hq", "name": "GCPD HQ", "description": "The headquarters of Gotham's police force.", "type": "Building" }
        ],
        "connections+": [
            { "parent": "crime_alley", "child": "gcpd_hq" },
            { "parent": "gcpd_hq", "child": "wayne_tower" },
            { "parent": "wayne_tower", "child": "batcave" },
            { "parent": "gcpd_hq", "child": "arkham_asylum" }
        ]
    },
    "items+": {
        "batarang": { "name": "Batarang", "isUsable": false, "equipmentSlot": "weapon", "stats": { "attack": 20 } },
        "grapple_gun": { "name": "Grapple Gun", "isUsable": true, "equipmentSlot": "accessory", "stats": { "armor": 5 } },
        "batsuit": { "name": "Batsuit", "isUsable": false, "equipmentSlot": "armor", "stats": { "armor": 50 } }
    },
    "prices+": {
        "batarang": 100,
        "grapple_gun": 500
    },
    player: { "id": "player", "name": "Batman" },
    "npcs+": [
        { "id": "npc1", "name": "Alfred Pennyworth" },
        { "id": "npc2", "name": "The Joker" },
        { "id": "npc3", "name": "Commissioner Gordon" }
    ],
    "initialState+": {
        "player": { "locationId": "batcave", "items": ["batarang", "grapple_gun", "batsuit"], "deposit": 1000000, "stats": { "life": 200, "maxLife": 200, "attack": 20, "armor": 30, "level": 5, "exp": 0 } },
        "npc1": { "locationId": "batcave", "items": [], "deposit": 100, "stats": { "life": 50, "maxLife": 50, "attack": 5, "armor": 5, "level": 1, "exp": 0 } },
        "npc2": { "locationId": "arkham_asylum", "items": [], "deposit": 500, "stats": { "life": 150, "maxLife": 150, "attack": 25, "armor": 15, "level": 4, "exp": 0 } },
        "npc3": { "locationId": "gcpd_hq", "items": [], "deposit": 1000, "stats": { "life": 100, "maxLife": 100, "attack": 10, "armor": 10, "level": 3, "exp": 0 } }
    }
};