// Ngurusin nama pemain: sekali isi, nempel terus, cuma bisa diganti tiap N hari.
// Pake localStorage biasa + HTML input native, gak usah bikin form Phaser yang ribet.
(function () {
    const COOLDOWN_DAYS = 3;
    const STORAGE_KEY = 'picoParkProfile';

    function readProfile() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null;
        } catch (e) {
            return null;
        }
    }

    function writeProfile(name) {
        const profile = { name, changedAt: Date.now() };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
        return profile;
    }

    function daysLeft(changedAt) {
        const cooldownMs = COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
        const remainingMs = cooldownMs - (Date.now() - changedAt);
        return Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
    }

    let profile = readProfile();
    window.PICO_PLAYER_NAME = profile ? profile.name : 'Player';

    const overlay = document.getElementById('nameOverlay');
    const input = document.getElementById('nameInput');
    const submitBtn = document.getElementById('nameSubmitBtn');
    const note = document.getElementById('nameOverlayNote');

    function showOverlay() {
        input.value = profile ? profile.name : '';
        note.textContent = profile ? '' : '';
        overlay.style.display = 'flex';
        setTimeout(() => input.focus(), 50);
    }

    function hideOverlay() {
        overlay.style.display = 'none';
    }

    function confirmName() {
        const name = input.value.trim().slice(0, 12);
        if (!name) {
            note.textContent = 'Nama gak boleh kosong!';
            return;
        }
        profile = writeProfile(name);
        window.PICO_PLAYER_NAME = name;
        hideOverlay();
    }

    submitBtn.addEventListener('click', confirmName);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') confirmName();
    });

    // Belum pernah isi nama? wajib isi dulu sebelum main.
    if (!profile) showOverlay();

    // Dipake sama mainMenuScene buat tombol "GANTI NAMA" & ambil nama pas createRoom/joinRoom
    window.PicoNameGate = {
        getName: () => window.PICO_PLAYER_NAME,
        daysLeft: () => (profile ? daysLeft(profile.changedAt) : 0),
        canChangeName: () => !profile || daysLeft(profile.changedAt) === 0,
        openOverlay: showOverlay
    };
})();