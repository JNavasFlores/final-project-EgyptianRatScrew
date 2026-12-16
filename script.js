
const api = 'https://deckofcardsapi.com/api/deck/';

const playButton = document.getElementById('play');
const slapButton = document.getElementById('slap');
const message = document.getElementById('message');
const pileBox = document.getElementById('pile');
const challengeBox = document.getElementById('challenge');
const turnDisplay = document.getElementById('turn-display');
const difficultySelect = document.getElementById('difficulty');
const resultBox = document.getElementById('result');
const gameplay = document.getElementById('gameplay');
const animationLayer = document.getElementById('animation-layer');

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
        playMin: 2200,
        playMax: 3000
    },

    normal: {
        noticeChance: 0.70,
        reactionMin: 750,
        reactionMax: 1400,
        mistakeChance: 0.05,
        playMin: 1800,
        playMax: 2500
    },

    hard: {
        noticeChance: 1,
        reactionMin: 400,
        reactionMax: 850,
        mistakeChance: 0,
        playMin: 1500,
        playMax: 2200
    }
};

const inactivityTime = 3000;
const slapPause = 3000;
const collectionDuration = 1250;
const penaltyDuration = 750;

let players = [];
let pile = [];
let turn = 0;
let challenge = null;
let pendingCollection = null;

let difficulty = 'normal';
let loading = false;
let ready = false;
let finished = false;
let paused = false;

let request = 0;
let pileVersion = 0;

let playTimer = null;
let collectionTimer = null;
let inactivityTimer = null;
let slapTimers = [];
let animationTimers = [];

let attemptedSlaps = new Set();


function createPlayers() {
    return [
        {
            name: 'You',
            deck: [],
            eliminated: false
        },
        {
            name: 'Player 2',
            deck: [],
            eliminated: false
        },
        {
            name: 'Player 3',
            deck: [],
            eliminated: false
        },
        {
            name: 'Player 4',
            deck: [],
            eliminated: false
        }
    ];
}


function randomTime(min, max) {
    return Math.floor(
        Math.random() * (max - min + 1)
    ) + min;
}


function getSettings() {
    return difficulties[difficulty];
}


function playerName(index) {
    return players[index].name;
}


function setMessage(text) {
    message.textContent = text;
}


function clearPlayTimer() {
    clearTimeout(playTimer);
    playTimer = null;
}


function clearSlapTimers() {
    for (const timer of slapTimers) {
        clearTimeout(timer);
    }

    slapTimers = [];

    clearTimeout(inactivityTimer);
    inactivityTimer = null;
}


function clearTimers() {
    clearPlayTimer();
    clearSlapTimers();

    clearTimeout(collectionTimer);
    collectionTimer = null;
}


function clearAnimationTimers() {
    for (const timer of animationTimers) {
        clearTimeout(timer);
    }

    animationTimers = [];
    animationLayer.replaceChildren();
}


function animationDelay(callback, duration) {
    const expectedRequest = request;

    const timer = setTimeout(() => {
        if (expectedRequest !== request || finished) {
            return;
        }

        callback();
    }, duration);

    animationTimers.push(timer);
}


function pauseGame() {
    clearTimers();
    paused = true;

    playButton.disabled = true;
    slapButton.disabled = true;
}


async function getData(url) {
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error('API request failed');
    }

    const data = await response.json();

    if (!data.success) {
        throw new Error('Deck request failed');
    }

    return data;
}


async function startGame() {
    clearTimers();
    clearAnimationTimers();

    const currentRequest = ++request;

    loading = true;
    ready = false;
    finished = false;
    paused = false;

    players = createPlayers();
    pile = [];
    turn = 0;
    challenge = null;
    pendingCollection = null;

    attemptedSlaps.clear();

    pileVersion++;

    difficulty = difficultySelect.value;

    resultBox.classList.remove('visible');
    resultBox.setAttribute('aria-hidden', 'true');
    resultBox.inert = true;

    gameplay.hidden = false;

    setMessage('Loading deck...');
    render();

    try {
        const shuffled = await getData(
            api + 'new/shuffle/?deck_count=1'
        );

        const drawn = await getData(
            api + shuffled.deck_id + '/draw/?count=52'
        );

        if (currentRequest !== request) {
            return;
        }

        if (
            drawn.cards.length !== 52 ||
            new Set(
                drawn.cards.map(card => card.code)
            ).size !== 52
        ) {
            throw new Error('Incomplete deck');
        }

        for (let i = 0; i < drawn.cards.length; i++) {
            players[i % 4].deck.push(drawn.cards[i]);
        }

        // Preload card images before they are played.
        for (const card of drawn.cards) {
            const image = new Image();
            image.src = card.image;
        }

        ready = true;

        setMessage('Your turn. Play a card.');

    } catch (error) {
        if (currentRequest !== request) {
            return;
        }

        setMessage(
            'Unable to load the deck. Press Restart to try again.'
        );

        console.error(error);

    } finally {
        if (currentRequest === request) {
            loading = false;

            render();

            if (ready) {
                scheduleTurn();
            }
        }
    }
}


