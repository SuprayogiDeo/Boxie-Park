const MAX_LEVEL = 3;

class GameScene extends Phaser.Scene {
    constructor() { super('GameScene'); }

    init(data) {
        this.currentLevel = data.level;
        this.roomId = data.roomId;
        this.initialPlayers = data.players || {};
    }

    create() {
        const self = this;
        this.hasKey = false;
        this.isWaitingAtDoor = false;
        this.isLevelClear = false;
        this.isMaster = false;
        this.canProceed = false;
        this.otherPlayers = {};
        this.winPopup = null;

        // FIX BUG BONEKA JATUH TERUS: aturan default group dikasih LANGSUNG pas bikin group-nya.
        this.otherPlayersGroup = this.physics.add.group({
            allowGravity: false,
            immovable: true
        });

        let g = this.add.graphics();
        g.fillStyle(0xffffff, 1); g.fillRect(0,0,40,40); g.generateTexture('box',40,40); g.clear();
        g.fillStyle(0xffff00, 1); g.fillCircle(15,15,15); g.generateTexture('key',30,30); g.clear();
        g.fillStyle(0x8B4513, 1); g.fillRect(0,0,50,70); g.generateTexture('door',50,70); g.destroy();

        // === SOLID FLOOR (anti tunneling) ===
        this.add.rectangle(400, 290, 800, 20, 0x666666);
        this.floor = this.add.rectangle(400, 340, 800, 120, 0x000000, 0);
        this.physics.add.existing(this.floor, true);
        // =====================================

        this.add.text(20, 20, `LEVEL ${this.currentLevel}`, { fontSize: '24px', fill: '#fff', fontWeight: 'bold' }).setDepth(1);
        this.doorWaitText = this.add.text(400, 45, '', { fontSize: '14px', fill: '#ffdd55' }).setOrigin(0.5).setDepth(1);

        const levelLayout = {
            1: { key: { x: 200, y: 250 }, door: { x: 700, y: 245 } },
            2: { key: { x: 400, y: 150 }, door: { x: 100, y: 245 } },
            3: { key: { x: 600, y: 150 }, door: { x: 400, y: 245 } }
        };
        const layout = levelLayout[this.currentLevel] || levelLayout[1];

        this.keySprite = this.physics.add.sprite(layout.key.x, layout.key.y, 'key');
        this.keySprite.body.allowGravity = false;

        this.doorSprite = this.physics.add.sprite(layout.door.x, layout.door.y, 'door');
        this.doorSprite.body.allowGravity = false;

        const myInfo = this.initialPlayers[socket.id] || {};
        const myColor = myInfo.color;
        const myName = myInfo.name || 'Player';

        this.player = self.physics.add.sprite(400, 50, 'box');
        this.player.setTint(myColor || 0x0088ff);
        this.player.setCollideWorldBounds(true);
        this.player.setMaxVelocity(250, 600); // FIX TUNNELING: cap fall speed
        self.physics.add.collider(this.player, this.floor);
        self.physics.add.collider(this.player, this.otherPlayersGroup);

        this.myNameText = this.add.text(this.player.x, this.player.y - 28, myName, { fontSize: '12px', fill: '#fff', fontWeight: 'bold' }).setOrigin(0.5).setDepth(2);

        self.physics.add.overlap(this.player, this.keySprite, () => {
            if (!this.hasKey) socket.emit('gameEvent', { action: 'ambilKunci' });
        });

        self.physics.add.overlap(this.player, this.doorSprite, () => {
            if (this.hasKey && !this.isWaitingAtDoor && !this.isLevelClear) {
                this.isWaitingAtDoor = true;
                socket.emit('gameEvent', { action: 'atDoor' });
                this.doorWaitText.setText('Waiting for other players to reach the door...');
                this.player.body.enable = false; // biar tween gerakinnya mulus, gak diganggu fisika lagi
                this.animatePlayerIntoDoor(this.player, this.myNameText);
            }
        });

        Object.keys(this.initialPlayers).forEach((id) => {
            if (id === socket.id) return;
            this.addOtherPlayer(self, this.initialPlayers[id]);
        });

        socket.off('roomUpdate');
        socket.off('playerMoved');
        socket.off('playerDisconnected');
        socket.off('gameEvent');
        socket.off('doorStatus');
        socket.off('levelClear');
        socket.off('allReadyForNext');
        socket.off('goToLobby');
        socket.off('roomClosed');

        socket.on('roomUpdate', (room) => {
            this.isMaster = (socket.id === room.masterId);

            Object.keys(room.players).forEach((id) => {
                if (id === socket.id) return;
                if (!this.otherPlayers[id]) this.addOtherPlayer(self, room.players[id]);
            });

            if (this.winPopup) this.refreshWinPopupText();
        });

        socket.on('playerMoved', ({ id, x, y }) => {
            const other = this.otherPlayers[id];
            if (other) {
                other.body.reset(x, y);
                if (other.nameText) other.nameText.setPosition(x, y - 28);
            }
        });

        socket.on('playerDisconnected', (playerId) => {
            const other = this.otherPlayers[playerId];
            if (other) {
                if (other.nameText) other.nameText.destroy();
                other.destroy();
                delete this.otherPlayers[playerId];
            }
        });

        socket.on('gameEvent', (data) => {
            if (data.action === 'ambilKunci') {
                this.hasKey = true;
                this.keySprite.setVisible(false);
                this.keySprite.body.enable = false;
            }
            // Pemain lain sampai duluan di pintu -> mainin animasi di sprite dia juga
            if (data.action === 'atDoorAnim' && data.id !== socket.id) {
                const other = this.otherPlayers[data.id];
                if (other) {
                    other.body.enable = false;
                    this.animatePlayerIntoDoor(other, other.nameText);
                }
            }
        });

        socket.on('doorStatus', ({ count, total }) => {
            if (!this.isLevelClear) this.doorWaitText.setText(`At the door: ${count}/${total}`);
        });

        socket.on('levelClear', () => {
            this.isLevelClear = true;
            this.doorWaitText.setText('');
            this.showWinPopup();
        });

        socket.on('allReadyForNext', () => {
            this.canProceed = true;
            this.refreshWinPopupText();
        });

        socket.on('goToLobby', () => {
            this.scene.start('LobbyScene', { roomId: this.roomId });
        });

        socket.on('roomClosed', () => {
            this.scene.start('MainMenuScene');
        });

        socket.emit('requestRoomUpdate');

        this.cursors = this.input.keyboard.createCursorKeys();
        this.moveLeft = false; this.moveRight = false; this.moveUp = false;

        const leftBtn = this.add.rectangle(120, 350, 150, 80, 0x00ff00).setInteractive();
        const leftLabel = this.add.text(70, 335, 'LEFT', { fontSize: '32px', fill: '#000', fontWeight: 'bold' });
        leftBtn.on('pointerdown', () => this.moveLeft = true).on('pointerup', () => this.moveLeft = false).on('pointerout', () => this.moveLeft = false);

        const rightBtn = this.add.rectangle(680, 350, 150, 80, 0x00ff00).setInteractive();
        const rightLabel = this.add.text(625, 335, 'RIGHT', { fontSize: '32px', fill: '#000', fontWeight: 'bold' });
        rightBtn.on('pointerdown', () => this.moveRight = true).on('pointerup', () => this.moveRight = false).on('pointerout', () => this.moveRight = false);

        const upBtn = this.add.rectangle(400, 350, 180, 80, 0xffaa00).setInteractive();
        const upLabel = this.add.text(340, 335, 'JUMP', { fontSize: '32px', fill: '#000', fontWeight: 'bold' });
        upBtn.on('pointerdown', () => this.moveUp = true).on('pointerup', () => this.moveUp = false).on('pointerout', () => this.moveUp = false);

        leftBtn.setDepth(10);
        rightBtn.setDepth(10);
        upBtn.setDepth(10);
        leftLabel.setDepth(11);
        rightLabel.setDepth(11);
        upLabel.setDepth(11);
    }

