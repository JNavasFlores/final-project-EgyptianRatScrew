
const api = 'https://deckofcardsapi.com/api/deck/';

const playButton = document.getElementById('play');
const slapButton = document.getElementById('slap');
const pileBox = document.getElementById('pile');
const challengeBox = document.getElementById('challenge');
const turnDisplay = document.getElementById('turn-display');
const board = document.getElementById('board');
const gameplay = document.getElementById('gameplay');
const animationLayer = document.getElementById('animation-layer');
const centralDeck = document.getElementById('central-deck');
const concedeButton = document.getElementById('concede');

const reducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
).matches;

const faceCards = {
    ACE: 4,
    KING: 3,
    QUEEN: 2,
    JACK: 1
};

const difficulties = {
    easy: {
        noticeChance: 0.35,
        reactionMin: 1200,
        reactionMax: 2200,
        mistakeChance: 0.05,
        playMin: 1650,
        playMax: 2250
    },

    normal: {
        noticeChance: 0.70,
        reactionMin: 750,
        reactionMax: 1400,
        mistakeChance: 0.05,
        playMin: 1350,
        playMax: 1875
    },

    hard: {
        noticeChance: 1,
        reactionMin: 400,
        reactionMax: 850,
        mistakeChance: 0,
        playMin: 1125,
        playMax: 1650
    }
};

const slapPause = 2000;
const collectionDuration = 1250;
const penaltyDuration = 750;
const playDuration = 350;

let players = [];
let pile = [];
let turn = 0;
let challenge = null;
let pendingCollection = null;
let tableNotice = '';
let difficulty = 'normal';

let loading = false;
let ready = false;
let finished = false;
let paused = false;
let confirming = false;

let request = 0;
let pileVersion = 0;

let playTimer = null;
let collectionTimer = null;

let slapTimers = [];
let animationTimers = [];
let attemptedSlaps = new Set();
let checkedSlaps = new Set();

/* Music player */

const tracks = [
    {
        name: 'Casino',
        file: 'sounds/casino.webm'
    },
    {
        name: "And My Name's Booster",
        file: 'sounds/booster.webm'
    },
    {
        name: "The King's Court",
        file: 'sounds/kings-court.webm'
    },
    {
        name: "Hit's Theme",
        file: 'sounds/hit.webm'
    },
    {
        name: 'Jack-a-Dandy',
        file: 'sounds/jack-a-dandy.webm'
    }
];

const music = document.getElementById('background-music');
const musicProgress = document.getElementById('music-progress');
const musicVolumeInput = document.getElementById('music-volume');
const effectsVolumeInput = document.getElementById('effects-volume');

let currentTrack = 0;
let shuffleMusic = false;
let repeatMusic = false;
let musicStarted = false;
let musicVolume = 0.4;
let effectsVolume = 0.75;

function readSetting(name, fallback) {
    try {
        const value = localStorage.getItem(name);

        if (value === null) {
            return fallback;
        }

        return JSON.parse(value);
    } catch {
        return fallback;
    }
}

function saveSetting(name, value) {
    try {
        localStorage.setItem(name, JSON.stringify(value));
    } catch {
        // The game can continue without saved preferences.
    }
}

function loadAudioSettings() {
    musicVolume = Number(readSetting('ersMusicVolume', 0.4));
    effectsVolume = Number(readSetting('ersEffectsVolume', 0.75));

    if (!Number.isFinite(musicVolume)) musicVolume = 0.4;
    if (!Number.isFinite(effectsVolume)) effectsVolume = 0.75;

    musicVolume = Math.max(0, Math.min(1, musicVolume));
    effectsVolume = Math.max(0, Math.min(1, effectsVolume));

    shuffleMusic = readSetting('ersShuffle', false) === true;
    repeatMusic = readSetting('ersRepeat', false) === true;

    musicVolumeInput.value = Math.round(musicVolume * 100);
    effectsVolumeInput.value = Math.round(effectsVolume * 100);

    updateVolumeLabels();
    updateMusicButtons();
}

function updateVolumeLabels() {
    document.getElementById('music-volume-label').textContent =
        Math.round(musicVolume * 100) + '%';

    document.getElementById('effects-volume-label').textContent =
        Math.round(effectsVolume * 100) + '%';

    music.volume = musicVolume;
}

function updateMusicButtons() {
    const shuffleButton = document.getElementById('shuffle');
    const repeatButton = document.getElementById('repeat');

    shuffleButton.classList.toggle('selected', shuffleMusic);
    repeatButton.classList.toggle('selected', repeatMusic);

    shuffleButton.setAttribute('aria-pressed', String(shuffleMusic));
    repeatButton.setAttribute('aria-pressed', String(repeatMusic));

    music.loop = repeatMusic;
}

