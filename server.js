const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);

app.use(express.static('public'));

const MAX_LEVEL = 3; // total sementara 3 level

// Fixed color palette. Each color can only be used by ONE player at a time.
const COLOR_PALETTE = [0xff0000, 0x0088ff, 0x00ff00, 0xffdd00, 0xaa00ff, 0x00ffff];

// All active rooms live here: roomId -> room object
const rooms = {};

function generateRoomId() {
    let id;
    do {
        id = Math.random().toString(36).substring(2, 6).toUpperCase();
    } while (rooms[id]);
    return id;
}

function getRoomOfSocket(socketId) {
    for (const roomId in rooms) {
        if (rooms[roomId].players[socketId]) return rooms[roomId];
    }
    return null;
}

function publicPlayers(room) {
    const out = {};
    for (const id in room.players) {
        const p = room.players[id];
        out[id] = { id: p.id, x: p.x, y: p.y, ready: p.ready, readyForNext: p.readyForNext, color: p.color, name: p.name };
    }
    return out;
}

function broadcastRoomUpdate(room) {
    io.to(room.id).emit('roomUpdate', {
        roomId: room.id,
        masterId: room.masterId,
        maxPlayers: room.maxPlayers,
        state: room.state,
        colorPalette: COLOR_PALETTE,
        players: publicPlayers(room)
    });
}

function safeName(name) {
    if (!name || typeof name !== 'string') return 'Player';
    return name.trim().slice(0, 12) || 'Player';
}

function resetPlayersToSpawn(room) {
    room.playersAtDoor = new Set();
    for (const id in room.players) {
        room.players[id].x = 400;
        room.players[id].y = 50;
        room.players[id].readyForNext = false;
    }
}