    addOtherPlayer(self, playerInfo) {
        const otherP = self.physics.add.sprite(playerInfo.x, playerInfo.y, 'box');
        otherP.setTint(playerInfo.color || 0xff0000);

        self.otherPlayersGroup.add(otherP);
        otherP.nameText = self.add.text(playerInfo.x, playerInfo.y - 28, playerInfo.name || 'Player', { fontSize: '12px', fill: '#fff', fontWeight: 'bold' }).setOrigin(0.5).setDepth(2);

        self.otherPlayers[playerInfo.id] = otherP;
    }

    // Animasi kecil "masuk pintu": sprite menyusut & memudar sambil bergerak ke posisi pintu
    animatePlayerIntoDoor(sprite, nameText) {
        this.tweens.add({
            targets: sprite,
            x: this.doorSprite.x,
            y: this.doorSprite.y - 10,
            scaleX: 0.3,
            scaleY: 0.3,
            alpha: 0.6,
            duration: 350,
            ease: 'Cubic.easeIn'
        });
        if (nameText) {
            this.tweens.add({ targets: nameText, alpha: 0, duration: 350 });
        }
    }

    showWinPopup() {
        this.readyForNext = false;
        const isLastLevel = this.currentLevel >= MAX_LEVEL;

        this.winPopup = this.add.container(400, 150).setDepth(20);
        const bg = this.add.rectangle(0, 0, 440, 220, 0x000000, 0.85);
        const title = this.add.text(0, -80, 'LEVEL CLEAR!', { fontSize: '32px', fill: '#00ff00', fontWeight: 'bold' }).setOrigin(0.5);
        this.readyText = this.add.text(0, -45, '', { fontSize: '13px', fill: '#fff', align: 'center' }).setOrigin(0.5);

        const readyBtn = this.add.rectangle(0, 10, 200, 50, 0xffdd55).setInteractive();
        const readyLabel = this.add.text(0, 10, 'READY', { fontSize: '18px', fill: '#000', fontWeight: 'bold' }).setOrigin(0.5);
        readyBtn.on('pointerdown', () => {
            this.readyForNext = !this.readyForNext;
            readyBtn.setFillStyle(this.readyForNext ? 0x00ff00 : 0xffdd55);
            socket.emit('toggleReadyNext');
        });

        this.nextBtn = this.add.rectangle(-60, 70, 140, 45, 0x555555).setInteractive();
        const nextLabel = this.add.text(-60, 70, isLastLevel ? 'ALL CLEAR' : 'NEXT LEVEL', { fontSize: '12px', fill: '#fff', fontWeight: 'bold' }).setOrigin(0.5);
        this.nextBtn.on('pointerdown', () => {
            if (this.canProceed && this.isMaster && !isLastLevel) socket.emit('nextLevel');
        });

        this.homeBtn = this.add.rectangle(90, 70, 140, 45, 0x555555).setInteractive();
        const homeLabel = this.add.text(90, 70, 'LOBBY', { fontSize: '16px', fill: '#fff', fontWeight: 'bold' }).setOrigin(0.5);
        this.homeBtn.on('pointerdown', () => {
            if (this.canProceed && this.isMaster) socket.emit('goToLobby');
        });

        this.winPopup.add([bg, title, this.readyText, readyBtn, readyLabel, this.nextBtn, nextLabel, this.homeBtn, homeLabel]);
        this.refreshWinPopupText();
    }