function formatTime(seconds) {
    if (!Number.isFinite(seconds)) {
        return '0:00';
    }

    const minutes = Math.floor(seconds / 60);
    const remaining = Math.floor(seconds % 60);

    return minutes + ':' + String(remaining).padStart(2, '0');
}

function loadTrack(index, autoplay = false) {
    currentTrack = index;

    music.src = tracks[index].file;
    music.volume = musicVolume;
    music.loop = repeatMusic;

    document.getElementById('track-name').textContent =
        tracks[index].name;

    musicProgress.value = 0;

    document.getElementById('elapsed').textContent = '0:00';
    document.getElementById('duration').textContent = '0:00';

    music.load();

    if (autoplay) {
        playMusic();
    }
}

function playMusic() {
    music.play().then(() => {
        musicStarted = true;
    }).catch(() => {
        // Browser autoplay restrictions may require another click.
    });
}

function toggleMusic() {
    musicStarted = true;

    if (music.paused) {
        playMusic();
    } else {
        music.pause();
    }
}

function nextTrack() {
    let next = (currentTrack + 1) % tracks.length;

    if (shuffleMusic && tracks.length > 1) {
        do {
            next = Math.floor(Math.random() * tracks.length);
        } while (next === currentTrack);
    }

    loadTrack(next, !music.paused || musicStarted);
}

function previousTrack() {
    if (music.currentTime > 3) {
        music.currentTime = 0;
        return;
    }

    const previous =
        (currentTrack - 1 + tracks.length) % tracks.length;

    loadTrack(previous, !music.paused || musicStarted);
}

music.addEventListener('loadedmetadata', () => {
    document.getElementById('duration').textContent =
        formatTime(music.duration);
});

music.addEventListener('timeupdate', () => {
    document.getElementById('elapsed').textContent =
        formatTime(music.currentTime);

    if (Number.isFinite(music.duration) && music.duration > 0) {
        musicProgress.value =
            music.currentTime / music.duration * 100;
    }
});

music.addEventListener('play', () => {
    document.getElementById('music-play-symbol').textContent = 'Ⅱ';
    document.getElementById('music-play')
        .setAttribute('aria-label', 'Pause music');
});

music.addEventListener('pause', () => {
    document.getElementById('music-play-symbol').textContent = '▶';
    document.getElementById('music-play')
        .setAttribute('aria-label', 'Play music');
});

music.addEventListener('ended', nextTrack);

musicProgress.addEventListener('input', () => {
    if (Number.isFinite(music.duration)) {
        music.currentTime =
            Number(musicProgress.value) / 100 * music.duration;
    }
});

musicVolumeInput.addEventListener('input', () => {
    musicVolume = Number(musicVolumeInput.value) / 100;

    updateVolumeLabels();
    saveSetting('ersMusicVolume', musicVolume);
});

effectsVolumeInput.addEventListener('input', () => {
    effectsVolume = Number(effectsVolumeInput.value) / 100;

    updateVolumeLabels();
    saveSetting('ersEffectsVolume', effectsVolume);
});

document.getElementById('music-play')
    .addEventListener('click', toggleMusic);

document.getElementById('next')
    .addEventListener('click', nextTrack);

document.getElementById('previous')
    .addEventListener('click', previousTrack);

document.getElementById('shuffle').addEventListener('click', () => {
    shuffleMusic = !shuffleMusic;
    updateMusicButtons();
    saveSetting('ersShuffle', shuffleMusic);
});

document.getElementById('repeat').addEventListener('click', () => {
    repeatMusic = !repeatMusic;
    updateMusicButtons();
    saveSetting('ersRepeat', repeatMusic);
});

const musicToggle = document.getElementById('music-toggle');
const musicPanel = document.getElementById('music-panel');

function openMusicPanel() {
    musicPanel.hidden = false;
    musicToggle.setAttribute('aria-expanded', 'true');
}

function closeMusicPanel() {
    musicPanel.hidden = true;
    musicToggle.setAttribute('aria-expanded', 'false');
}

musicToggle.addEventListener('click', () => {
    if (musicPanel.hidden) {
        openMusicPanel();
    } else {
        closeMusicPanel();
    }
});

document.addEventListener('click', event => {
    if (
        !musicPanel.hidden &&
        !musicPanel.contains(event.target) &&
        !musicToggle.contains(event.target)
    ) {
        closeMusicPanel();
    }
});

document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !musicPanel.hidden) {
        closeMusicPanel();

        musicToggle.focus({
            preventScroll: true
        });
    }
});

/* Sound effects */

const sounds = {
    slap: new Audio('sounds/slap.wav'),
    mistake: new Audio('sounds/mistake.webm'),
    win: new Audio('sounds/win.webm'),
    loss: new Audio('sounds/loss.webm'),
    deal: new Audio('sounds/cardFan2.ogg')
};

