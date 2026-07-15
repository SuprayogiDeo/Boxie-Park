const config = {
    type: Phaser.AUTO,
    // FIX MULTI-TOUCH: by default only 1 finger is tracked, so holding
    // LEFT/RIGHT and JUMP at the same time on mobile silently drops one of them.
    input: {
        activePointers: 3
    },
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: 800, height: 400
    },
    physics: {
        default: 'arcade',
        arcade: {
            gravity: { y: 1000 },
            fps: 120, // check collisions more often, extra tunneling safety
            debug: false
        }
    },
    scene: [MainMenuScene, LobbyScene, LevelSelectScene, GameScene]
};

const game = new Phaser.Game(config);