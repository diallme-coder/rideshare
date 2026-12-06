const list = document.querySelector('#ride-list');
const count = document.querySelector('#ride-count');
const searchForm = document.querySelector('#search-form');
const rideForm = document.querySelector('#ride-form');
const message = document.querySelector('#form-message');
let rides = [];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function render() {
  const origin = document.querySelector('#search-origin').value.trim().toLocaleLowerCase('fr');
  const destination = document.querySelector('#search-destination').value.trim().toLocaleLowerCase('fr');
  const matches = rides.filter(ride => ride.origin.toLocaleLowerCase('fr').includes(origin) &&
    ride.destination.toLocaleLowerCase('fr').includes(destination) && new Date(ride.departure) > new Date());
  count.textContent = `(${matches.length})`;
  list.replaceChildren();
  if (!matches.length) {
    list.append(element('p', 'empty', 'Aucun trajet pour le moment. Essayez une autre recherche ou proposez le vôtre !'));
    return;
  }
  for (const ride of matches) {
    const card = element('article', 'ride-card');
    const date = new Intl.DateTimeFormat('fr-GN', { dateStyle: 'full', timeStyle: 'short' }).format(new Date(ride.departure));
    const top = element('div', 'card-top');
    top.append(element('span', 'card-date', date), element('span', 'card-price', `${new Intl.NumberFormat('fr-GN').format(ride.price)} GNF`));
    const route = element('div', 'route');
    route.append(element('strong', '', ride.origin), element('span', 'route-arrow', '⟶'), element('strong', '', ride.destination));
    const bottom = element('div', 'card-bottom');
    bottom.append(element('span', '', `${ride.name} · ${ride.seats} place${ride.seats > 1 ? 's' : ''}`));
    const contact = element('a', 'contact', `Appeler ${ride.phone} ↗`);
    contact.href = `tel:${ride.phone.replaceAll(' ', '')}`;
    bottom.append(contact);
    card.append(top, route, bottom);
    list.append(card);
  }
}

async function loadRides() {
  const response = await fetch('/api/rides');
  if (!response.ok) throw new Error('Impossible de charger les trajets.');
  rides = await response.json();
  render();
}

searchForm.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await loadRides();
  } catch {
    count.textContent = '';
    list.replaceChildren(element('p', 'empty', 'Impossible de charger les trajets. Réessayez.'));
  }
});

rideForm.addEventListener('submit', async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(rideForm));
  data.seats = Number(data.seats);
  data.price = Number(data.price);
  const departure = new Date(data.departure);
  if (!Number.isFinite(departure.getTime()) || departure <= new Date()) {
    message.textContent = 'Choisissez une date de départ future.';
    return;
  }
  data.departure = departure.toISOString();
  const button = rideForm.querySelector('button');
  button.disabled = true;
  message.textContent = 'Publication en cours…';
  try {
    const response = await fetch('/api/rides', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Impossible de publier le trajet.');
    rideForm.reset();
    message.textContent = 'Votre trajet a bien été publié !';
    try {
      await loadRides();
    } catch {
      message.textContent += ' Actualisez la page pour voir la liste à jour.';
    }
  } catch (error) {
    message.textContent = error.message || 'Impossible de publier le trajet. Réessayez.';
  } finally {
    button.disabled = false;
  }
});

loadRides().catch(() => {
  list.replaceChildren(element('p', 'empty', 'Impossible de charger les trajets. Actualisez la page pour réessayer.'));
});