const cardSounds = {
    play: [
        new Audio('sounds/cardPlace1.ogg'),
        new Audio('sounds/cardPlace2.ogg'),
        new Audio('sounds/cardPlace3.ogg'),
        new Audio('sounds/cardPlace4.ogg')
    ],

    collect: [
        new Audio('sounds/cardShove1.ogg'),
        new Audio('sounds/cardShove2.ogg'),
        new Audio('sounds/cardShove3.ogg'),
        new Audio('sounds/cardShove4.ogg')
    ]
};

const activeCardSounds = new Set();

Object.values(cardSounds).flat().forEach(sound => {
    sound.preload = 'auto';
});

Object.values(sounds).forEach(sound => {
    sound.preload = 'auto';
});

function playEffect(name) {
    if (!sounds[name] || effectsVolume === 0) return;

    const sound = sounds[name];

    sound.pause();
    sound.currentTime = 0;
    sound.volume = effectsVolume;

    sound.play().catch(() => {});
}

function stopEffects() {
    Object.values(sounds).forEach(sound => {
        sound.pause();
        sound.currentTime = 0;
    });

    activeCardSounds.forEach(sound => {
        sound.pause();
        sound.currentTime = 0;
    });

    activeCardSounds.clear();
}

function cardSound(type = 'play') {
    if (effectsVolume === 0 || !cardSounds[type]) return;

    const options = cardSounds[type];

    const index = Math.floor(Math.random() * options.length);

    const sound = options[index].cloneNode();

    if (type === 'collect') {
        sound.volume = effectsVolume * 0.65;
    } else {
        sound.volume = effectsVolume * 0.8;
    }

    activeCardSounds.add(sound);

    sound.addEventListener('ended', () => {
        activeCardSounds.delete(sound);
    }, { once: true });

    sound.play().catch(() => {
        activeCardSounds.delete(sound);
    });
}

document.addEventListener('pointerdown', () => {
    if (!musicStarted) {
        musicStarted = true;
        playMusic();
    }
}, { once: true });

document.addEventListener('keydown', () => {
    if (!musicStarted) {
        musicStarted = true;
        playMusic();
    }
}, { once: true });

/* Menu functions */

function showScreen(id) {
    document.querySelectorAll('.screen').forEach(screen => {
        const visible = screen.id === id;

        screen.classList.toggle('visible', visible);
        screen.inert = !visible;
        screen.setAttribute('aria-hidden', String(!visible));
    });
}

function hideScreens() {
    showScreen('');
}

function changeScreen(from, to) {
    const version = request;

    showScreen('');

    animationDelay(() => {
        if (version === request) {
            showScreen(to);
        }
    }, reducedMotion ? 1 : 500);
}

function returnToMenu() {
    request++;

    clearTimers();
    clearAnimationTimers();
    stopEffects();

    loading = false;
    ready = false;
    finished = false;
    paused = false;
    tableNotice = '';
    confirming = false;

    board.classList.remove('visible', 'dealing');
    gameplay.classList.remove('visible');

    gameplay.hidden = true;
    centralDeck.hidden = true;
    concedeButton.hidden = true;

    showScreen('main-menu');
}

document.getElementById('start').addEventListener('click', () => {
    changeScreen('main-menu', 'difficulty-menu');
});

document.getElementById('how-to').addEventListener('click', () => {
    document.getElementById('guide').scrollTop = 0;
    changeScreen('main-menu', 'guide');
});

document.getElementById('difficulty-back').addEventListener('click', () => {
    changeScreen('difficulty-menu', 'main-menu');
});

document.getElementById('guide-back').addEventListener('click', () => {
    changeScreen('guide', 'main-menu');
});

document.querySelectorAll('[data-level]').forEach(button => {
    button.addEventListener('click', () => {
        difficulty = button.dataset.level;
        startGame();
    });
});

document.getElementById('play-again')
    .addEventListener('click', startGame);

document.getElementById('return-menu')
    .addEventListener('click', returnToMenu);

document.getElementById('retry')
    .addEventListener('click', startGame);

document.getElementById('loading-back')
    .addEventListener('click', returnToMenu);

/* Game utilities */

function createPlayers() {
    return [
        { name: 'You', deck: [], eliminated: false },
        { name: 'Player 2', deck: [], eliminated: false },
        { name: 'Player 3', deck: [], eliminated: false },
        { name: 'Player 4', deck: [], eliminated: false }
    ];
}

function playerName(index) {
    return players[index] ? players[index].name : '';
}

