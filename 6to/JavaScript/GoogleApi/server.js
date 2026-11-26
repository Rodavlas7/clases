const http = require("http");
const fs = require("fs/promises");
const path = require("path");
const { authenticate } = require("@google-cloud/local-auth");
const { google } = require("googleapis");

const SCOPES = ["https://www.googleapis.com/auth/calendar"];
const TOKEN_PATH = path.join(process.cwd(), "token.json");
const CREDENTIALS_PATH = path.join(process.cwd(), "credentials.json");
const ZONA = "America/Tijuana";

async function autorizar() {
  try {
    const token = JSON.parse(await fs.readFile(TOKEN_PATH, "utf8"));
    return google.auth.fromJSON(token);
  } catch {}

  const client = await authenticate({ scopes: SCOPES, keyfilePath: CREDENTIALS_PATH });
  const keys = JSON.parse(await fs.readFile(CREDENTIALS_PATH, "utf8"));
  const key = keys.installed || keys.web;
  await fs.writeFile(
    TOKEN_PATH,
    JSON.stringify({
      type: "authorized_user",
      client_id: key.client_id,
      client_secret: key.client_secret,
      refresh_token: client.credentials.refresh_token,
    })
  );
  return client;
}

// Lee el cuerpo (body) de una petición POST y lo convierte en objeto
function leerBody(req) {
  return new Promise((resolve, reject) => {
    let datos = "";
    req.on("data", (trozo) => (datos += trozo));
    req.on("end", () => {
      try {
        resolve(JSON.parse(datos || "{}"));
      } catch (e) {
        reject(e);
      }
    });
  });
}

// Suma 30 minutos a una fecha/hora, sin que la zona horaria estorbe
function masMediaHora(fecha, hora) {
  const d = new Date(`${fecha}T${hora}:00Z`); // la "Z" solo se usa para hacer la suma
  d.setUTCMinutes(d.getUTCMinutes() + 30);
  return d.toISOString().slice(0, 19); // "2026-10-10T10:30:00"
}

// Crea la cita en Google Calendar
async function crearCita({ asunto, fecha, hora }) {
  const auth = await autorizar();
  const calendar = google.calendar({ version: "v3", auth });

  const r = await calendar.events.insert({
    calendarId: "primary",
    requestBody: {
      summary: asunto,
      start: { dateTime: `${fecha}T${hora}:00`, timeZone: ZONA },
      end: { dateTime: masMediaHora(fecha, hora), timeZone: ZONA },
    },
  });
  return r.data;
}

function responder(res, codigo, objeto) {
  res.writeHead(codigo, { "Content-Type": "application/json" });
  res.end(JSON.stringify(objeto));
}

const server = http.createServer(async (req, res) => {
  // Listar eventos
  if (req.url === "/api/eventos" && req.method === "GET") {
    try {
      const auth = await autorizar();
      const calendar = google.calendar({ version: "v3", auth });
      const r = await calendar.events.list({
        calendarId: "primary",
        timeMin: new Date().toISOString(),
        maxResults: 10,
        singleEvents: true,
        orderBy: "startTime",
      });
      responder(res, 200, r.data.items ?? []);
    } catch (err) {
      responder(res, 500, { error: err.message });
    }
    return;
  }

  // Crear cita
  if (req.url === "/api/citas" && req.method === "POST") {
    try {
      const { asunto, fecha, hora } = await leerBody(req);
      if (!asunto || !fecha || !hora) {
        return responder(res, 400, { error: "Faltan asunto, fecha u hora." });
      }
      const evento = await crearCita({ asunto, fecha, hora });
      responder(res, 200, { ok: true, link: evento.htmlLink });
    } catch (err) {
      responder(res, 500, { error: err.message });
    }
    return;
  }

  // Cualquier otra ruta: el HTML
  const html = await fs.readFile(path.join(__dirname, "index.html"), "utf8");
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
});

server.listen(3000, () => console.log("Abre http://localhost:3000"));