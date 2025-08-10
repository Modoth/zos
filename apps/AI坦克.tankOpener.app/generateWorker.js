import { TILE_TYPE, DIRECTION, DIRECTION_VECTORS } from './constants.js'

export default ({ teamScript }) => `
                        const TILE_TYPE = ${JSON.stringify(TILE_TYPE)};
                        const DIRECTION = ${JSON.stringify(DIRECTION)};
                        const DIRECTION_VECTORS = ${JSON.stringify(DIRECTION_VECTORS)};

                        let myTeamName = '';
                        let myTankIds = [];
                        let fullGameState = {};
                        let scriptParameters = {}; // New: To store team-specific parameters
                        let requestQueue = [];

                        const tankApi = (tankId) => ({
                            moveForward: () => requestQueue.push({ type: 'ACTION', tankId, action: 'MOVE_FORWARD' }),
                            stop: () => requestQueue.push({ type: 'ACTION', tankId, action: 'STOP' }),
                            turn: (direction) => {
                                const dirValue = DIRECTION[direction];
                                if (typeof dirValue !== 'undefined') {
                                    requestQueue.push({ type: 'ACTION', tankId, action: 'TURN', value: dirValue });
                                }
                            },
                            shoot: () => requestQueue.push({ type: 'ACTION', tankId, action: 'SHOOT' })
                        });

                        const gameApi = {
                            getTankState: (id) => {
                                const teamTanks = fullGameState.myTanks.filter(t => t.teamName === myTeamName);
                                const augmentedTanks = teamTanks.map(tankData => {
                                    return {
                                        ...tankData,
                                        moveForward: tankApi(tankData.id).moveForward,
                                        stop: tankApi(tankData.id).stop,
                                        turn: tankApi(tankData.id).turn,
                                        shoot: tankApi(tankData.id).shoot
                                    };
                                });

                                if (id) {
                                    return augmentedTanks.find(t => t.id === id);
                                }
                                return augmentedTanks;
                            },
                            getVisibleMap: () => {
                                return {
                                    terrain: fullGameState.visibleTerrain,
                                    fogs: fullGameState.visibleFogs,
                                    visibleTanks: fullGameState.visibleTanks
                                };
                            },
                            log: (message) => postMessage({ type: 'LOG', message }),
                            params: scriptParameters // New: Expose team parameters to script
                        };

                        onmessage = (e) => {
                            if (e.data.type === 'INIT') {
                                myTeamName = e.data.teamName;
                                myTankIds = e.data.myTankIds;
                                scriptParameters = e.data.parameter; // New: Receive parameters
                            } else if (e.data.type === 'UPDATE_STATE') {
                                fullGameState = e.data.state;
                                requestQueue = [];
                                try {
                                    // Filter myTanks to ensure only current team's tanks are passed to the script
                                    const tanks = myTankIds.map(id => {
                                        const tankData = fullGameState.myTanks.find(t => t.id === id);
                                        if (!tankData) return null; // Tank might have been destroyed
                                        return {
                                            ...tankData,
                                            moveForward: tankApi(id).moveForward,
                                            stop: tankApi(id).stop,
                                            turn: tankApi(id).turn,
                                            shoot: tankApi(id).shoot
                                        };
                                    }).filter(t => t !== null);
                                    
                                    const game = gameApi;

                                    (function(tanks, game) {
                                        ${teamScript}
                                    }).call(null, tanks, game);

                                } catch (error) {
                                    postMessage({ type: 'ERROR', error: error.message });
                                } finally {
                                    postMessage({ type: 'REQUESTS', requests: requestQueue });
                                }
                            }
                        };
                    `