function randomTime(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function getSettings() {
    return difficulties[difficulty];
}

function clearPlayTimer() {
    clearTimeout(playTimer);
    playTimer = null;
}

function clearSlapTimers() {
    slapTimers.forEach(timer => clearTimeout(timer));
    slapTimers = [];
}

function clearTimers() {
    clearPlayTimer();
    clearSlapTimers();

    clearTimeout(collectionTimer);
    collectionTimer = null;
}

function clearAnimationTimers() {
    animationTimers.forEach(timer => clearTimeout(timer));
    animationTimers = [];

    animationLayer.replaceChildren();
}

function animationDelay(callback, duration) {
    const version = request;

    const timer = setTimeout(() => {
        animationTimers = animationTimers.filter(item => item !== timer);

        if (version === request) {
            callback();
        }
    }, duration);

    animationTimers.push(timer);
}

function pauseGame() {
    clearTimers();

    paused = true;
    playButton.disabled = true;
    slapButton.disabled = true;
    concedeButton.disabled = true;
}

function resetSlapChecks() {
    attemptedSlaps.clear();
    checkedSlaps.clear();
}

function checkCardCount() {
    const total = players.reduce(
        (sum, player) => sum + player.deck.length,
        pile.length
    );

    if (total !== 52) {
        console.error('Card count error:', total);
    }
}

/* Deck of Cards API */

async function getData(url) {
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error('Unable to load deck.');
    }

    const data = await response.json();

    if (!data.success) {
        throw new Error('Deck request failed.');
    }

    return data;
}

async function startGame() {
    if (loading) return;

    clearTimers();
    clearAnimationTimers();
    stopEffects();

    const version = ++request;

    players = createPlayers();
    tableNotice = '';
    pile = [];
    turn = 0;
    challenge = null;
    pendingCollection = null;

    pileVersion++;
    resetSlapChecks();

    loading = true;
    ready = false;
    finished = false;
    paused = true;
    confirming = false;

    board.classList.remove('visible', 'dealing');
    gameplay.classList.remove('visible');

    gameplay.hidden = true;
    centralDeck.hidden = true;
    concedeButton.hidden = true;

    document.getElementById('loading-message').textContent =
        'Shuffling deck...';

    document.getElementById('retry').hidden = true;
    document.getElementById('loading-back').hidden = true;

    hideScreens();

    const loadingTimer = setTimeout(() => {
        if (loading && version === request) {
            showScreen('loading-screen');
        }
    }, 600);

    try {
        const shuffled = await getData(
            api + 'new/shuffle/?deck_count=1'
        );

        const drawn = await getData(
            api + shuffled.deck_id + '/draw/?count=52'
        );

        if (version !== request) return;

        if (
            drawn.cards.length !== 52 ||
            new Set(drawn.cards.map(card => card.code)).size !== 52
        ) {
            throw new Error('Incomplete deck.');
        }

        drawn.cards.forEach((card, index) => {
            players[index % 4].deck.push(card);

            const image = new Image();
            image.src = card.image;
        });

        clearTimeout(loadingTimer);

        loading = false;
        render();

        hideScreens();

        animationDelay(
            () => beginDealing(),
            reducedMotion ? 1 : 500
        );
    } catch (error) {
        clearTimeout(loadingTimer);

        if (version !== request) return;

        loading = false;
        ready = false;

        document.getElementById('loading-message').textContent =
            'Unable to load the deck.';

        document.getElementById('retry').hidden = false;
        document.getElementById('loading-back').hidden = false;

        showScreen('loading-screen');

        console.error(error);
    }
}

/* Rendering */

function renderPile() {
    pileBox.replaceChildren();

    const cards = pile.filter(entry => entry.faceUp).slice(-3);

    for (let i = cards.length; i < 3; i++) {
        const empty = document.createElement('div');
        empty.className = 'empty-card';

        pileBox.appendChild(empty);
    }

    cards.forEach(entry => {
        const image = document.createElement('img');

        image.src = entry.card.image;
        image.alt = entry.card.value + ' of ' + entry.card.suit;

        pileBox.appendChild(image);
    });
}

