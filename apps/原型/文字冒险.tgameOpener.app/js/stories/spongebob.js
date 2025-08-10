export const storyData = {
    id: "spongebob",
    extends: "base",
    "locales+": {
        "en-US": {
            "textAdventureTitle": "Bikini Bottom Bash",
            "welcome": "Are ya ready kids? Welcome to Bikini Bottom!",
            "geoSystem": "Places",
            "itemSystem": "Stuff",
            "backpack": "Pockets",
            "fastFightSystem": "Fun",
            "life": "Friendliness",
            "attack": "Fun Factor",
            "armor": "Toughness",
            "experience": "Fun Points",
            "practiceAction": "Practice Karate",
            "challengeAction": "Play With...",
            "equipmentSystem": "Gear",
            "slotWeapon": "Hands",
            "slotArmor": "Outfit",
            "slotAccessory": "Accessory"
        },
        "zh-CN": {
            "textAdventureTitle": "比奇堡派对",
            "welcome": "准备好了吗，孩子们？欢迎来到比奇堡！",
            "geoSystem": "地点",
            "itemSystem": "物品",
            "businessSystem": "买卖",
            "timeSystem": "时间",
            "backpack": "口袋",
            "fastFightSystem": "娱乐",
            "life": "友好度",
            "attack": "娱乐指数",
            "armor": "耐力",
            "experience": "娱乐点数",
            "practiceAction": "练习空手道",
            "challengeAction": "一起玩...",
            "equipmentSystem": "装备",
            "slotWeapon": "手部",
            "slotArmor": "服装",
            "slotAccessory": "配饰",
            "krusty_krab": "蟹堡王餐厅",
            "krusty_krab_desc": "蟹黄堡的故乡。闻起来……像钱的味道！",
            "pineapple": "海绵宝宝的菠萝屋",
            "pineapple_desc": "是谁住在深海的大菠萝里？",
            "chum_bucket": "海之霸餐厅",
            "chum_bucket_desc": "痞老板和海霸糊的家。",
            "patrick_rock": "派大星的石头",
            "patrick_rock_desc": "一块带着风向标的棕色大石头。",
            "jellyfish_fields": "水母田",
            "jellyfish_fields_desc": "广阔的田野，最适合抓水母了！",
            "spatula": "锅铲",
            "jellyfishing_net": "捕网",
            "squarepants": "方块裤",
            "player": "海绵宝宝",
            "npc1": "派大星",
            "npc2": "章鱼哥",
            "npc3": "蟹老板",
            "npc4": "痞老板"
        }
    },
    "world+": {
        "locations+": [
            { "id": "krusty_krab", "name": "The Krusty Krab", "description": "Home of the Krabby Patty. Smells like... money!", "type": "Building" },
            { "id": "pineapple", "name": "SpongeBob's Pineapple", "description": "Who lives in a pineapple under the sea?", "type": "Interior" },
            { "id": "chum_bucket", "name": "The Chum Bucket", "description": "Home of chum. And Plankton.", "type": "Building" },
            { "id": "patrick_rock", "name": "Patrick's Rock", "description": "A large brown rock with a weather vane.", "type": "Building" },
            { "id": "jellyfish_fields", "name": "Jellyfish Fields", "description": "Wide open fields, perfect for jellyfishing!", "type": "District" }
        ],
        "connections+": [
            { "parent": "krusty_krab", "child": "chum_bucket" },
            { "parent": "krusty_krab", "child": "pineapple" },
            { "parent": "pineapple", "child": "patrick_rock" },
            { "parent": "pineapple", "child": "jellyfish_fields" }
        ]
    },
    "items+": {
        "spatula": { "name": "Spatula", "isUsable": false, "equipmentSlot": "weapon", "stats": { "attack": 5 } },
        "jellyfishing_net": { "name": "Jellyfishing Net", "isUsable": false, "equipmentSlot": "weapon", "stats": { "attack": 3 } },
        "squarepants": { "name": "SquarePants", "isUsable": false, "equipmentSlot": "armor", "stats": { "armor": 5 } }
    },
    "prices+": {
        "spatula": 10,
        "jellyfishing_net": 15
    },
    player: { "id": "player", "name": "SpongeBob SquarePants" },
    "npcs+": [
        { "id": "npc1", "name": "Patrick Star" },
        { "id": "npc2", "name": "Squidward Tentacles" },
        { "id": "npc3", "name": "Mr. Krabs" },
        { "id": "npc4", "name": "Plankton" }
    ],
    "initialState+": {
        "player": { "locationId": "pineapple", "items": ["spatula", "squarepants"], "deposit": 5, "stats": { "life": 100, "maxLife": 100, "attack": 5, "armor": 5, "level": 1, "exp": 0 } },
        "npc1": { "locationId": "patrick_rock", "items": [], "deposit": 0, "stats": { "life": 120, "maxLife": 120, "attack": 6, "armor": 4, "level": 1, "exp": 0 } },
        "npc2": { "locationId": "krusty_krab", "items": [], "deposit": 20, "stats": { "life": 80, "maxLife": 80, "attack": 3, "armor": 7, "level": 1, "exp": 0 } },
        "npc3": { "locationId": "krusty_krab", "items": [], "deposit": 100000, "stats": { "life": 150, "maxLife": 150, "attack": 10, "armor": 10, "level": 10, "exp": 0 } },
        "npc4": { "locationId": "chum_bucket", "items": [], "deposit": 1, "stats": { "life": 30, "maxLife": 30, "attack": 15, "armor": 2, "level": 5, "exp": 0 } }
    }
};