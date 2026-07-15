class MainMenuScene extends Phaser.Scene {
    constructor() { super('MainMenuScene'); }

    create() {
        this.add.text(400, 60, 'BOXIE PARK', { fontSize: '40px', fill: '#fff', fontWeight: 'bold' }).setOrigin(0.5);
        this.add.text(400, 98, 'Play together with friends', { fontSize: '18px', fill: '#aaa' }).setOrigin(0.5);

        this.helloText = this.add.text(400, 130, '', { fontSize: '14px', fill: '#ffdd55' }).setOrigin(0.5);
        this.refreshHelloText();

        this.errorText = this.add.text(400, 340, '', { fontSize: '16px', fill: '#ff5555' }).setOrigin(0.5);

        const createBtn = this.add.rectangle(400, 190, 260, 60, 0x00ff00).setInteractive();
        this.add.text(400, 190, 'CREATE ROOM', { fontSize: '20px', fill: '#000', fontWeight: 'bold' }).setOrigin(0.5);

        const joinBtn = this.add.rectangle(400, 260, 260, 60, 0x00aaff).setInteractive();
        this.add.text(400, 260, 'JOIN ROOM', { fontSize: '20px', fill: '#000', fontWeight: 'bold' }).setOrigin(0.5);

        const nameBtn = this.add.rectangle(400, 310, 260, 34, 0x555555).setInteractive();
        this.add.text(400, 310, 'GANTI NAMA', { fontSize: '13px', fill: '#fff', fontWeight: 'bold' }).setOrigin(0.5);
        nameBtn.on('pointerdown', () => {
            if (window.PicoNameGate.canChangeName()) {
                window.PicoNameGate.openOverlay();
                // overlay-nya HTML biasa, begitu ditutup kita refresh teks sapaan
                const check = setInterval(() => {
                    if (document.getElementById('nameOverlay').style.display === 'none') {
                        clearInterval(check);
                        this.refreshHelloText();
                    }
                }, 200);
            } else {
                this.errorText.setText(`Nama baru bisa diganti lagi dalam ${window.PicoNameGate.daysLeft()} hari.`);
            }
        });

        createBtn.on('pointerdown', () => {
            const input = prompt('How many players in total? (2-4)', '2');
            if (input === null) return;
            const maxPlayers = Math.max(2, Math.min(4, parseInt(input) || 2));
            socket.emit('createRoom', { maxPlayers, name: window.PicoNameGate.getName() });
        });

        joinBtn.on('pointerdown', () => {
            const code = prompt('Enter room code:');
            if (!code) return;
            socket.emit('joinRoom', { roomId: code.trim().toUpperCase(), name: window.PicoNameGate.getName() });
        });

        socket.off('roomCreated');
        socket.off('roomJoined');
        socket.off('joinError');

        socket.on('roomCreated', ({ roomId }) => {
            this.scene.start('LobbyScene', { roomId });
        });

        socket.on('roomJoined', ({ roomId }) => {
            this.scene.start('LobbyScene', { roomId });
        });

        socket.on('joinError', ({ message }) => {
            this.errorText.setText(message);
        });
    }

    refreshHelloText() {
        this.helloText.setText(`Halo, ${window.PicoNameGate.getName()}!`);
    }
}