function render() {
    players.forEach((player, index) => {
        const element = document.getElementById('player-' + index);
        const count = element.querySelector('.deck-count');
        const back = element.querySelector('.card-back');

        count.textContent = player.deck.length +
            (player.deck.length === 1 ? ' card' : ' cards');

        back.hidden = player.deck.length === 0;

        element.classList.toggle('eliminated', player.eliminated);

        element.classList.toggle(
            'active',
            ready &&
            !finished &&
            !player.eliminated &&
            turn === index &&
            pendingCollection === null
        );
    });

    renderPile();

    document.getElementById('pile-count').textContent =
        pile.length + (pile.length === 1 ? ' card in pile' : ' cards in pile');

    if (paused && tableNotice) {
        challengeBox.textContent = tableNotice;
    } else if (pendingCollection !== null) {
        challengeBox.textContent =
            playerName(pendingCollection) + ' wins the challenge.';
    } else if (challenge) {
        challengeBox.textContent =
            challenge.rank + ' challenge: ' +
            playerName(turn) + ' must play ' +
            challenge.remaining +
            (challenge.remaining === 1 ? ' card' : ' cards');
    } else {
        challengeBox.textContent = '';
    }

    if (loading || finished || paused || !ready) {
        turnDisplay.textContent = '';
    } else if (pendingCollection !== null) {
        turnDisplay.textContent = '';
    } else if (turn === 0) {
        turnDisplay.textContent = 'Your turn';
    } else {
        turnDisplay.textContent = playerName(turn) + "'s turn";
    }

    playButton.disabled =
        !ready ||
        loading ||
        finished ||
        paused ||
        confirming ||
        turn !== 0 ||
        players[0].eliminated ||
        players[0].deck.length === 0 ||
        pendingCollection !== null;

    slapButton.disabled =
        !ready ||
        loading ||
        finished ||
        paused ||
        confirming ||
        players[0].eliminated ||
        pile.length === 0;

    concedeButton.disabled =
        !ready || loading || finished || paused || confirming;
}

/* Card animation utilities */

function getDeckPosition(index) {
    const player = document.getElementById('player-' + index);
    const back = player.querySelector('.card-back');

    if (back.hidden) {
        const bounds = player.querySelector('.deck-row')
            .getBoundingClientRect();

        return {
            left: bounds.left + bounds.width / 2 - 24,
            top: bounds.top,
            width: 48,
            height: 67
        };
    }

    return back.getBoundingClientRect();
}

function createAnimatedCard(imageSource, bounds) {
    const layerBounds = animationLayer.getBoundingClientRect();

    const card = document.createElement('div');
    card.className = 'animated-card';

    card.style.left = bounds.left - layerBounds.left + 'px';
    card.style.top = bounds.top - layerBounds.top + 'px';
    card.style.width = bounds.width + 'px';
    card.style.height = bounds.height + 'px';

    const inner = document.createElement('div');
    inner.className = 'animated-inner';

    if (imageSource) {
        const face = document.createElement('img');

        face.className = 'animated-face';
        face.src = imageSource;
        face.alt = '';

        inner.appendChild(face);
    }

    const back = document.createElement('div');
    back.className = 'card-back animated-back';

    inner.appendChild(back);
    card.appendChild(inner);
    animationLayer.appendChild(card);

    return card;
}

function setDestination(card, source, destination) {
    const sourceX = source.left + source.width / 2;
    const sourceY = source.top + source.height / 2;

    const destinationX = destination.left + destination.width / 2;
    const destinationY = destination.top + destination.height / 2;

    card.style.setProperty(
        '--destination-x',
        destinationX - sourceX + 'px'
    );

    card.style.setProperty(
        '--destination-y',
        destinationY - sourceY + 'px'
    );
}

/* Opening animation */

function beginDealing() {
    board.classList.add('dealing');

    document.querySelectorAll('.player .card-back').forEach(back => {
        back.classList.remove('received');
    });

    centralDeck.hidden = false;

    centralDeck.style.boxShadow =
        '2px 2px 0 #d7bd84, 4px 4px 0 #1d211d, 6px 6px 0 #d7bd84';

    animationDelay(() => {
        playEffect('deal');
        dealCard(0);
    }, reducedMotion ? 1 : 220);
}

function dealCard(number) {
    if (number >= 52) {
        animationDelay(finishDealing, reducedMotion ? 1 : 240);
        return;
    }

    const index = number % 4;

    const source = centralDeck.getBoundingClientRect();
    const destination = getDeckPosition(index);

    const card = createAnimatedCard(null, source);

    setDestination(card, source, destination);

    const rotations = ['4deg', '-7deg', '3deg', '7deg'];

    card.style.setProperty('--rotation', rotations[index]);

    card.classList.add('face-down', 'dealing-card');

    animationDelay(() => {
        card.remove();

        document.getElementById('player-' + index)
            .querySelector('.card-back')
            .classList.add('received');
    }, reducedMotion ? 1 : 230);

    if (number === 35) {
        centralDeck.style.boxShadow = '2px 2px 0 #d7bd84';
    }

    if (number === 51) {
        centralDeck.hidden = true;
    }

    animationDelay(
        () => dealCard(number + 1),
        reducedMotion ? 1 : 36
    );
}

