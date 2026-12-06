const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const publicDir = path.join(__dirname, 'public');
const dataFile = process.env.RIDES_FILE || path.join(__dirname, 'data', 'rides.json');
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8']
};
let writes = Promise.resolve();

function respond(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}

async function readRides() {
  try {
    return JSON.parse(await fs.readFile(dataFile, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
  if (!text(input.origin, 80) || !text(input.destination, 80) ||
      !text(input.name, 80) || typeof input.phone !== 'string' ||
      !/^\+?[0-9 ]{8,20}$/.test(input.phone.trim()) ||
      typeof input.departure !== 'string' || !Number.isFinite(Date.parse(input.departure)) ||
      Date.parse(input.departure) <= Date.now() ||
      !Number.isInteger(input.seats) || input.seats < 1 || input.seats > 8 ||
      !Number.isInteger(input.price) || input.price < 0 || input.price > 10000000) return null;
  return {
    id: randomUUID(),
    origin: input.origin.trim(),
    destination: input.destination.trim(),
    departure: new Date(input.departure).toISOString(),
    seats: input.seats,
    price: input.price,
    name: input.name.trim(),
    phone: input.phone.trim()
  };
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/rides' && req.method === 'GET') {
      await writes;
      const rides = await readRides();
      return respond(res, 200, rides.filter(ride => Date.parse(ride.departure) > Date.now())
        .sort((a, b) => Date.parse(a.departure) - Date.parse(b.departure)));
    }
    if (url.pathname === '/api/rides' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (Buffer.byteLength(body) > 4096) return respond(res, 413, { error: 'Annonce trop volumineuse.' });
      }
      let input;
      try { input = JSON.parse(body); } catch { return respond(res, 400, { error: 'Données invalides.' }); }
      const ride = validate(input);
      if (!ride) return respond(res, 400, { error: 'Vérifiez les champs et choisissez une date future.' });
      const write = writes.then(async () => {
        const rides = await readRides();
        rides.push(ride);
        await fs.mkdir(path.dirname(dataFile), { recursive: true });
        await fs.writeFile(dataFile, JSON.stringify(rides, null, 2));
      });
      writes = write.catch(() => {});
      await write;
      return respond(res, 201, ride);
    }
    if (req.method === 'GET' && files[url.pathname]) {
      const [file, contentType] = files[url.pathname];
      const content = await fs.readFile(path.join(publicDir, file));
      res.writeHead(200, { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' });
      return res.end(content);
    }
    return respond(res, 404, { error: 'Page introuvable.' });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) respond(res, 500, { error: 'Une erreur est survenue. Réessayez.' });
    else res.end();
  }
});

server.listen(process.env.PORT || 3000, () => {
  console.log(`Covoiturage disponible sur le port ${server.address().port}`);
});
