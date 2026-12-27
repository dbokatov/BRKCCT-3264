import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const webhookPath = '/webhooks/wxcc';
const resourceVersion = 'flow:1.0.0';
const maxBodyBytes = 64 * 1024;
const timestampWindowMs = 5 * 60 * 1000;
const dedupWindowMs = 10 * 60 * 1000;
const maxTrackedEvents = 1000;

async function readBody(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes);
}

function validSignature(body, signature, secret) {
  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

function validTimestamp(signedValue, header) {
  if (typeof header !== 'string' || !/^\d{1,16}$/.test(header)) return false;
  const timestamp = Number(header);
  return ['string', 'number'].includes(typeof signedValue) &&
    String(signedValue) === header && Number.isSafeInteger(timestamp) &&
    Math.abs(Date.now() - timestamp) <= timestampWindowMs;
}

function debugLink(value) {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  if (url?.protocol === 'https:' && !url.username && !url.password &&
      /^flow-control\.[a-z0-9-]+\.ciscoccservice\.com$/.test(url.hostname)) {
    return url.href;
  }
}

function cardMessage(roomId, data) {
  const facts = [
    ['Flow ID', data.flowId],
    ['Interaction ID', data.interactionId],
    ['Activity', data.activityName],
    ['Error', data.statusDescription],
    ['Version label', data.tagName],
  ]
    .filter(([, value]) => typeof value === 'string' && value.trim())
    .map(([title, value]) => ({ title, value: value.trim().slice(0, 250) }));

  const card = {
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    type: 'AdaptiveCard',
    version: '1.0',
    body: [
      { type: 'TextBlock', text: 'Webex CC Flow Error Detected', weight: 'Bolder', color: 'Attention', wrap: true },
      { type: 'FactSet', facts },
    ],
  };
  const url = debugLink(data.debugUrl);
  if (url) card.actions = [{ type: 'Action.OpenUrl', title: 'Open Debug', url }];

  return {
    roomId,
    text: `An IVR flow failed. Interaction ID: ${data.interactionId.slice(0, 128)}`,
    attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', content: card }],
  };
}

async function postCard(config, data, fetchMessage) {
  const response = await fetchMessage('https://webexapis.com/v1/messages', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.botToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(cardMessage(config.roomId, data)),
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  });
  if (response.body) void response.body.cancel().catch(() => {});
  if (!response.ok) throw new Error(`Webex Messages returned HTTP ${response.status}.`);
}

export function createWebhookServer(config, fetchMessage = fetch) {
  const deliveries = new Map();

  function deliverOnce(event) {
    const now = Date.now();
    for (const [id, delivery] of deliveries) {
      if (delivery.expiresAt <= now) deliveries.delete(id);
    }

    const previous = deliveries.get(event.id);
    if (previous) return previous.result;
    if (deliveries.size >= maxTrackedEvents) throw new Error('The demo delivery cache is full.');

    // Keep an in-flight delivery until Webex accepts it or the request fails.
    const delivery = { expiresAt: Infinity };
    delivery.result = postCard(config, event.data, fetchMessage).then(
      () => { delivery.expiresAt = Date.now() + dedupWindowMs; },
      (error) => { deliveries.delete(event.id); throw error; },
    );
    deliveries.set(event.id, delivery);
    return delivery.result;
  }

  return createServer(async (request, response) => {
    const reply = (status) => response.writeHead(status).end();
    if (request.url !== webhookPath) return reply(404);
    if (request.method !== 'POST') return response.writeHead(405, { Allow: 'POST' }).end();

    let body;
    try {
      body = await readBody(request);
    } catch {
      return reply(400);
    }
    if (body === null) return response.writeHead(413, { Connection: 'close' }).end();

    const { headers } = request;
    if (!validSignature(body, headers['x-webexcc-signature'], config.secret)) return reply(403);

    let event;
    try {
      event = JSON.parse(body);
    } catch {
      return reply(400);
    }
    if (event?.specversion !== '1.0' || typeof event.id !== 'string' || !event.id ||
        typeof event.type !== 'string' || !event.type) return reply(400);

    const subscriptionId = typeof event.source === 'string' ? event.source.split('/').at(-1) : '';
    if (subscriptionId !== config.subscriptionId || event.comciscoorgid !== config.orgId ||
        headers['x-webexcc-webhook-version'] !== resourceVersion ||
        !validTimestamp(event.comciscotimestamp, headers['x-webexcc-timestamp'])) return reply(403);

    if (event.type !== 'flow:error') return reply(204);
    const { data } = event;
    if (typeof data?.flowId !== 'string' || !data.flowId.trim() ||
        typeof data?.interactionId !== 'string' || !data.interactionId.trim()) return reply(400);
    if (config.flowId && data.flowId !== config.flowId) return reply(204);

    try {
      await deliverOnce(event);
      return reply(204);
    } catch (error) {
      console.error('Card delivery failed for event %j. %s', event.id, error.message);
      return reply(503);
    }
  });
}

function readConfig(env) {
  const keys = ['WXCC_ORG_ID', 'WXCC_SUBSCRIPTION_ID', 'WXCC_WEBHOOK_SECRET', 'WEBEX_BOT_TOKEN', 'WEBEX_ROOM_ID'];
  const missing = keys.filter((key) => !env[key]?.trim());
  if (missing.length) throw new Error(`Set ${missing.join(', ')}.`);
  return {
    orgId: env.WXCC_ORG_ID.trim(),
    subscriptionId: env.WXCC_SUBSCRIPTION_ID.trim(),
    secret: env.WXCC_WEBHOOK_SECRET,
    botToken: env.WEBEX_BOT_TOKEN.trim(),
    roomId: env.WEBEX_ROOM_ID.trim(),
    flowId: env.WXCC_FLOW_ID?.trim(),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const port = Number(process.env.PORT ?? 3000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set PORT to 1–65535.');
    createWebhookServer(readConfig(process.env)).listen(port, '127.0.0.1', () => {
      console.log(`Listening on http://127.0.0.1:${port}${webhookPath}`);
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