function finishDealing() {
    centralDeck.hidden = true;

    animationLayer.replaceChildren();

    board.classList.add('visible');
    board.classList.remove('dealing');

    gameplay.hidden = false;
    concedeButton.hidden = false;

    requestAnimationFrame(() => {
        gameplay.classList.add('visible');
    });

    animationDelay(() => {
        ready = true;
        paused = false;
        tableNotice = '';

        render();
        scheduleTurn();
    }, reducedMotion ? 1 : 550);
}

/* Game rules */

function nextPlayer(index) {
    for (let i = 1; i <= players.length; i++) {
        const next = (index + i) % players.length;

        if (
            !players[next].eliminated &&
            players[next].deck.length > 0
        ) {
            return next;
        }
    }

    return -1;
}

function slapType() {
    const cards = pile.filter(entry => entry.faceUp);

    const length = cards.length;

    if (
        length >= 2 &&
        cards[length - 1].card.value ===
        cards[length - 2].card.value
    ) {
        return 'Double';
    }

    if (
        length >= 3 &&
        cards[length - 1].card.value ===
        cards[length - 3].card.value
    ) {
        return 'Sandwich';
    }

    return null;
}

function checkEliminations() {
    const validSlap = slapType();

    for (let i = 0; i < players.length; i++) {
        const player = players[i];

        if (player.eliminated || player.deck.length > 0) {
            continue;
        }

        if (challenge && challenge.owner === i) {
            continue;
        }

        if (pendingCollection === i) {
            continue;
        }

        if (validSlap) {
            continue;
        }

        player.eliminated = true;

        if (i === 0) {
            endGame(false);
            return true;
        }
    }

    return false;
}

function checkWinner() {
    if (players[0].deck.length === 52) {
        endGame(true);
        return true;
    }

    for (let i = 1; i < players.length; i++) {
        if (players[i].deck.length === 52) {
            endGame(false, i);
            return true;
        }
    }

    return false;
}

/* Playing cards */

function scheduleTurn() {
    clearPlayTimer();

    if (
        !ready ||
        loading ||
        finished ||
        paused ||
        confirming ||
        pendingCollection !== null
    ) {
        return;
    }

    if (turn < 0 || players[turn].deck.length === 0) {
        if (challenge) {
            beginCollection(challenge.owner);
            return;
        }

        turn = nextPlayer(Math.max(0, turn));

        if (turn === -1) {
            if (pile.length > 0) {
                beginCollection(pile[pile.length - 1].player);
            }

            return;
        }
    }

    render();

    if (turn === 0) return;

    const settings = getSettings();
    const index = turn;
    const version = request;

    playTimer = setTimeout(() => {
        if (
            version !== request ||
            finished ||
            paused ||
            confirming ||
            turn !== index
        ) {
            return;
        }

        playCard(index);
    }, randomTime(settings.playMin, settings.playMax));
}

function animatePlayedCard(card, index, source, callback) {
    const images = pileBox.querySelectorAll('img');
    const image = images[images.length - 1];

    if (!image) {
        callback();
        return;
    }

    const destination = image.getBoundingClientRect();

    const animated = createAnimatedCard(card.image, destination);

    const sourceX = source.left + source.width / 2;
    const sourceY = source.top + source.height / 2;

    const destinationX =
        destination.left + destination.width / 2;

    const destinationY =
        destination.top + destination.height / 2;

    animated.style.setProperty(
        '--source-x',
        sourceX - destinationX + 'px'
    );

    animated.style.setProperty(
        '--source-y',
        sourceY - destinationY + 'px'
    );

    const rotations = ['-12deg', '18deg', '-15deg', '-20deg'];

    animated.style.setProperty('--rotation', rotations[index]);

    image.style.visibility = 'hidden';

    animated.classList.add('playing-card');

    animationDelay(() => {
        animated.remove();

        image.style.visibility = 'visible';

        cardSound('play');

        callback();
    }, reducedMotion ? 1 : playDuration);
}

function playCard(index) {
    if (
        !ready ||
        loading ||
        finished ||
        paused ||
        confirming ||
        turn !== index ||
        pendingCollection !== null ||
        players[index].eliminated ||
        players[index].deck.length === 0
    ) {
        return;
    }

    const source = getDeckPosition(index);

    pauseGame();

    const card = players[index].deck.shift();

    pile.push({
        card: card,
        faceUp: true,
        player: index
    });

    pileVersion++;

    resetSlapChecks();

    render();

    animatePlayedCard(card, index, source, () => {
        paused = false;

        resolvePlayedCard(index, card);
    });
}