io.on('connection', (socket) => {

    // --- ROOM CREATION / JOINING ---

    socket.on('createRoom', ({ maxPlayers, name }) => {
        const roomId = generateRoomId();
        const capped = Math.max(2, Math.min(4, parseInt(maxPlayers) || 2));

        rooms[roomId] = {
            id: roomId,
            maxPlayers: capped,
            masterId: socket.id,
            state: 'lobby', // lobby -> levelSelect -> game -> cleared -> (game | lobby)
            currentLevel: null,
            playersAtDoor: new Set(),
            players: {}
        };

        rooms[roomId].players[socket.id] = { id: socket.id, x: 400, y: 50, ready: false, readyForNext: false, color: null, name: safeName(name) };
        socket.join(roomId);
        socket.emit('roomCreated', { roomId });
        broadcastRoomUpdate(rooms[roomId]);
    });

    socket.on('joinRoom', ({ roomId, name }) => {
        const room = rooms[roomId];
        if (!room) return socket.emit('joinError', { message: 'Room not found.' });
        if (room.state !== 'lobby') return socket.emit('joinError', { message: 'This room already started.' });
        if (Object.keys(room.players).length >= room.maxPlayers) return socket.emit('joinError', { message: 'Room is full.' });

        room.players[socket.id] = { id: socket.id, x: 400, y: 50, ready: false, readyForNext: false, color: null, name: safeName(name) };
        socket.join(roomId);
        socket.emit('roomJoined', { roomId });
        broadcastRoomUpdate(room);
    });

    socket.on('requestRoomUpdate', () => {
        const room = getRoomOfSocket(socket.id);
        if (room) broadcastRoomUpdate(room);
    });

    // --- LOBBY: color picking ---

    socket.on('hoverColor', ({ color }) => {
        const room = getRoomOfSocket(socket.id);
        if (!room || room.state !== 'lobby') return;
        socket.to(room.id).emit('colorHoverUpdate', { id: socket.id, color });
    });

    socket.on('selectColor', ({ color }) => {
        const room = getRoomOfSocket(socket.id);
        if (!room || room.state !== 'lobby') return;

        const alreadyTaken = Object.values(room.players).some(p => p.id !== socket.id && p.color === color);
        if (alreadyTaken) return;

        room.players[socket.id].color = color;
        broadcastRoomUpdate(room);
    });

    // --- LOBBY: ready ---

    socket.on('toggleReady', () => {
        const room = getRoomOfSocket(socket.id);
        if (!room || room.state !== 'lobby') return;
        if (room.players[socket.id].color === null) return; // must pick a color first

        room.players[socket.id].ready = !room.players[socket.id].ready;
        broadcastRoomUpdate(room);

        const allIn = Object.keys(room.players).length === room.maxPlayers;
        const allReady = Object.values(room.players).every(p => p.ready);
        if (allIn && allReady) {
            room.state = 'levelSelect';
            io.to(room.id).emit('goToLevelSelect');
            broadcastRoomUpdate(room);
        }
    });

    // --- LEVEL SELECT (master only) ---

    socket.on('selectLevel', ({ level }) => {
        const room = getRoomOfSocket(socket.id);
        if (!room || room.state !== 'levelSelect' || socket.id !== room.masterId) return;

        room.currentLevel = Math.max(1, Math.min(MAX_LEVEL, parseInt(level) || 1));
        room.state = 'game';
        resetPlayersToSpawn(room);
        io.to(room.id).emit('startGame', { level: room.currentLevel, players: publicPlayers(room) });
    });

    // --- IN GAME ---

    socket.on('playerMovement', ({ x, y }) => {
        const room = getRoomOfSocket(socket.id);
        if (!room || room.state !== 'game') return;
        room.players[socket.id].x = x;
        room.players[socket.id].y = y;
        socket.to(room.id).emit('playerMoved', { id: socket.id, x, y });
    });

    socket.on('gameEvent', (data) => {
        const room = getRoomOfSocket(socket.id);
        if (!room || room.state !== 'game') return;

        if (data.action === 'ambilKunci') {
            io.to(room.id).emit('gameEvent', data);
        }

        if (data.action === 'atDoor') {
            room.playersAtDoor.add(socket.id);
            // Broadcast biar sprite pemain ini kelihatan "masuk pintu" di layar semua orang
            io.to(room.id).emit('gameEvent', { action: 'atDoorAnim', id: socket.id });

            const total = Object.keys(room.players).length;
            io.to(room.id).emit('doorStatus', { count: room.playersAtDoor.size, total });

            if (room.playersAtDoor.size === total) {
                room.state = 'cleared';
                for (const id in room.players) room.players[id].readyForNext = false;
                room.playersAtDoor = new Set();
                io.to(room.id).emit('levelClear');
                broadcastRoomUpdate(room);
            }
        }
    });

    // --- AFTER LEVEL CLEARED: pilih "NEXT LEVEL" atau "LOBBY" ---

    socket.on('toggleReadyNext', () => {
        const room = getRoomOfSocket(socket.id);
        if (!room || room.state !== 'cleared') return;

        room.players[socket.id].readyForNext = !room.players[socket.id].readyForNext;
        broadcastRoomUpdate(room);

        const allReady = Object.values(room.players).every(p => p.readyForNext);
        if (allReady) io.to(room.id).emit('allReadyForNext');
    });

    // Master pilih NEXT LEVEL: langsung lanjut level berikutnya, gak usah milih lagi
    socket.on('nextLevel', () => {
        const room = getRoomOfSocket(socket.id);
        if (!room || room.state !== 'cleared' || socket.id !== room.masterId) return;

        const allReady = Object.values(room.players).every(p => p.readyForNext);
        if (!allReady) return;
        if (room.currentLevel >= MAX_LEVEL) return; // udah level terakhir, harus lewat LOBBY

        room.currentLevel += 1;
        room.state = 'game';
        resetPlayersToSpawn(room);
        io.to(room.id).emit('startGame', { level: room.currentLevel, players: publicPlayers(room) });
    });

    // Master pilih LOBBY: balik ke layar pilih warna, room tetap hidup (gak dibubarin)
    socket.on('goToLobby', () => {
        const room = getRoomOfSocket(socket.id);
        if (!room || room.state !== 'cleared' || socket.id !== room.masterId) return;

        const allReady = Object.values(room.players).every(p => p.readyForNext);
        if (!allReady) return;

        room.state = 'lobby';
        for (const id in room.players) {
            room.players[id].ready = false;
            room.players[id].readyForNext = false;
        }
        broadcastRoomUpdate(room);
        io.to(room.id).emit('goToLobby');
    });

    socket.on('leaveRoomToHome', () => {
        const room = getRoomOfSocket(socket.id);
        if (!room || socket.id !== room.masterId) return;

        io.to(room.id).emit('roomClosed');
        for (const id in room.players) {
            const s = io.sockets.sockets.get(id);
            if (s) s.leave(room.id);
        }
        delete rooms[room.id];
    });

    // --- DISCONNECT ---

    socket.on('disconnect', () => {
        const room = getRoomOfSocket(socket.id);
        if (!room) return;

        delete room.players[socket.id];
        room.playersAtDoor.delete(socket.id);

        if (Object.keys(room.players).length === 0) {
            delete rooms[room.id];
            return;
        }

        if (socket.id === room.masterId) {
            room.masterId = Object.keys(room.players)[0];
        }

        io.to(room.id).emit('playerDisconnected', socket.id);
        broadcastRoomUpdate(room);
    });
});

http.listen(3000, () => {
    console.log('Server running at http://localhost:3000');
});