function render() {
    for (let i = 0; i < players.length; i++) {
        const player = players[i];

        const element = document.getElementById(
            'player-' + i
        );

        const count = element.querySelector('.deck-count');
        const back = element.querySelector('.card-back');
        const status = element.querySelector('.player-status');

        count.textContent =
            player.deck.length +
            (player.deck.length === 1 ? ' card' : ' cards');

        back.hidden = player.deck.length === 0;

        element.classList.toggle(
            'active',
            ready &&
            !finished &&
            !paused &&
            !player.eliminated &&
            turn === i &&
            pendingCollection === null
        );

        element.classList.toggle(
            'eliminated',
            player.eliminated
        );

        if (player.eliminated) {
            status.textContent = 'Out';

        } else if (
            ready &&
            !finished &&
            !paused &&
            turn === i &&
            pendingCollection === null
        ) {
            status.textContent = 'Playing';

        } else {
            status.textContent = '';
        }
    }

    document.getElementById('pile-count').textContent =
        pile.length + ' cards in pile';

    renderPile();

    if (pendingCollection !== null) {
        challengeBox.textContent =
            playerName(pendingCollection) +
            ' wins the challenge.';

    } else if (challenge) {
        challengeBox.textContent =
            challenge.rank +
            ' — ' +
            playerName(turn) +
            ' must play ' +
            challenge.remaining +
            ' more card(s).';

    } else {
        challengeBox.textContent = 'No active challenge';
    }

    if (loading) {
        turnDisplay.textContent = 'Loading deck...';

    } else if (finished || paused) {
        turnDisplay.textContent = '';

    } else if (!ready) {
        turnDisplay.textContent = 'Game unavailable';

    } else if (pendingCollection !== null) {
        turnDisplay.textContent = 'Collecting pile...';

    } else if (turn === 0) {
        turnDisplay.textContent = 'Your turn';

    } else {
        turnDisplay.textContent =
            playerName(turn) + "'s turn";
    }

    playButton.disabled =
        loading ||
        !ready ||
        finished ||
        paused ||
        turn !== 0 ||
        players[0].eliminated ||
        players[0].deck.length === 0 ||
        pendingCollection !== null;

    slapButton.disabled =
        loading ||
        !ready ||
        finished ||
        paused ||
        players[0].eliminated ||
        pile.length === 0;
}


function renderPile() {
    const visible = pile
        .filter(entry => entry.faceUp)
        .slice(-3);

    pileBox.replaceChildren();

    for (let i = visible.length; i < 3; i++) {
        const empty = document.createElement('div');

        empty.className = 'empty-card';
        empty.setAttribute('aria-hidden', 'true');

        pileBox.append(empty);
    }

    for (const entry of visible) {
        const img = document.createElement('img');

        img.src = entry.card.image;
        img.alt =
            entry.card.value + ' of ' + entry.card.suit;

        pileBox.append(img);
    }
}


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
    const top = pile[pile.length - 1];
    const second = pile[pile.length - 2];
    const third = pile[pile.length - 3];

    if (!top || !top.faceUp) {
        return null;
    }

    if (
        second?.faceUp &&
        top.card.value === second.card.value
    ) {
        return 'Double';
    }

    if (
        second?.faceUp &&
        third?.faceUp &&
        top.card.value === third.card.value
    ) {
        return 'Sandwich';
    }

    return null;
}


function checkCardCount() {
    const total = players.reduce(
        (sum, player) => sum + player.deck.length,
        0
    ) + pile.length;

    if (total !== 52) {
        console.error('Card count error:', total);
    }
}