function resolvePlayedCard(index, card) {
    const count = faceCards[card.value];

    if (count) {
        challenge = {
            owner: index,
            rank: card.value,
            remaining: count
        };

        const next = nextPlayer(index);

        if (next === -1 || next === index) {
            beginCollection(index);
            return;
        }

        turn = next;
    } else if (challenge) {
        challenge.remaining--;

        if (
            challenge.remaining === 0 ||
            players[index].deck.length === 0
        ) {
            beginCollection(challenge.owner);
            return;
        }

        turn = index;
    } else {
        turn = nextPlayer(index);
    }

    checkCardCount();

    if (checkEliminations() || checkWinner()) return;

    render();

    scheduleOpponentSlaps();
    scheduleTurn();
}

/* Opponent reactions */

function scheduleOpponentSlaps() {
    clearSlapTimers();

    if (
        !ready ||
        finished ||
        paused ||
        confirming ||
        pile.length === 0
    ) {
        return;
    }

    const type = slapType();
    const settings = getSettings();

    const version = pileVersion;
    const gameVersion = request;

    for (let i = 1; i < players.length; i++) {
        if (
            players[i].eliminated ||
            attemptedSlaps.has(i) ||
            checkedSlaps.has(i)
        ) {
            continue;
        }

        checkedSlaps.add(i);

        let attempts = false;

        if (type) {
            attempts = (turn === 0 && pendingCollection === null) ||
                Math.random() < settings.noticeChance;
        } else if (players[i].deck.length > 0) {
            attempts = Math.random() < settings.mistakeChance;
        }

        if (!attempts) continue;

        const timer = setTimeout(() => {
            if (
                version !== pileVersion ||
                gameVersion !== request ||
                finished ||
                paused ||
                confirming ||
                players[i].eliminated
            ) {
                return;
            }

            slapPile(i);
        }, randomTime(settings.reactionMin, settings.reactionMax));

        slapTimers.push(timer);
    }
}

/* Slapping the pile */

function slapPile(index) {
    if (
        !ready ||
        loading ||
        finished ||
        paused ||
        confirming ||
        players[index].eliminated ||
        pile.length === 0
    ) {
        return;
    }

    const type = slapType();

    if (type) {
        playEffect('slap');

        collectPile(index, type + '!', type);
        return;
    }

    if (players[index].deck.length === 0) return;

    pauseGame();

    attemptedSlaps.add(index);

    playEffect('mistake');

    const amount = Math.min(players[index].deck.length, 2);

    animatePenalty(index, amount);

    const penalty = players[index].deck.splice(0, amount);

    pile.unshift(...penalty.map(card => ({
        card: card,
        faceUp: false,
        player: index
    })));

    tableNotice = index === 0
        ? 'Incorrect slap!'
        : playerName(index) + ' slapped incorrectly!';

    checkCardCount();
    render();

    animationDelay(() => {
        paused = false;
        tableNotice = '';

        if (checkEliminations() || checkWinner()) return;

        if (pendingCollection !== null) {
            beginCollection(pendingCollection);
            return;
        }

        if (turn < 0 || players[turn].deck.length === 0) {
            if (challenge) {
                beginCollection(challenge.owner);
                return;
            }

            turn = nextPlayer(Math.max(0, turn));
        }

        render();
        scheduleTurn();
    }, slapPause);
}

function animatePenalty(index, amount) {
    const source = getDeckPosition(index);
    const destination = pileBox.getBoundingClientRect();

    for (let i = 0; i < amount; i++) {
        const card = createAnimatedCard(null, source);

        setDestination(card, source, {
            left: destination.left + i * 8,
            top: destination.top,
            width: destination.width,
            height: destination.height
        });

        card.style.animationDelay = i * 150 + 'ms';

        card.classList.add('face-down', 'penalty-card');

        animationDelay(() => {
            cardSound('play');
        }, i * 150 + 400);
    }

    animationDelay(() => {
        animationLayer.replaceChildren();
    }, reducedMotion ? 1 : penaltyDuration);
}

/* Collecting the pile */

function beginCollection(index) {
    clearTimers();

    pendingCollection = index;
    challenge = null;

    render();
    scheduleOpponentSlaps();

    const version = pileVersion;
    const gameVersion = request;

    collectionTimer = setTimeout(() => {
        if (
            version !== pileVersion ||
            gameVersion !== request ||
            finished ||
            paused ||
            confirming
        ) {
            return;
        }

        collectPile(index, 'Challenge complete.');
    }, 900);
}

