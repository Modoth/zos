import { Application, Assets, Sprite, Texture, Text, Container } from '/cdn/cdnjs.cloudflare.com/ajax/libs/pixi.js/8.11.0/pixi.min.mjs';

        const i18n = {
            'zh-CN': {
                appName: '古堡探险',
                menuSave: '保存进度',
                modalTitle: '提示',
                modalConfirm: '确认',
                modalCancel: '取消',
                modalClose: '关闭',
                bookTitle: '书籍',
                readBook: '阅读',
                takeBook: '拿走',
                putBackBook: '放回',
                carryBook: '携带',
                noBookSelected: '请选择一本书进行操作。',
                bookReadError: '无法加载书籍内容。',
                bookNotFound: '书籍未找到。',
                gameSaved: '游戏进度已保存。',
                gameLoaded: '游戏进度已加载。',
                saveError: '保存失败。',
                loadError: '加载失败。',
                welcomeMessage: '欢迎来到古堡探险！点击或使用键盘移动角色，按空格键与书架互动。',
                interactMessage: '按空格键与书架互动。',
                floor: '楼层',
                room: '房间',
                backpack: '背包',
                bookshelfEmpty: '书架上没有书了。',
                backpackEmpty: '背包里没有书。',
                carriedBook: '已携带: ',
                alreadyCarryingBook: '你已经携带了一本书，请先放下。',
                noValidSaveFound: '未找到有效的存档，开始新游戏。'
            }
        };
        const currentLang = 'zh-CN';
        const getText = (key) => i18n[currentLang][key] || key;

        const ModalService = (() => {
            const modalsContainer = document.getElementById('modals');

            const createModalElement = (title, message, type) => {
                const modalWrapper = document.createElement('div');
                modalWrapper.className = 'modal-wrapper';
                modalWrapper.innerHTML = `\n                    <div class="modal-backdrop"></div>\n                    <div class="modal-content">\n                        <div class="modal-header">\n                            <h3>${title}</h3>\n                            <button class="modal-close-button">×</button>\n                        </div>\n                        <div class="modal-body">\n                            <p>${message}</p>\n                            ${type === 'prompt' ? '<input type="text" class="modal-input" />' : ''}\n                        </div>\n                        <div class="modal-footer">\n                            ${type === 'confirm' || type === 'prompt' ? `<button class="modal-cancel-button">${getText('modalCancel')}</button>` : ''}\n                            <button class="modal-ok-button">${getText('modalConfirm')}</button>\n                        </div>\n                    </div>\n                `;
                modalsContainer.appendChild(modalWrapper);
                return modalWrapper;
            };

            const removeModalElement = (modalWrapper) => {
                modalsContainer.removeChild(modalWrapper);
            };

            const showModal = (title, message, type = 'alert') => {
                return new Promise(resolve => {
                    const modalWrapper = createModalElement(title, message, type);
                    const okButton = modalWrapper.querySelector('.modal-ok-button');
                    const cancelButton = modalWrapper.querySelector('.modal-cancel-button');
                    const closeButton = modalWrapper.querySelector('.modal-close-button');
                    const inputElement = modalWrapper.querySelector('.modal-input');

                    const cleanup = (value) => {
                        removeModalElement(modalWrapper);
                        resolve(value);
                    };

                    okButton.onclick = () => cleanup(type === 'prompt' ? inputElement.value : true);
                    if (cancelButton) {
                        cancelButton.onclick = () => cleanup(false);
                    }
                    if (closeButton) {
                        closeButton.onclick = () => cleanup(false);
                    }
                });
            };

            return {
                alert: (message, title = getText('modalTitle')) => showModal(title, message, 'alert'),
                confirm: (message, title = getText('modalTitle')) => showModal(title, message, 'confirm'),
                prompt: (message, title = getText('modalTitle')) => showModal(title, message, 'prompt')
            };
        })();

        const GameConstants = {
            TILE_SIZE: 64,
            PLAYER_SPEED: 5,
            ASSET_PATH: './assets/',
            SAVE_FILE_NAME: 'castle_adventure_save.json',
            MAP_SIZE: { width: 4, height: 4 }, /* Rooms per floor in grid */
            ROOM_TILE_SIZE: { width: 10, height: 10 }, /* Tiles per room */
            BOOKSHELVES_PER_ROOM: 1,
            BOOKS_PER_BOOKSHELF: 2,
            FLOORS_PER_BOOK_FACTOR: 0.1 /* A factor determining how many books fit on a floor. Lower means more floors. */
        };

        const UIManager = (() => {
            let bookViewerIframe = null;
            let currentBookPanel = null;
            let currentNotification = null;
            let gameInfoPanel = null;

            const init = () => {
                const appDiv = document.getElementById('app');
                bookViewerIframe = document.createElement('iframe');
                bookViewerIframe.id = 'book-viewer';
                appDiv.appendChild(bookViewerIframe);

                currentBookPanel = document.createElement('div');
                currentBookPanel.id = 'book-panel';
                appDiv.appendChild(currentBookPanel);

                currentNotification = document.createElement('div');
                currentNotification.id = 'notification';
                appDiv.appendChild(currentNotification);

                gameInfoPanel = document.createElement('div');
                gameInfoPanel.id = 'game-info';
                gameInfoPanel.innerHTML = `\n                    <p>${getText('floor')}: <span id="info-floor">1</span></p>\n                    <p>${getText('room')}: <span id="info-room">1</span></p>\n                    <p>${getText('backpack')}: <span id="info-backpack">${getText('backpackEmpty')}</span></p>\n                `;
                appDiv.appendChild(gameInfoPanel);
            };

            const updateGameInfo = (floor, roomCoords, backpackBookTitle) => {
                document.getElementById('info-floor').textContent = floor;
                document.getElementById('info-room').textContent = `${roomCoords.x},${roomCoords.y}`;
                document.getElementById('info-backpack').textContent = backpackBookTitle ? `${getText('carriedBook')}${backpackBookTitle}` : getText('backpackEmpty');
            };

            const showBookViewer = (url) => {
                if (url) {
                    bookViewerIframe.src = url;
                    bookViewerIframe.style.display = 'block';
                } else {
                    ModalService.alert(getText('bookReadError'));
                }
            };

            const hideBookViewer = () => {
                bookViewerIframe.src = 'about:blank';
                bookViewerIframe.style.display = 'none';
            };

            const showBookPanel = (bookshelf, playerHasBook) => {
                let booksHtml = bookshelf.books.map((book, index) => `\n                    <button data-action="read" data-index="${index}">${getText('readBook')} - ${book.title}</button>\n                    <button data-action="take" data-index="${index}">${getText('takeBook')} - ${book.title}</button>\n                `).join('<br>');

                if (bookshelf.books.length === 0) {
                    booksHtml += `<p>${getText('bookshelfEmpty')}</p>`;
                }

                if (playerHasBook) {
                    booksHtml += `<br><button data-action="put-back">${getText('putBackBook')}</button>`;
                }

                currentBookPanel.innerHTML = `\n                    <h3>${getText('bookTitle')}</h3>\n                    ${booksHtml}\n                    <button data-action="close">${getText('modalClose')}</button>\n                `;
                currentBookPanel.style.display = 'flex'; // Use flex for column layout
            };

            const hideBookPanel = () => {
                currentBookPanel.style.display = 'none';
            };

            const showNotification = (message, duration = 3000) => {
                currentNotification.textContent = message;
                currentNotification.style.opacity = '1';
                currentNotification.style.display = 'block';

                clearTimeout(currentNotification.timeoutId);
                currentNotification.timeoutId = setTimeout(() => {
                    currentNotification.style.opacity = '0';
                    setTimeout(() => currentNotification.style.display = 'none', 500);
                }, duration);
            };

            return {
                init,
                updateGameInfo,
                showBookViewer,
                hideBookViewer,
                showBookPanel,
                hideBookPanel,
                showNotification,
                getBookPanel: () => currentBookPanel
            };
        })();

        const FileHandler = (() => {
            let currentFilePath = null;
            let fileApiAvailable = false;

            const init = async () => {
                if (typeof $file !== 'undefined' && typeof $file.read === 'function' && typeof $file.write === 'function') {
                    fileApiAvailable = true;
                    try {
                        const path = await $file.path();
                        if (path) {
                            currentFilePath = path;
                            UIManager.showNotification(`${getText('gameLoaded')}: ${currentFilePath}`);
                        }
                    } catch (e) {
                        console.warn("File path not available or error (expected if no file is open):", e);
                    }
                }
            };

            const loadBooks = async () => {
                if (fileApiAvailable && currentFilePath) {
                    try {
                        const buffer = await $file.read();
                        const decoder = new TextDecoder('utf-8');
                        const jsonString = decoder.decode(buffer);
                        const data = JSON.parse(jsonString);
                        if (data && Array.isArray(data.books)) {
                            return data.books; // Assume it's an array of {title, url}
                        }
                    } catch (e) {
                        console.error("Error reading or parsing book file:", e);
                        ModalService.alert(`${getText('loadError')}: ${e.message}`);
                    }
                }
                return [
                    { title: '魔法入门', url: 'https://example.com/magic_intro.html' },
                    { title: '元素奥秘', url: 'https://example.com/elemental_secrets.html' },
                    { title: '符文解读', url: 'https://example.com/rune_reading.html' },
                    { title: '高级咒语', url: 'https://example.com/advanced_spells.html' },
                    { title: '城堡历史', url: 'https://example.com/castle_history.html' },
                    { title: '炼金术基础', url: 'https://example.com/alchemy_basics.html' },
                    { title: '暗影生物', url: 'https://example.com/shadow_creatures.html' },
                    { title: '古代遗迹', url: 'https://example.com/ancient_ruins.html' }
                ];
            };

            const saveGame = async (gameState) => {
                if (!fileApiAvailable || !currentFilePath) {
                    ModalService.alert(`${getText('saveError')}: 没有可用的文件路径。`);
                    return false;
                }
                try {
                    const jsonString = JSON.stringify(gameState, null, 2);
                    const encoder = new TextEncoder();
                    const buffer = encoder.encode(jsonString);
                    await $file.write(buffer.buffer);
                    UIManager.showNotification(getText('gameSaved'));
                    return true;
                } catch (e) {
                    console.error("Error saving game:", e);
                    ModalService.alert(`${getText('saveError')}: ${e.message}`);
                    return false;
                }
            };

            const isFileApiAvailable = () => fileApiAvailable && currentFilePath;
            const getFilePath = () => currentFilePath;

            return {
                init,
                loadBooks,
                saveGame,
                isFileApiAvailable,
                getFilePath
            };
        })();

        const Player = (() => {
            let sprite;
            let currentFloorIndex = 0;
            let currentRoomCoords = { x: 0, y: 0 };
            let backpackBook = null;

            const init = (texture) => {
                sprite = new Sprite(texture);
                sprite.anchor.set(0.5);
                sprite.x = (GameConstants.ROOM_TILE_SIZE.width * GameConstants.TILE_SIZE) / 2;
                sprite.y = (GameConstants.ROOM_TILE_SIZE.height * GameConstants.TILE_SIZE) / 2;
                sprite.width = GameConstants.TILE_SIZE * 0.8;
                sprite.height = GameConstants.TILE_SIZE * 0.8;
            };

            const getSprite = () => sprite;
            const getPosition = () => ({ x: sprite.x, y: sprite.y });
            const setPosition = (x, y) => { sprite.x = x; sprite.y = y; };

            const move = (dx, dy) => {
                const newX = sprite.x + dx;
                const newY = sprite.y + dy;

                const minX = GameConstants.TILE_SIZE / 2;
                const maxX = (GameConstants.ROOM_TILE_SIZE.width * GameConstants.TILE_SIZE) - GameConstants.TILE_SIZE / 2;
                const minY = GameConstants.TILE_SIZE / 2;
                const maxY = (GameConstants.ROOM_TILE_SIZE.height * GameConstants.TILE_SIZE) - GameConstants.TILE_SIZE / 2;

                sprite.x = Math.max(minX, Math.min(newX, maxX));
                sprite.y = Math.max(minY, Math.min(newY, maxY));
            };

            const getCurrentFloor = () => currentFloorIndex;
            const setCurrentFloor = (index) => { currentFloorIndex = index; };

            const getCurrentRoom = () => currentRoomCoords;
            const setCurrentRoom = (x, y) => { currentRoomCoords = { x, y }; };

            const getBackpackBook = () => backpackBook;
            const setBackpackBook = (book) => { backpackBook = book; };

            const saveState = () => ({
                x: sprite.x,
                y: sprite.y,
                floorIndex: currentFloorIndex,
                roomX: currentRoomCoords.x,
                roomY: currentRoomCoords.y,
                backpackBook: backpackBook ? { title: backpackBook.title, url: backpackBook.url } : null
            });

            const loadState = (state) => {
                sprite.x = state.x;
                sprite.y = state.y;
                currentFloorIndex = state.floorIndex;
                currentRoomCoords = { x: state.roomX, y: state.roomY };
                backpackBook = state.backpackBook ? { ...state.backpackBook } : null;
            };

            return {
                init,
                getSprite,
                getPosition,
                setPosition,
                move,
                getCurrentFloor,
                setCurrentFloor,
                getCurrentRoom,
                setCurrentRoom,
                getBackpackBook,
                setBackpackBook,
                saveState,
                loadState
            };
        })();

        class Book {
            constructor(title, url) {
                this.title = title;
                this.url = url;
            }

            read() {
                UIManager.showBookViewer(this.url);
            }
        }

        const Castle = (() => {
            let floors = [];

            const generateCastle = (books) => {
                if (!books || books.length === 0) {
                    console.warn("No books to generate castle with. Creating a minimal castle.");
                    books = [{ title: '默认书', url: 'https://example.com/default.html' }]; // Ensure at least one book for minimal castle
                }

                const booksPerRoom = GameConstants.BOOKSHELVES_PER_ROOM * GameConstants.BOOKS_PER_BOOKSHELF;
                const roomsPerFloor = GameConstants.MAP_SIZE.width * GameConstants.MAP_SIZE.height;
                const booksPerFloor = booksPerRoom * roomsPerFloor;

                // Calculate total floors needed based on books and a factor for sparsity
                const numFloors = Math.max(1, Math.ceil(books.length / (booksPerFloor * GameConstants.FLOORS_PER_BOOK_FACTOR)));

                let bookIndex = 0;
                floors = []; // Reset floors

                for (let f = 0; f < numFloors; f++) {
                    const floor = { rooms: [] };
                    for (let y = 0; y < GameConstants.MAP_SIZE.height; y++) {
                        for (let x = 0; x < GameConstants.MAP_SIZE.width; x++) {
                            const room = {
                                coords: { x, y },
                                bookshelves: []
                            };
                            for (let bs = 0; bs < GameConstants.BOOKSHELVES_PER_ROOM; bs++) {
                                const bookshelf = {
                                    id: `bs-${f}-${x}-${y}-${bs}`,
                                    position: {
                                        x: (bs % 2 === 0 ? GameConstants.TILE_SIZE * 2 : GameConstants.TILE_SIZE * (GameConstants.ROOM_TILE_SIZE.width - 2)),
                                        y: GameConstants.TILE_SIZE * (2 + bs * 3) // Spread out bookshelves a bit
                                    },
                                    books: []
                                };
                                for (let b = 0; b < GameConstants.BOOKS_PER_BOOKSHELF; b++) {
                                    if (bookIndex < books.length) {
                                        bookshelf.books.push(new Book(books[bookIndex].title, books[bookIndex].url));
                                        bookIndex++;
                                    }
                                }
                                room.bookshelves.push(bookshelf);
                            }
                            floor.rooms.push(room);
                        }
                    }
                    floors.push(floor);
                }
            };

            const getFloor = (floorIndex) => floors[floorIndex];
            const getRoom = (floorIndex, roomX, roomY) => {
                const floor = floors[floorIndex];
                if (!floor) return null;
                return floor.rooms.find(r => r.coords.x === roomX && r.coords.y === roomY);
            };

            const saveState = () => {
                return floors.map(floor => ({
                    rooms: floor.rooms.map(room => ({
                        coords: room.coords,
                        bookshelves: room.bookshelves.map(bs => ({
                            id: bs.id,
                            books: bs.books.map(b => ({ title: b.title, url: b.url }))
                        }))
                    }))
                }));
            };

            const loadState = (savedFloors) => {
                floors = savedFloors.map(floorData => ({
                    rooms: floorData.rooms.map(roomData => ({
                        coords: roomData.coords,
                        bookshelves: roomData.bookshelves.map(bsData => ({
                            id: bsData.id,
                            position: bsData.position, // Assuming position is always derived or static
                            books: bsData.books.map(b => new Book(b.title, b.url))
                        }))
                    }))
                }));
            };

            return {
                generateCastle,
                getFloor,
                getRoom,
                saveState,
                loadState
            };
        })();

        const GameEngine = (() => {
            let app;
            let playerSprite;
            let currentRoomContainer;
            const bookshelfSprites = new Map();
            const keyboardState = {};
            let spacePressedLastFrame = false;

            const init = async (containerId) => {
                app = new Application({
                    width: GameConstants.ROOM_TILE_SIZE.width * GameConstants.TILE_SIZE,
                    height: GameConstants.ROOM_TILE_SIZE.height * GameConstants.TILE_SIZE,
                    backgroundColor: 0x1a1a1a,
                    antialias: true,
                    resolution: window.devicePixelRatio || 1
                });
                document.getElementById(containerId).appendChild(app.canvas);

                await Assets.load('player_texture', 'https://pixijs.com/assets/bunny.png');
                await Assets.load('bookshelf_texture', 'https://pixijs.com/assets/eggHead.png');

                playerSprite = Player.getSprite();
                playerSprite.texture = Assets.get('player_texture');
                app.stage.addChild(playerSprite);

                document.addEventListener('keydown', (e) => {
                    keyboardState[e.code] = true;
                    if (e.code === 'Space' && !spacePressedLastFrame) {
                        handleSpacebarInteraction();
                    }
                    spacePressedLastFrame = (e.code === 'Space');
                });
                document.addEventListener('keyup', (e) => {
                    keyboardState[e.code] = false;
                    if (e.code === 'Space') {
                        spacePressedLastFrame = false;
                    }
                });

                app.ticker.add(gameLoop);
            };

            const gameLoop = () => {
                let dx = 0;
                let dy = 0;

                if (keyboardState['ArrowUp'] || keyboardState['KeyW']) dy -= GameConstants.PLAYER_SPEED;
                if (keyboardState['ArrowDown'] || keyboardState['KeyS']) dy += GameConstants.PLAYER_SPEED;
                if (keyboardState['ArrowLeft'] || keyboardState['KeyA']) dx -= GameConstants.PLAYER_SPEED;
                if (keyboardState['ArrowRight'] || keyboardState['KeyD']) dx += GameConstants.PLAYER_SPEED;

                Player.move(dx, dy);
                checkRoomTransitions();
                checkBookshelfProximity();
            };

            const checkRoomTransitions = () => {
                const playerPos = Player.getPosition();
                const currentRoomCoords = Player.getCurrentRoom();
                let newRoomX = currentRoomCoords.x;
                let newRoomY = currentRoomCoords.y;
                let movedToNewRoom = false;

                const roomWidth = GameConstants.ROOM_TILE_SIZE.width * GameConstants.TILE_SIZE;
                const roomHeight = GameConstants.ROOM_TILE_SIZE.height * GameConstants.TILE_SIZE;

                if (playerPos.x < 0 && currentRoomCoords.x > 0) {
                    newRoomX--;
                    Player.setPosition(roomWidth + playerPos.x, playerPos.y);
                    movedToNewRoom = true;
                } else if (playerPos.x > roomWidth && currentRoomCoords.x < GameConstants.MAP_SIZE.width - 1) {
                    newRoomX++;
                    Player.setPosition(playerPos.x - roomWidth, playerPos.y);
                    movedToNewRoom = true;
                } else if (playerPos.y < 0 && currentRoomCoords.y > 0) {
                    newRoomY--;
                    Player.setPosition(playerPos.x, roomHeight + playerPos.y);
                    movedToNewRoom = true;
                } else if (playerPos.y > roomHeight && currentRoomCoords.y < GameConstants.MAP_SIZE.height - 1) {
                    newRoomY++;
                    Player.setPosition(playerPos.x, playerPos.y - roomHeight);
                    movedToNewRoom = true;
                }

                if (movedToNewRoom) {
                    Player.setCurrentRoom(newRoomX, newRoomY);
                    renderCurrentRoom();
                    UIManager.updateGameInfo(Player.getCurrentFloor() + 1, Player.getCurrentRoom(), Player.getBackpackBook()?.title);
                }
            };

            let lastInteractingBookshelf = null;
            const checkBookshelfProximity = () => {
                const playerBounds = playerSprite.getBounds();
                let foundInteractingBookshelf = null;

                const currentRoom = Castle.getRoom(Player.getCurrentFloor(), Player.getCurrentRoom().x, Player.getCurrentRoom().y);
                if (!currentRoom) return;

                for (const bookshelf of currentRoom.bookshelves) {
                    const bsSprite = bookshelfSprites.get(bookshelf.id);
                    if (bsSprite && playerBounds.intersects(bsSprite.getBounds())) {
                        foundInteractingBookshelf = bookshelf;
                        break;
                    }
                }

                if (foundInteractingBookshelf && foundInteractingBookshelf !== lastInteractingBookshelf) {
                    UIManager.showNotification(getText('interactMessage'), 2000);
                }
                lastInteractingBookshelf = foundInteractingBookshelf;
            };

            const handleSpacebarInteraction = () => {
                const playerBounds = playerSprite.getBounds();
                const currentRoom = Castle.getRoom(Player.getCurrentFloor(), Player.getCurrentRoom().x, Player.getCurrentRoom().y);
                if (!currentRoom) return;

                let interactingBookshelf = null;
                for (const bookshelf of currentRoom.bookshelves) {
                    const bsSprite = bookshelfSprites.get(bookshelf.id);
                    if (bsSprite && playerBounds.intersects(bsSprite.getBounds())) {
                        interactingBookshelf = bookshelf;
                        break;
                    }
                }

                if (interactingBookshelf) {
                    UIManager.showBookPanel(interactingBookshelf, !!Player.getBackpackBook());
                    UIManager.getBookPanel().onclick = (event) => {
                        const target = event.target;
                        const action = target.dataset.action;
                        const bookIndex = parseInt(target.dataset.index);

                        if (action === 'read') {
                            if (interactingBookshelf.books[bookIndex]) {
                                interactingBookshelf.books[bookIndex].read();
                            } else {
                                ModalService.alert(getText('noBookSelected'));
                            }
                        } else if (action === 'take') {
                            if (Player.getBackpackBook()) {
                                ModalService.alert(getText('alreadyCarryingBook'));
                            } else if (interactingBookshelf.books[bookIndex]) {
                                const book = interactingBookshelf.books.splice(bookIndex, 1)[0];
                                Player.setBackpackBook(book);
                                UIManager.showNotification(`${getText('takeBook')}: ${book.title}`);
                            } else {
                                ModalService.alert(getText('noBookSelected'));
                            }
                        } else if (action === 'put-back') {
                            const carriedBook = Player.getBackpackBook();
                            if (carriedBook) {
                                interactingBookshelf.books.push(carriedBook);
                                Player.setBackpackBook(null);
                                UIManager.showNotification(`${getText('putBackBook')}: ${carriedBook.title}`);
                            } else {
                                ModalService.alert(getText('backpackEmpty'));
                            }
                        }
                        UIManager.hideBookPanel();
                        UIManager.updateGameInfo(Player.getCurrentFloor() + 1, Player.getCurrentRoom(), Player.getBackpackBook()?.title);
                        renderCurrentRoom();
                    };
                } else if (UIManager.getBookPanel().style.display !== 'none') { // If panel is open but no bookshelf interacted
                     UIManager.hideBookPanel(); // Close panel if space is pressed without interacting bookshelf
                }
            };

            const renderCurrentRoom = () => {
                if (currentRoomContainer) {
                    app.stage.removeChild(currentRoomContainer);
                    currentRoomContainer.destroy({ children: true });
                }
                currentRoomContainer = new Container();
                app.stage.addChildAt(currentRoomContainer, 0);
                bookshelfSprites.clear();

                const currentRoom = Castle.getRoom(Player.getCurrentFloor(), Player.getCurrentRoom().x, Player.getCurrentRoom().y);
                if (!currentRoom) {
                    console.error("Current room not found!");
                    return;
                }

                const background = new Sprite(Texture.WHITE);
                background.tint = 0x333333;
                background.width = GameConstants.ROOM_TILE_SIZE.width * GameConstants.TILE_SIZE;
                background.height = GameConstants.ROOM_TILE_SIZE.height * GameConstants.TILE_SIZE;
                currentRoomContainer.addChild(background);

                const bookshelfTexture = Assets.get('bookshelf_texture');
                currentRoom.bookshelves.forEach(bookshelf => {
                    const bsSprite = new Sprite(bookshelfTexture);
                    bsSprite.anchor.set(0.5);
                    bsSprite.x = bookshelf.position.x;
                    bsSprite.y = bookshelf.position.y;
                    bsSprite.width = GameConstants.TILE_SIZE;
                    bsSprite.height = GameConstants.TILE_SIZE;

                    if (bookshelf.books.length === 0) {
                        bsSprite.tint = 0x888888;
                    } else {
                        bsSprite.tint = 0xFFFFFF;
                    }

                    currentRoomContainer.addChild(bsSprite);
                    bookshelfSprites.set(bookshelf.id, bsSprite);
                });
            };

            return {
                init,
                renderCurrentRoom,
                getPlayerSprite: () => playerSprite,
                app: app // Expose app instance if needed by Player.init for initial texture set
            };
        })();

        const App = (() => {
            let bookData = [];

            const init = async () => {
                UIManager.init();
                await FileHandler.init();

                if (typeof $window !== 'undefined' && typeof $window.registerMenus === 'function') {
                    const menus = [];
                    if (FileHandler.isFileApiAvailable()) {
                        menus.push({
                            id: 'saveGame',
                            name: getText('menuSave'),
                            execute: saveGame
                        });
                    }
                    if (menus.length > 0) {
                        try {
                            await $window.registerMenus(...menus);
                        } catch (e) {
                            console.error("Error registering menus:", e);
                        }
                    }
                }

                bookData = await FileHandler.loadBooks();
                Castle.generateCastle(bookData);

                await GameEngine.init('app');
                Player.init(Assets.get('player_texture')); // Player init with loaded texture

                await loadGame();

                UIManager.updateGameInfo(Player.getCurrentFloor() + 1, Player.getCurrentRoom(), Player.getBackpackBook()?.title);
                UIManager.showNotification(getText('welcomeMessage'), 5000);
                GameEngine.renderCurrentRoom();
            };

            const saveGame = async () => {
                const gameState = {
                    player: Player.saveState(),
                    castle: Castle.saveState()
                };
                await FileHandler.saveGame(gameState);
            };

            const loadGame = async () => {
                if (FileHandler.isFileApiAvailable()) {
                    try {
                        const buffer = await $file.read();
                        if (!buffer || buffer.byteLength === 0) {
                             UIManager.showNotification(getText('noValidSaveFound'));
                             return; // No content or empty file, proceed with new game
                        }
                        const decoder = new TextDecoder('utf-8');
                        const jsonString = decoder.decode(buffer);
                        const savedState = JSON.parse(jsonString);

                        if (savedState.player && savedState.castle) {
                            Castle.loadState(savedState.castle);
                            Player.loadState(savedState.player);
                            UIManager.showNotification(getText('gameLoaded'));
                        } else {
                            UIManager.showNotification(getText('noValidSaveFound'));
                        }
                    } catch (e) {
                        console.warn("No saved game found or error loading save:", e);
                        UIManager.showNotification(getText('noValidSaveFound'));
                    }
                }
            };

            return {
                init
            };
        })();

        document.addEventListener('DOMContentLoaded', App.init);