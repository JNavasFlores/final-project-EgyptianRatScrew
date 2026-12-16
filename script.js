const api = 'https://deckofcardsapi.com/api/deck/';
const playButton = document.getElementById('play');
const slapButton = document.getElementById('slap');
const collectButton = document.getElementById('collect');
const message = document.getElementById('message');
const pileBox = document.getElementById('pile');
const challengeBox = document.getElementById('challenge');
const scenario = document.getElementById('scenario');
const faceCards = { ACE: 4, KING: 3, QUEEN: 2, JACK: 1 };
const setups = {
  double: ['7H', '7S'],
  sandwich: ['7H', '4C', '7S'],
  ace: ['AH', '2C', '3D', '5S', '8H'],
  king: ['KH', '2C', '3D', '5S'],
  queen: ['QH', '2C', '3D'],
  jack: ['JH', '2C'],
  replace: ['AH', '2C', 'QH', '3D', '5S'],
  penalty: ['2C', '3D', '5S']
};
let deck = [];
let pile = [];
let challenge = null;
let pendingCollection = false;
let loading = false;
let ready = false;
let request = 0;

async function getData(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('API request failed');
  const data = await response.json();
  if (!data.success) throw new Error('Deck request failed');
  return data;
}

async function startGame(setup = 'random') {
  const currentRequest = ++request;
  loading = true;
  ready = false;
  deck = [];
  pile = [];
  challenge = null;
  pendingCollection = false;
  message.textContent = 'Loading deck...';
  render();
  try {
    const shuffled = await getData(api + 'new/shuffle/?deck_count=1');
    const drawn = await getData(api + shuffled.deck_id + '/draw/?count=52');
    if (currentRequest !== request) return;
    if (drawn.cards.length !== 52 || new Set(drawn.cards.map(card => card.code)).size !== 52) {
      throw new Error('Incomplete deck');
    }
    deck = drawn.cards;
    if (setups[setup]) {
      const first = setups[setup].map(code => deck.find(card => card.code === code));
      if (first.some(card => !card)) throw new Error('Practice cards missing');
      deck = [...first, ...deck.filter(card => !setups[setup].includes(card.code))];
    }
    ready = true;
    message.textContent = 'Play a card.';
  } catch (error) {
    if (currentRequest !== request) return;
    deck = [];
    message.textContent = 'Unable to load the deck. Press Restart to try again.';
    console.error(error);
  } finally {
    if (currentRequest === request) {
      loading = false;
      render();
    }
  }
}

function render() {
  document.getElementById('deck-count').textContent = deck.length + ' cards';
  document.getElementById('deck-back').hidden = deck.length === 0;
  document.getElementById('pile-count').textContent = pile.length + ' cards in pile';
  const visible = pile.filter(entry => entry.faceUp).slice(-3);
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
  if (pendingCollection) challengeBox.textContent = 'Challenge complete';
  else if (challenge) challengeBox.textContent = challenge.rank + ' — ' + challenge.remaining + ' card(s) remaining';
  else challengeBox.textContent = 'No active challenge';
  playButton.disabled = loading || !ready || deck.length === 0 || pendingCollection;
  slapButton.disabled = loading || !ready || pile.length === 0;
  collectButton.hidden = !pendingCollection;
  collectButton.disabled = loading || !ready;
}

function playCard() {
  if (!ready || loading || pendingCollection || deck.length === 0) return;
  const card = deck.shift();
  pile.push({ card, faceUp: true });
  const count = faceCards[card.value];
  if (count) {
    challenge = { rank: card.value, remaining: count };
    message.textContent = card.value + ' — play ' + count + ' more card(s).';
  } else if (challenge) {
    challenge.remaining--;
    if (challenge.remaining === 0) {
      pendingCollection = true;
      challenge = null;
      message.textContent = 'Challenge complete. Slap if valid, or collect the pile.';
    } else {
      message.textContent = challenge.remaining + ' card(s) remaining in the challenge.';
    }
  } else {
    message.textContent = 'Play a card or slap the pile.';
  }
  if (deck.length === 0 && !pendingCollection) {
    message.textContent += ' Your deck is empty. Slap a valid pile or restart.';
  }
  render();
}

function slapType() {
  const top = pile[pile.length - 1];
  const second = pile[pile.length - 2];
  const third = pile[pile.length - 3];
  if (!top || !top.faceUp) return null;
  if (second?.faceUp && top.card.value === second.card.value) return 'Double';
  if (second?.faceUp && third?.faceUp && top.card.value === third.card.value) return 'Sandwich';
  return null;
}

function collectPile(reason) {
  const count = pile.length;
  deck.push(...pile.map(entry => entry.card));
  pile = [];
  challenge = null;
  pendingCollection = false;
  message.textContent = reason + ' You collected ' + count + ' card(s).';
  render();
}

function slapPile() {
  if (!ready || loading || pile.length === 0) return;
  const type = slapType();
  if (type) {
    collectPile(type + '!');
  } else {
    const penalty = deck.splice(0, 2);
    pile.unshift(...penalty.map(card => ({ card, faceUp: false })));
    message.textContent = 'Incorrect slap. ' + penalty.length + ' card(s) placed under the pile.';
    render();
  }
}

playButton.addEventListener('click', playCard);
slapButton.addEventListener('click', slapPile);
collectButton.addEventListener('click', () => {
  if (pendingCollection && ready && !loading) collectPile('Challenge complete.');
});
document.getElementById('restart').addEventListener('click', () => {
  scenario.value = 'random';
  startGame();
});
document.getElementById('setup').addEventListener('click', () => startGame(scenario.value));
document.addEventListener('keydown', event => {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target.closest('select, input, textarea')) return;
  if (event.code === 'Space') {
    event.preventDefault();
    playCard();
  } else if (event.key.toLowerCase() === 'f') {
    event.preventDefault();
    slapPile();
  }
});
startGame();