function animateCollection(index, type) {
    const images = Array.from(pileBox.querySelectorAll('img'));

    if (images.length === 0) return;

    const destination = getDeckPosition(index);
    const pileBounds = pileBox.getBoundingClientRect();

    const centerX = pileBounds.left + pileBounds.width / 2;
    const centerY = pileBounds.top + pileBounds.height / 2;

    images.forEach((image, i) => {
        const bounds = image.getBoundingClientRect();
        const card = createAnimatedCard(image.src, bounds);

        const imageX = bounds.left + bounds.width / 2;
        const imageY = bounds.top + bounds.height / 2;

        card.style.setProperty(
            '--gather-x',
            centerX - imageX + 'px'
        );

        card.style.setProperty(
            '--gather-y',
            centerY - imageY + 'px'
        );

        setDestination(card, bounds, destination);

        card.style.setProperty(
            '--destination-scale',
            Math.min(destination.width / bounds.width, 1)
        );

        let matching = false;

        if (type === 'Double') {
            matching = i >= images.length - 2;
        } else if (type === 'Sandwich') {
            matching =
                i === images.length - 1 ||
                i === images.length - 3;
        }

        if (matching) {
            card.querySelector('.animated-face').style.outline =
                '3px solid #d7bd84';
        }

        image.style.visibility = 'hidden';

        card.classList.add('collecting');
    });

    animationDelay(() => {
        cardSound('collect');
    }, reducedMotion ? 1 : 300);
}

function collectPile(index, reason, type = null) {
    if (finished || paused || pile.length === 0) return;

    pauseGame();

    tableNotice = type
        ? type + '!'
        : playerName(index) + ' wins the challenge.';

    challengeBox.textContent = tableNotice;

    animateCollection(index, type);

    turnDisplay.textContent = '';

    animationDelay(() => {
        players[index].deck.push(...pile.map(entry => entry.card));
        players[index].eliminated = false;

        pile = [];
        pileVersion++;

        resetSlapChecks();

        challenge = null;
        pendingCollection = null;
        turn = index;

        animationLayer.replaceChildren();

        checkCardCount();
        render();
    }, reducedMotion ? 1 : collectionDuration);

    animationDelay(() => {
        paused = false;
        tableNotice = '';

        if (checkEliminations() || checkWinner()) return;

        render();
        scheduleTurn();
    }, slapPause);
}

/* Conceding */

concedeButton.addEventListener('click', () => {
    if (!ready || finished || paused || confirming) return;

    confirming = true;

    clearTimers();

    playButton.disabled = true;
    slapButton.disabled = true;
    concedeButton.disabled = true;

    showScreen('concede-menu');
});

document.getElementById('cancel-concede').addEventListener('click', () => {
    if (!confirming) return;

    confirming = false;

    hideScreens();

    // Recheck reactions because the previous timers were cancelled.
    checkedSlaps.clear();

    if (pendingCollection !== null) {
        beginCollection(pendingCollection);
        return;
    }

    render();
    scheduleOpponentSlaps();
    scheduleTurn();
});

document.getElementById('confirm-concede').addEventListener('click', () => {
    if (!confirming) return;

    confirming = false;

    endGame(false, null, true);
});

/* Game over */

function endGame(won, winner = null, conceded = false) {
    if (finished) return;

    clearTimers();
    clearAnimationTimers();
    stopEffects();

    finished = true;
    ready = false;
    paused = false;
    tableNotice = '';
    confirming = false;

    gameplay.classList.remove('visible');
    gameplay.hidden = true;

    concedeButton.hidden = true;

    document.getElementById('result-title').textContent =
        won ? 'You Won' : 'You Lost';

    let resultMessage;

    if (won) {
        resultMessage = 'You collected all 52 cards.';
    } else if (conceded) {
        resultMessage = 'You conceded the game.';
    } else if (winner !== null) {
        resultMessage =
            playerName(winner) + ' collected all 52 cards.';
    } else {
        resultMessage = 'You ran out of cards.';
    }

    document.getElementById('result-message').textContent =
        resultMessage;

    render();

    showScreen('result');

    playEffect(won ? 'win' : 'loss');

    document.getElementById('play-again').focus({
        preventScroll: true
    });
}

/* Controls */

playButton.addEventListener('click', () => {
    playCard(0);
});

slapButton.addEventListener('click', () => {
    slapPile(0);
});

document.addEventListener('keydown', event => {
    if (
        event.repeat ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey
    ) {
        return;
    }

    if (event.key === 'Escape' && confirming) {
        document.getElementById('cancel-concede').click();
        return;
    }

    if (
        !ready ||
        finished ||
        paused ||
        confirming
    ) {
        return;
    }

    const tag = document.activeElement.tagName;

    if (
        tag === 'INPUT' ||
        tag === 'SELECT' ||
        tag === 'TEXTAREA'
    ) {
        return;
    }

    if (event.code === 'Space') {
        if (
            tag === 'BUTTON' &&
            document.activeElement !== playButton &&
            document.activeElement !== slapButton
        ) {
            return;
        }

        event.preventDefault();
        playCard(0);
    }

    if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        slapPile(0);
    }
});

/* Initialization */

loadAudioSettings();
loadTrack(0);

players = createPlayers();

returnToMenu();
