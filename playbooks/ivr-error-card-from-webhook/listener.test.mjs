import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createWebhookServer } from './listener.mjs';

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('receives a signed V2 flow error and delivers a Webex card', async (t) => {
  const config = {
    orgId: '11111111-1111-4111-8111-111111111111',
    subscriptionId: '22222222-2222-4222-8222-222222222222',
    secret: 'test-secret-for-synthetic-events-only',
    botToken: 'test-bot-token',
    roomId: 'test-room',
    flowId: '111111111111111111111111',
  };
  const interactionId = '33333333-3333-4333-8333-333333333333';
  const flowVersionId = '222222222222222222222222';
  const debugUrl = `https://flow-control.produs1.ciscoccservice.com/flow/${config.flowId}/debug/${interactionId}?orgId=${config.orgId}&version=${flowVersionId}`;

  let messagesStatus = 200;
  const messages = [];
  const messagesUrl = await listen(t, createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    messages.push({ method: req.method, authorization: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks)) });
    res.writeHead(messagesStatus, { 'Content-Type': 'application/json' }).end('{"id":"test-message"}');
  }));
  const receiverUrl = await listen(t, createWebhookServer(config, async (url, options) => {
    assert.equal(url, 'https://webexapis.com/v1/messages');
    return fetch(messagesUrl, options);
  }));

  function flowError() {
    // The envelope and data fields follow Cisco's Contact Center event reference.
    return {
      comciscoorgid: config.orgId,
      comciscotimestamp: String(Date.now()),
      datacontenttype: 'application/json',
      id: randomUUID(),
      source: `/com/cisco/wxcc/${config.subscriptionId}`,
      specversion: '1.0',
      type: 'flow:error',
      data: {
        interactionId,
        flowId: config.flowId,
        flowVersionId,
        tagName: 'Dev',
        activityName: 'GetQueueInfo',
        status: 'error',
        statusDescription: 'INSUFFICIENT_DATA',
        debugUrl,
      },
    };
  }

  function send(event, { body = JSON.stringify(event, null, 2), headers = {} } = {}) {
    const signedBody = JSON.stringify(event, null, 2);
    return fetch(`${receiverUrl}/webhooks/wxcc`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-webexcc-signature': createHmac('sha256', config.secret).update(signedBody).digest('hex'),
        'x-webexcc-timestamp': event.comciscotimestamp,
        'x-webexcc-webhook-version': 'flow:1.0.0',
        ...headers,
      },
      body,
    });
  }

  const event = flowError();
  const duplicateResponses = await Promise.all([send(event), send(event)]);
  assert.deepEqual(duplicateResponses.map((res) => res.status), [204, 204]);
  assert.equal((await send(event)).status, 204);
  assert.equal(messages.length, 1);
  const [message] = messages;
  assert.equal(message.method, 'POST');
  assert.equal(message.authorization, 'Bearer test-bot-token');
  assert.equal(message.body.roomId, config.roomId);
  const [attachment] = message.body.attachments;
  assert.equal(attachment.contentType, 'application/vnd.microsoft.card.adaptive');
  assert.equal(attachment.content.actions[0].url, debugUrl);
  assert.deepEqual(attachment.content.body[1].facts.find((fact) => fact.title === 'Error'),
    { title: 'Error', value: 'INSUFFICIENT_DATA' });

  assert.equal((await send(flowError(), { body: '{}' })).status, 403);
  assert.equal((await send(flowError(), { headers: { 'x-webexcc-signature': '' } })).status, 403);
  assert.equal((await send(flowError(), { headers: { 'x-webexcc-webhook-version': 'agent:1.0.0' } })).status, 403);
  assert.equal((await send(flowError(), { headers: { 'x-webexcc-timestamp': '123' } })).status, 403);
  assert.equal((await send({ ...flowError(), comciscotimestamp: '123' })).status, 403);
  assert.equal((await send({ ...flowError(), comciscoorgid: 'different-org' })).status, 403);
  assert.equal((await send({ ...flowError(), source: '/com/cisco/wxcc/different-subscription' })).status, 403);
  assert.equal((await send({ ...flowError(), type: 'other:event' })).status, 204);
  const filtered = flowError();
  filtered.data.flowId = 'different-flow';
  assert.equal((await send(filtered)).status, 204);
  assert.equal(messages.length, 1);

  const retry = flowError();
  delete retry.data.debugUrl;
  messagesStatus = 500;
  assert.equal((await send(retry)).status, 503);
  messagesStatus = 200;
  assert.equal((await send(retry)).status, 204);
  assert.equal(messages.length, 3);
  assert.equal(messages[2].body.attachments[0].content.actions, undefined);
});
