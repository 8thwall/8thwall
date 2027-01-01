import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {setTimeout as delay} from 'node:timers/promises'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import {
  createCloudflareTunnel, ensureCloudflared, getQuickTunnelUrl,
// eslint-disable-next-line import/extensions -- Node's native TS loader needs an extension
} from '../src/project/cloudflare-tunnel.ts'

const waitFor = async (predicate) => {
  const deadline = Date.now() + 2000
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error('Timed out waiting for tunnel status')
    }
    // eslint-disable-next-line no-await-in-loop
    await delay(5)
  }
}

const fakeChild = () => {
  const child = new EventEmitter()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.kills = 0
  child.kill = () => {
    child.kills++
    child.emit('close')
    return true
  }
  return child
}

test('only accepts the assigned HTTPS Quick Tunnel URL', () => {
  assert.equal(getQuickTunnelUrl('https://foo-bar.trycloudflare.com  |'), 'https://foo-bar.trycloudflare.com')
  assert.equal(getQuickTunnelUrl('https://foo.trycloudflare.com.evil.example/'), undefined)
  assert.equal(getQuickTunnelUrl('http://foo.trycloudflare.com '), undefined)
  assert.equal(getQuickTunnelUrl('https://example.com '), undefined)
})

test('waits for HTTPS preview before publishing URL and stops the child', async () => {
  let ready = false
  let starts = 0
  const child = fakeChild()
  const binaryPath = path.resolve('managed', 'cloudflared')
  const tunnel = createCloudflareTunnel(58000, '/ignored', {
    install: async () => binaryPath,
    launch: (binary, args) => {
      starts++
      assert.equal(binary, binaryPath)
      assert.deepEqual(args, [
        'tunnel', '--config', path.resolve('managed', 'quick-tunnel.yml'),
        '--no-autoupdate', '--url', 'http://127.0.0.1:58000',
      ])
      return child
    },
    probe: async () => ready,
    interval: 5,
  })
  try {
    assert.deepEqual(tunnel.start(), {state: 'starting'})
    tunnel.start()
    await waitFor(() => starts === 1)
    child.stderr.write('INF | https://preview.trycloud')
    child.stderr.write('flare.com |\n')
    await delay(30)
    assert.deepEqual(tunnel.getStatus(), {state: 'starting'})
    ready = true
    await waitFor(() => tunnel.getStatus().state === 'running')
    assert.deepEqual(tunnel.getStatus(), {state: 'running', url: 'https://preview.trycloudflare.com'})
    assert.equal(starts, 1)
  } finally {
    await tunnel.stop()
  }
  assert.deepEqual(tunnel.getStatus(), {state: 'idle'})
  assert.equal(child.kills, 1)
})

test('cancellation during installation cannot start an orphan process', async () => {
  let launched = false
  let complete
  const install = new Promise((resolve) => { complete = resolve })
  const tunnel = createCloudflareTunnel(58001, '/ignored', {
    install: () => install,
    launch: () => {
      launched = true
      return fakeChild()
    },
  })
  tunnel.start()
  const stopping = tunnel.stop()
  complete('/managed/cloudflared')
  await stopping
  assert.equal(launched, false)
  assert.deepEqual(tunnel.getStatus(), {state: 'idle'})
})

test('timeout and child exit remove stale URLs and allow retry', async () => {
  const children = []
  const tunnel = createCloudflareTunnel(58002, '/ignored', {
    install: async () => '/managed/cloudflared',
    launch: () => {
      const child = fakeChild()
      children.push(child)
      return child
    },
    probe: async () => false,
    timeout: 30,
    interval: 5,
  })
  tunnel.start()
  await waitFor(() => tunnel.getStatus().state === 'error')
  assert.match(tunnel.getStatus().message, /reachable/)
  await tunnel.stop()
  assert.equal(children[0].kills, 1)
  tunnel.start()
  await waitFor(() => children.length === 2)
  children[1].emit('close')
  await waitFor(() => tunnel.getStatus().state === 'error')
  assert.match(tunnel.getStatus().message, /exited/)
  await tunnel.stop()
})

test('unexpected exit after readiness clears the public URL', async () => {
  const child = fakeChild()
  let launched = false
  const tunnel = createCloudflareTunnel(58003, '/ignored', {
    install: async () => '/managed/cloudflared',
    launch: () => {
      launched = true
      return child
    },
    probe: async () => true,
    interval: 5,
  })
  tunnel.start()
  await waitFor(() => launched)
  child.stdout.write('https://preview.trycloudflare.com\n')
  await waitFor(() => tunnel.getStatus().state === 'running')
  child.emit('close')
  await waitFor(() => tunnel.getStatus().state === 'error')
  assert.equal(tunnel.getStatus().url, undefined)
  await tunnel.stop()
})

test('a corrupted download is rejected before it is installed', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), '8thwall-tunnel-test-'))
  t.mock.method(global, 'fetch', async () => new Response('not a cloudflared binary'))
  try {
    await assert.rejects(
      ensureCloudflared(directory, new AbortController().signal),
      /checksum did not match/
    )
    const version = (await fs.readdir(directory))[0]
    assert.deepEqual(await fs.readdir(path.join(directory, version)), [])
  } finally {
    await fs.rm(directory, {recursive: true, force: true})
  }
})
