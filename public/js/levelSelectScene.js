class LevelSelectScene extends Phaser.Scene {
    constructor() { super('LevelSelectScene'); }

    init(data) {
        this.roomId = data.roomId;
        this.isMaster = false;
    }

    create() {
        this.add.text(400, 50, 'SELECT LEVEL', { fontSize: '32px', fill: '#fff', fontWeight: 'bold' }).setOrigin(0.5);
        this.infoText = this.add.text(400, 90, '', { fontSize: '16px', fill: '#aaa' }).setOrigin(0.5);

        const levelBoxes = [
            { x: 220, label: 'LEVEL 1' },
            { x: 400, label: 'LEVEL 2' },
            { x: 580, label: 'LEVEL 3' }
        ];

        const buttons = levelBoxes.map((cfg) => {
            const btn = this.add.rectangle(cfg.x, 220, 110, 110, 0x00ff00).setInteractive();
            this.add.text(cfg.x, 220, cfg.label, { fontSize: '20px', fill: '#000', fontWeight: 'bold' }).setOrigin(0.5);
            return btn;
        });

        buttons.forEach((btn, i) => {
            btn.on('pointerdown', () => {
                if (this.isMaster) socket.emit('selectLevel', { level: i + 1 });
            });
        });

        socket.off('roomUpdate');
        socket.off('startGame');
        socket.off('roomClosed');

        socket.on('roomUpdate', (room) => {
            this.isMaster = (socket.id === room.masterId);
            this.infoText.setText(this.isMaster
                ? 'You are the Room Master. Pick a level for everyone.'
                : 'Waiting for the Room Master to pick a level...');
        });

        socket.on('startGame', ({ level, players }) => {
            this.scene.start('GameScene', { level, roomId: this.roomId, players });
        });

        socket.on('roomClosed', () => {
            this.scene.start('MainMenuScene');
        });

        socket.emit('requestRoomUpdate');
    }
}