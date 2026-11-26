const fs = require("fs/promises");
const path = require("path");
const { authenticate } = require("@google-cloud/local-auth");
const { google } = require("googleapis");

const SCOPES = ["https://www.googleapis.com/auth/calendar"];
const TOKEN_PATH = path.join(process.cwd(), "token.json");
const CREDENTIALS_PATH = path.join(process.cwd(), "credentials.json");

async function autorizar() {
  // Si ya hay token guardado, lo reutiliza
  try {
    const token = JSON.parse(await fs.readFile(TOKEN_PATH, "utf8"));
    return google.auth.fromJSON(token);
  } catch {}

  // Si no, abre el navegador para autorizar
  const client = await authenticate({
    scopes: SCOPES,
    keyfilePath: CREDENTIALS_PATH,
  });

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

async function main() {
  const auth = await autorizar();
  const calendar = google.calendar({ version: "v3", auth });

  // Listar los próximos 5 eventos
  const res = await calendar.events.list({
    calendarId: "primary",
    timeMin: new Date().toISOString(),
    maxResults: 5,
    singleEvents: true,
    orderBy: "startTime",
  });
  for (const e of res.data.items ?? []) {
    console.log(e.start.dateTime || e.start.date, e.summary);
  }

  // Crear un evento
  const creado = await calendar.events.insert({
    calendarId: "primary",
    requestBody: {
      summary: "Reunión de estadía",
      start: { dateTime: "2026-10-10T10:00:00", timeZone: "America/Tijuana" },
      end: { dateTime: "2026-10-10T11:00:00", timeZone: "America/Tijuana" },
    },
  });
  console.log("Creado:", creado.data.htmlLink);
}

main().catch(console.error);