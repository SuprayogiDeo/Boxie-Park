const COLOR_NAMES = {
    0xff0000: 'MERAH',
    0x0088ff: 'BIRU',
    0x00ff00: 'HIJAU',
    0xffdd00: 'KUNING',
    0xaa00ff: 'UNGU',
    0x00ffff: 'CYAN'
};

class LobbyScene extends Phaser.Scene {
    constructor() { super('LobbyScene'); }

    init(data) {
        this.roomId = data.roomId;
        this.amReady = false;
        this.myColor = null;
        this.hoverMarkers = {};  // socketId -> Phaser.Text, transient hover indicator
        this.lockedMarkers = {}; // socketId -> Phaser.Text, permanent "nama nempel di warna terkunci"
        this.swatchRects = {};   // color -> rectangle, so we can grey out taken colors
    }

    create() {
        this.add.text(400, 40, `ROOM CODE: ${this.roomId}`, { fontSize: '24px', fill: '#fff', fontWeight: 'bold' }).setOrigin(0.5);
        this.add.text(400, 68, 'Share this code with your friends', { fontSize: '13px', fill: '#aaa' }).setOrigin(0.5);

        this.add.text(400, 102, 'PICK YOUR COLOR', { fontSize: '16px', fill: '#ffdd55' }).setOrigin(0.5);
        this.myColorText = this.add.text(400, 300, '', { fontSize: '14px', fill: '#fff', fontWeight: 'bold' }).setOrigin(0.5);
        this.colorHint = this.add.text(400, 320, '', { fontSize: '12px', fill: '#ff5555' }).setOrigin(0.5);

        const palette = [0xff0000, 0x0088ff, 0x00ff00, 0xffdd00, 0xaa00ff, 0x00ffff];
        const startX = 400 - ((palette.length - 1) * 60) / 2;

        palette.forEach((color, i) => {
            const x = startX + i * 60;
            const swatch = this.add.rectangle(x, 150, 45, 45, color).setInteractive();
            this.swatchRects[color] = swatch;

            swatch.on('pointerover', () => socket.emit('hoverColor', { color }));
            swatch.on('pointerdown', () => {
                if (swatch.getData('taken')) return;
                this.myColor = color;
                socket.emit('selectColor', { color });
                this.myColorText.setText(`Kamu pilih warna: ${COLOR_NAMES[color] || '?'}`);
                this.myColorText.setColor(Phaser.Display.Color.RGBToString(
                    (color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff
                ));
            });
        });

        this.statusText = this.add.text(400, 195, '', { fontSize: '15px', fill: '#ffdd55' }).setOrigin(0.5);
        this.listText = this.add.text(150, 225, '', { fontSize: '15px', fill: '#fff' });

        const readyBtn = this.add.rectangle(400, 340, 220, 50, 0xffdd55).setInteractive();
        this.readyLabel = this.add.text(400, 340, 'TOGGLE READY', { fontSize: '16px', fill: '#000', fontWeight: 'bold' }).setOrigin(0.5).setDepth(1);
        readyBtn.setDepth(0);
        readyBtn.on('pointerdown', () => {
            if (this.myColor === null) {
                this.colorHint.setText('Pick a color first!');
                return;
            }
            this.amReady = !this.amReady;
            readyBtn.setFillStyle(this.amReady ? 0x00ff00 : 0xffdd55);
            socket.emit('toggleReady');
        });

        socket.off('roomUpdate');
        socket.off('colorHoverUpdate');
        socket.off('goToLevelSelect');
        socket.off('roomClosed');
        socket.off('playerDisconnected');

        socket.on('roomUpdate', (room) => this.renderRoom(room));

        socket.on('colorHoverUpdate', ({ id, color }) => {
            if (id === socket.id) return; // gak usah nampilin hover diri sendiri, ganggu
            if (this.hoverMarkers[id]) { this.hoverMarkers[id].destroy(); delete this.hoverMarkers[id]; }
            const swatch = this.swatchRects[color];
            if (swatch) {
                const marker = this.add.text(swatch.x, swatch.y - 40, '...', { fontSize: '11px', fill: '#888' }).setOrigin(0.5);
                this.hoverMarkers[id] = marker;
            }
        });

        socket.on('goToLevelSelect', () => {
            this.scene.start('LevelSelectScene', { roomId: this.roomId });
        });

        socket.on('roomClosed', () => {
            this.scene.start('MainMenuScene');
        });

        socket.on('playerDisconnected', () => {
            this.statusText.setText('A player left the room.');
        });

        socket.emit('requestRoomUpdate');
    }

    renderRoom(room) {
        // Update swatches: grey out + disable any color already locked by someone else,
        // dan tempelin nama pemiliknya persis di atas swatch itu.
        Object.keys(this.lockedMarkers).forEach((id) => { this.lockedMarkers[id].destroy(); });
        this.lockedMarkers = {};

        Object.keys(this.swatchRects).forEach((colorKey) => {
            const color = parseInt(colorKey);
            const owner = Object.values(room.players).find(p => p.color === color);
            const swatch = this.swatchRects[color];

            if (owner) {
                swatch.setData('taken', owner.id !== socket.id);
                swatch.setFillStyle(owner.id !== socket.id ? 0x333333 : color);
                const label = owner.id === socket.id ? `${owner.name} (KAMU)` : owner.name;
                this.lockedMarkers[owner.id] = this.add.text(swatch.x, swatch.y - 32, label, {
                    fontSize: '10px', fill: '#fff', fontWeight: 'bold'
                }).setOrigin(0.5);
            } else {
                swatch.setData('taken', false);
                swatch.setFillStyle(color);
            }
        });

        const myInfo = room.players[socket.id];
        if (myInfo && myInfo.color !== null) {
            this.myColorText.setText(`Kamu pilih warna: ${COLOR_NAMES[myInfo.color] || '?'}`);
        }

        const ids = Object.keys(room.players);
        let lines = '';
        ids.forEach((id) => {
            const p = room.players[id];
            const tag = id === room.masterId ? ' (ROOM MASTER)' : '';
            const you = id === socket.id ? ' [YOU]' : '';
            const colorLabel = p.color !== null ? (COLOR_NAMES[p.color] || '?') : 'belum pilih warna';
            const displayName = p.name || `Player ${id.slice(0, 4)}`;
            lines += `${p.ready ? '[READY]' : '[.....]'} ${displayName}${tag}${you} - ${colorLabel}\n`;
        });
        this.listText.setText(lines);
        this.statusText.setText(`${ids.length}/${room.maxPlayers} players joined - waiting for everyone to be ready`);
    }
}