function checkEliminations() {
    for (let i = 0; i < players.length; i++) {
        const player = players[i];

        if (
            player.deck.length > 0 ||
            player.eliminated
        ) {
            continue;
        }

        if (challenge && challenge.owner === i) {
            continue;
        }

        if (pendingCollection === i) {
            continue;
        }

        if (slapType()) {
            continue;
        }

        player.eliminated = true;
    }

    if (players[0].eliminated) {
        endGame(false);
        return true;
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


function scheduleTurn() {
    clearPlayTimer();

    if (
        !ready ||
        loading ||
        finished ||
        paused ||
        pendingCollection !== null
    ) {
        return;
    }

    if (turn < 0 || players[turn].deck.length === 0) {
        if (challenge) {
            beginCollection(challenge.owner);
            return;
        }

        const next = nextPlayer(Math.max(0, turn));

        if (next === -1) {
            if (pile.length > 0) {
                const last = pile[pile.length - 1].player;

                beginCollection(last ?? 0);
            }

            return;
        }

        turn = next;
    }

    render();

    if (turn === 0) {
        return;
    }

    const settings = getSettings();

    const delay = randomTime(
        settings.playMin,
        settings.playMax
    );

    const expectedPlayer = turn;
    const expectedRequest = request;

    playTimer = setTimeout(() => {
        if (
            expectedRequest !== request ||
            finished ||
            paused ||
            turn !== expectedPlayer ||
            pendingCollection !== null
        ) {
            return;
        }

        playCard(expectedPlayer);

    }, delay);
}


function playCard(index) {
    if (
        !ready ||
        loading ||
        finished ||
        paused ||
        turn !== index ||
        pendingCollection !== null ||
        players[index].eliminated ||
        players[index].deck.length === 0
    ) {
        return;
    }

    clearPlayTimer();
    clearSlapTimers();

    const card = players[index].deck.shift();

    pile.push({
        card: card,
        faceUp: true,
        player: index
    });

    pileVersion++;
    attemptedSlaps.clear();

    const count = faceCards[card.value];

    const playedMessage =
        (index === 0
            ? 'You played '
            : playerName(index) + ' played ') +
        card.value +
        ' of ' +
        card.suit +
        '.';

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

        setMessage(
            playedMessage +
            ' ' +
            playerName(turn) +
            ' must play ' +
            count +
            ' card(s).'
        );

    } else if (challenge) {
        challenge.remaining--;

        if (
            challenge.remaining === 0 ||
            players[index].deck.length === 0
        ) {
            setMessage(playedMessage);
            beginCollection(challenge.owner);
            return;
        }

        setMessage(
            playedMessage +
            ' ' +
            challenge.remaining +
            ' card(s) remaining.'
        );

    } else {
        turn = nextPlayer(index);

        setMessage(playedMessage);
    }

    checkCardCount();

    if (checkEliminations() || checkWinner()) {
        return;
    }

    render();
    scheduleOpponentSlaps();
    scheduleTurn();
}


function scheduleOpponentSlaps() {
    clearSlapTimers();

    if (
        !ready ||
        finished ||
        paused ||
        pile.length === 0
    ) {
        return;
    }

    const type = slapType();
    const settings = getSettings();

    const expectedVersion = pileVersion;
    const expectedRequest = request;

    for (let i = 1; i < players.length; i++) {
        if (
            players[i].eliminated ||
            attemptedSlaps.has(i)
        ) {
            continue;
        }

        let attemptsSlap = false;

        if (type) {
            attemptsSlap =
                Math.random() < settings.noticeChance;

        } else if (players[i].deck.length > 0) {
            attemptsSlap =
                Math.random() < settings.mistakeChance;
        }

        if (!attemptsSlap) {
            continue;
        }

        const delay = randomTime(
            settings.reactionMin,
            settings.reactionMax
        );

        const timer = setTimeout(() => {
            if (
                expectedRequest !== request ||
                expectedVersion !== pileVersion ||
                finished ||
                paused ||
                players[i].eliminated
            ) {
                return;
            }

            slapPile(i);

        }, delay);

        slapTimers.push(timer);
    }

    if (
        type &&
        turn === 0 &&
        pendingCollection === null
    ) {
        inactivityTimer = setTimeout(() => {
            if (
                expectedRequest !== request ||
                expectedVersion !== pileVersion ||
                finished ||
                paused ||
                turn !== 0 ||
                !slapType()
            ) {
                return;
            }

            forceOpponentSlap(expectedVersion);

        }, inactivityTime);
    }
}


function forceOpponentSlap(expectedVersion) {
    const settings = getSettings();
    const expectedRequest = request;

    for (let i = 1; i < players.length; i++) {
        if (players[i].eliminated) {
            continue;
        }

        const delay = randomTime(
            settings.reactionMin,
            settings.reactionMax
        );

        const timer = setTimeout(() => {
            if (
                expectedRequest !== request ||
                expectedVersion !== pileVersion ||
                finished ||
                paused ||
                players[i].eliminated ||
                !slapType()
            ) {
                return;
            }

            slapPile(i);

        }, delay);

        slapTimers.push(timer);
    }
}


/* Animation functions */

function getDeckPosition(index) {
    const player = document.getElementById(
        'player-' + index
    );

    const back = player.querySelector('.card-back');

    if (back.hidden) {
        return player
            .querySelector('.deck-row')
            .getBoundingClientRect();
    }

    return back.getBoundingClientRect();
}


function createAnimatedCard(imageSource, bounds) {
    const layerBounds =
        animationLayer.getBoundingClientRect();

    const card = document.createElement('div');
    card.className = 'animated-card';

    card.style.left =
        bounds.left - layerBounds.left + 'px';

    card.style.top =
        bounds.top - layerBounds.top + 'px';

    card.style.width = bounds.width + 'px';
    card.style.height = bounds.height + 'px';

    const inner = document.createElement('div');
    inner.className = 'animated-inner';

    if (imageSource) {
        const face = document.createElement('img');

        face.className = 'animated-face';
        face.src = imageSource;
        face.alt = '';

        inner.append(face);
    }

    const back = document.createElement('div');

    back.className = 'card-back animated-back';

    inner.append(back);
    card.append(inner);
    animationLayer.append(card);

    return card;
}


function animateCollection(index, type) {
    const images = Array.from(
        pileBox.querySelectorAll('img')
    );

    if (images.length === 0) {
        return;
    }

    const pileBounds = pileBox.getBoundingClientRect();
    const destination = getDeckPosition(index);

    const centerX =
        pileBounds.left + pileBounds.width / 2;

    const centerY =
        pileBounds.top + pileBounds.height / 2;

    const destinationX =
        destination.left + destination.width / 2;

    const destinationY =
        destination.top + destination.height / 2;

    const last = images.length - 1;

    if (type === 'Double' && images.length >= 2) {
        images[last].classList.add('matching');
        images[last - 1].classList.add('matching');

    } else if (
        type === 'Sandwich' &&
        images.length >= 3
    ) {
        images[last].classList.add('matching');
        images[last - 2].classList.add('matching');
    }

    for (const image of images) {
        const bounds = image.getBoundingClientRect();

        const card = createAnimatedCard(
            image.src,
            bounds
        );

        const cardX = bounds.left + bounds.width / 2;
        const cardY = bounds.top + bounds.height / 2;

        card.style.setProperty(
            '--gather-x',
            centerX - cardX + 'px'
        );

        card.style.setProperty(
            '--gather-y',
            centerY - cardY + 'px'
        );

        card.style.setProperty(
            '--destination-x',
            destinationX - cardX + 'px'
        );

        card.style.setProperty(
            '--destination-y',
            destinationY - cardY + 'px'
        );

        const scale = destination.width > 0
            ? Math.min(destination.width / bounds.width, 1)
            : 0.6;

        card.style.setProperty(
            '--destination-scale',
            scale
        );

        if (image.classList.contains('matching')) {
            const face = card.querySelector('.animated-face');

            face.style.outline = '3px solid #d7bd84';
        }

        image.style.visibility = 'hidden';

        card.classList.add('collecting');
    }
}


function animatePenalty(index, amount) {
    const source = getDeckPosition(index);
    const destination = pileBox.getBoundingClientRect();

    for (let i = 0; i < amount; i++) {
        const card = createAnimatedCard(null, source);

        const destinationX =
            destination.left +
            destination.width / 2 -
            source.width / 2 -
            source.left +
            i * 8;

        const destinationY =
            destination.top +
            destination.height / 2 -
            source.height / 2 -
            source.top;

        card.style.setProperty(
            '--destination-x',
            destinationX + 'px'
        );

        card.style.setProperty(
            '--destination-y',
            destinationY + 'px'
        );

        card.style.animationDelay = i * 150 + 'ms';

        card.classList.add('penalty-card');
    }

    animationDelay(() => {
        animationLayer.replaceChildren();
    }, penaltyDuration);
}


/* Slaps and pile collection */

function slapPile(index) {
    if (
        !ready ||
        loading ||
        finished ||
        paused ||
        players[index].eliminated ||
        pile.length === 0
    ) {
        return;
    }

    const type = slapType();

    if (type) {
        collectPile(index, type + '!', type);
        return;
    }

    if (players[index].deck.length === 0) {
        return;
    }

    pauseGame();

    attemptedSlaps.add(index);

    const amount = Math.min(
        players[index].deck.length,
        2
    );

    animatePenalty(index, amount);

    const penalty = players[index].deck.splice(0, amount);

    pile.unshift(
        ...penalty.map(card => ({
            card: card,
            faceUp: false,
            player: index
        }))
    );

    if (index === 0) {
        setMessage(
            'Incorrect slap. You placed ' +
            amount +
            ' card(s) underneath the pile.'
        );

    } else {
        setMessage(
            playerName(index) +
            ' slapped incorrectly and lost ' +
            amount +
            ' card(s).'
        );
    }

    checkCardCount();
    render();

    animationDelay(() => {
        paused = false;

        if (checkEliminations() || checkWinner()) {
            return;
        }

        if (pendingCollection !== null) {
            beginCollection(pendingCollection);
            return;
        }

        if (players[turn]?.deck.length === 0) {
            if (challenge) {
                beginCollection(challenge.owner);
                return;
            }

            turn = nextPlayer(turn);
        }

        render();

        // Resume the turn without rolling another
        // set of incorrect slaps for the same card.
        scheduleTurn();

    }, slapPause);
}


function beginCollection(index) {
    clearTimers();

    pendingCollection = index;
    challenge = null;

    setMessage(
        playerName(index) +
        ' wins the face card challenge.'
    );

    render();

    scheduleOpponentSlaps();

    const expectedVersion = pileVersion;
    const expectedRequest = request;

    const delay = slapType() ? 3000 : 900;

    collectionTimer = setTimeout(() => {
        if (
            expectedRequest !== request ||
            expectedVersion !== pileVersion ||
            finished ||
            paused ||
            pendingCollection !== index
        ) {
            return;
        }

        collectPile(index, 'Challenge complete.');

    }, delay);
}


function collectPile(index, reason, type = null) {
    if (
        finished ||
        paused ||
        pile.length === 0
    ) {
        return;
    }

    pauseGame();

    const count = pile.length;

    animateCollection(index, type);

    if (index === 0) {
        setMessage(
            reason +
            ' You collected ' +
            count +
            ' card(s).'
        );

    } else {
        setMessage(
            reason +
            ' ' +
            playerName(index) +
            ' collected ' +
            count +
            ' card(s).'
        );
    }

    turnDisplay.textContent = '';

    animationDelay(() => {
        players[index].deck.push(
            ...pile.map(entry => entry.card)
        );

        players[index].eliminated = false;

        pile = [];
        pileVersion++;

        attemptedSlaps.clear();

        challenge = null;
        pendingCollection = null;

        turn = index;

        animationLayer.replaceChildren();

        checkCardCount();
        render();

    }, collectionDuration);

    const totalPause = type
        ? slapPause
        : collectionDuration + 500;

    animationDelay(() => {
        paused = false;

        if (checkEliminations() || checkWinner()) {
            return;
        }

        render();
        scheduleTurn();

    }, totalPause);
}


/* End of game */

function endGame(won, winner = null) {
    clearTimers();
    clearAnimationTimers();

    finished = true;
    paused = false;

    const title = document.getElementById(
        'result-title'
    );

    const resultMessage = document.getElementById(
        'result-message'
    );

    if (won) {
        title.textContent = 'You Won';

        resultMessage.textContent =
            'You collected all 52 cards.';

    } else {
        title.textContent = 'You Lost';

        if (winner !== null) {
            resultMessage.textContent =
                playerName(winner) +
                ' collected all 52 cards.';

        } else {
            resultMessage.textContent =
                'You ran out of cards.';
        }
    }

    // Remove the message box and both gameplay buttons.
    message.textContent = '';
    gameplay.hidden = true;

    render();

    // Display the result directly over the table.
    resultBox.inert = false;
    resultBox.setAttribute('aria-hidden', 'false');
    resultBox.classList.add('visible');

    document.getElementById('play-again').focus({
        preventScroll: true
    });
}


function restartGame() {
    if (ready && !finished) {
        const confirmed = confirm(
            'Restart the current game?'
        );

        if (!confirmed) {
            return;
        }
    }

    startGame();
}


/* Controls */

playButton.addEventListener('click', () => {
    playCard(0);
});

slapButton.addEventListener('click', () => {
    slapPile(0);
});

document.getElementById('restart').addEventListener(
    'click',
    restartGame
);

document.getElementById('new-game').addEventListener(
    'click',
    restartGame
);

document.getElementById('play-again').addEventListener(
    'click',
    startGame
);

document.addEventListener('keydown', event => {
    if (
        finished ||
        paused ||
        event.repeat ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.target.closest('select, input, textarea')
    ) {
        return;
    }

    if (event.code === 'Space') {
        event.preventDefault();
        playCard(0);

    } else if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        slapPile(0);
    }
});

players = createPlayers();

startGame();
