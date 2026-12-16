
const api = 'https://deckofcardsapi.com/api/deck/';

const playButton = document.getElementById('play');
const slapButton = document.getElementById('slap');
const message = document.getElementById('message');
const pileBox = document.getElementById('pile');
const challengeBox = document.getElementById('challenge');
const turnDisplay = document.getElementById('turn-display');
const difficultySelect = document.getElementById('difficulty');
const resultBox = document.getElementById('result');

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
        playMin: 1700,
        playMax: 2500
    },

    normal: {
        noticeChance: 0.70,
        reactionMin: 750,
        reactionMax: 1400,
        mistakeChance: 0.05,
        playMin: 1200,
        playMax: 1900
    },

    hard: {
        noticeChance: 1,
        reactionMin: 400,
        reactionMax: 850,
        mistakeChance: 0,
        playMin: 1000,
        playMax: 1500
    }
};

const inactivityTime = 3000;

let players = [];
let pile = [];
let turn = 0;
let challenge = null;
let pendingCollection = null;

let difficulty = 'normal';
let loading = false;
let ready = false;
let finished = false;

let request = 0;
let pileVersion = 0;

let playTimer = null;
let collectionTimer = null;
let inactivityTimer = null;
let slapTimers = [];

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
    return Math.floor(Math.random() * (max - min + 1)) + min;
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

    const currentRequest = ++request;

    loading = true;
    ready = false;
    finished = false;

    players = createPlayers();
    pile = [];
    turn = 0;
    challenge = null;
    pendingCollection = null;

    pileVersion++;

    difficulty = difficultySelect.value;

    resultBox.hidden = true;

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
            new Set(drawn.cards.map(card => card.code)).size !== 52
        ) {
            throw new Error('Incomplete deck');
        }

        for (let i = 0; i < drawn.cards.length; i++) {
            players[i % 4].deck.push(drawn.cards[i]);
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

        const element = document.getElementById('player-' + i);

        const count = element.querySelector('.deck-count');
        const back = element.querySelector('.card-back');
        const status = element.querySelector('.player-status');

        count.textContent = player.deck.length + ' cards';

        back.hidden = player.deck.length === 0;

        element.classList.toggle(
            'active',
            ready &&
            !finished &&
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
            playerName(pendingCollection) + ' wins the challenge.';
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
    } else if (finished) {
        turnDisplay.textContent = 'Game over';
    } else if (!ready) {
        turnDisplay.textContent = 'Game unavailable';
    } else if (pendingCollection !== null) {
        turnDisplay.textContent = 'Collecting pile...';
    } else if (turn === 0) {
        turnDisplay.textContent = 'Your turn';
    } else {
        turnDisplay.textContent = playerName(turn) + "'s turn";
    }

    playButton.disabled =
        loading ||
        !ready ||
        finished ||
        turn !== 0 ||
        players[0].eliminated ||
        players[0].deck.length === 0 ||
        pendingCollection !== null;

    slapButton.disabled =
        loading ||
        !ready ||
        finished ||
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
        img.alt = entry.card.value + ' of ' + entry.card.suit;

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

        if (player.deck.length > 0 || player.eliminated) {
            continue;
        }

        // A player can still receive a pile from
        // an unresolved face card challenge.
        if (challenge && challenge.owner === i) {
            continue;
        }

        if (pendingCollection === i) {
            continue;
        }

        // Allow the current valid slap opportunity
        // to resolve before eliminating a player.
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
            // No remaining cards can be played.
            // Resolve the last pile instead of
            // leaving the game stuck.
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

    const count = faceCards[card.value];

    const playedMessage =
        (index === 0 ? 'You played ' : playerName(index) + ' played ') +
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

        if (challenge.remaining === 0) {
            setMessage(playedMessage);
            beginCollection(challenge.owner);
            return;
        }

        if (players[index].deck.length === 0) {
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

    if (!ready || finished || pile.length === 0) {
        return;
    }

    const type = slapType();
    const settings = getSettings();

    const expectedVersion = pileVersion;
    const expectedRequest = request;

    for (let i = 1; i < players.length; i++) {
        if (players[i].eliminated) {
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
                players[i].eliminated
            ) {
                return;
            }

            slapPile(i);
        }, delay);

        slapTimers.push(timer);
    }

    // If the human leaves a valid slap on the
    // table for three seconds, opponents notice it.
    if (type && turn === 0 && pendingCollection === null) {
        inactivityTimer = setTimeout(() => {
            if (
                expectedRequest !== request ||
                expectedVersion !== pileVersion ||
                finished ||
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

function slapPile(index) {
    if (
        !ready ||
        loading ||
        finished ||
        players[index].eliminated ||
        pile.length === 0
    ) {
        return;
    }

    const type = slapType();

    if (type) {
        collectPile(index, type + '!');
        return;
    }

    const penalty = players[index].deck.splice(0, 2);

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
            penalty.length +
            ' card(s) underneath the pile.'
        );
    } else {
        setMessage(
            playerName(index) +
            ' slapped incorrectly and lost ' +
            penalty.length +
            ' card(s).'
        );
    }

    checkCardCount();

    if (checkEliminations() || checkWinner()) {
        return;
    }

    // A failed slap does not change the turn
    // unless the current player runs out of cards.
    if (
        pendingCollection === null &&
        players[turn]?.deck.length === 0
    ) {
        clearPlayTimer();

        if (challenge) {
            beginCollection(challenge.owner);
            return;
        }

        turn = nextPlayer(turn);
        scheduleTurn();
    }

    render();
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

    // Give everyone time to slap a valid double
    // or sandwich before the pile is collected.
    scheduleOpponentSlaps();

    const expectedVersion = pileVersion;
    const expectedRequest = request;

    const delay = slapType() ? 3000 : 900;

    collectionTimer = setTimeout(() => {
        if (
            expectedRequest !== request ||
            expectedVersion !== pileVersion ||
            finished ||
            pendingCollection !== index
        ) {
            return;
        }

        collectPile(index, 'Challenge complete.');
    }, delay);
}

function collectPile(index, reason) {
    if (finished || pile.length === 0) {
        return;
    }

    clearTimers();

    const count = pile.length;

    players[index].deck.push(
        ...pile.map(entry => entry.card)
    );

    players[index].eliminated = false;

    pile = [];
    pileVersion++;

    challenge = null;
    pendingCollection = null;

    turn = index;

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

    checkCardCount();

    if (checkEliminations() || checkWinner()) {
        return;
    }

    render();
    scheduleTurn();
}

function endGame(won, winner = null) {
    clearTimers();

    finished = true;

    const title = document.getElementById('result-title');
    const resultMessage = document.getElementById('result-message');

    if (won) {
        title.textContent = 'You Win!';

        resultMessage.textContent =
            'You collected all 52 cards.';

        setMessage('You win!');
    } else {
        title.textContent = 'You Lose';

        if (winner !== null) {
            resultMessage.textContent =
                playerName(winner) +
                ' collected all 52 cards.';
        } else {
            resultMessage.textContent =
                'You ran out of cards.';
        }

        setMessage(resultMessage.textContent);
    }

    resultBox.hidden = false;

    render();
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