    refreshWinPopupText() {
        if (!this.readyText) return;
        const isLastLevel = this.currentLevel >= MAX_LEVEL;

        if (this.canProceed) {
            this.nextBtn.setFillStyle(isLastLevel ? 0x555555 : 0x00ff00);
            this.homeBtn.setFillStyle(0x0088ff);
            this.readyText.setText(this.isMaster
                ? (isLastLevel ? 'Semua level beres! Balik ke LOBBY.' : 'Everyone is ready! Pick Next Level or Lobby.')
                : 'Everyone is ready! Waiting for the Room Master...');
        } else {
            this.readyText.setText(this.isMaster
                ? 'Waiting for all players to tap READY...'
                : 'Tap READY when you want to continue.');
        }
    }

    update() {
        if (this.player && !this.isLevelClear && !this.isWaitingAtDoor) {
            if (this.cursors.left.isDown || this.moveLeft) {
                this.player.setVelocityX(-250);
            } else if (this.cursors.right.isDown || this.moveRight) {
                this.player.setVelocityX(250);
            } else {
                this.player.setVelocityX(0);
            }

            if ((this.cursors.up.isDown || this.moveUp) && this.player.body.touching.down) {
                this.player.setVelocityY(-450);
            }

            this.myNameText.setPosition(this.player.x, this.player.y - 28);

            let x = this.player.x; let y = this.player.y;
            if (this.player.oldPosition && (x !== this.player.oldPosition.x || y !== this.player.oldPosition.y)) {
                socket.emit('playerMovement', { x: x, y: y });
            }
            this.player.oldPosition = { x: x, y: y };
        }
    }
}