import {spawn, execFile} from 'child_process'
import type {ChildProcess} from 'child_process'
import {createHash} from 'crypto'
import fs from 'fs/promises'
import path from 'path'
import {setTimeout as delay} from 'timers/promises'
import {promisify} from 'util'

import type {QuickTunnelStatus} from '@repo/reality/shared/desktop/local-sync-types'

// Official release assets and their SHA-256 digests. Pin both together on updates.
const RELEASE = '2026.12.2'
const ASSETS: Record<string, [string, string]> = {
  'linux-x64': [
    'cloudflared-linux-amd64',
    '758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2',
  ],
  'linux-arm64': [
    'cloudflared-linux-arm64',
    '4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947',
  ],
  'darwin-x64': [
    'cloudflared-darwin-amd64.tgz',
    'f64432dc7b116f78f70853900cc2bb2fd8bc2d9b38acd704b23dcdce2cacfa97',
  ],
  'darwin-arm64': [
    'cloudflared-darwin-arm64.tgz',
    '9a01239dc2fbdb1af4b7ea7230db612069ae2e6a2ca4466ee70e18b04b7156e3',
  ],
  'win32-x64': [
    'cloudflared-windows-amd64.exe',
    '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264',
  ],
}

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

const ensureCloudflared = async (directory: string, signal: AbortSignal): Promise<string> => {
  const asset = ASSETS[`${process.platform}-${process.arch}`]
  if (!asset) {
    throw new Error('Cloudflare Quick Tunnels are not supported on this platform.')
  }
  const [name, digest] = asset
  const versionDirectory = path.join(directory, RELEASE)
  await fs.mkdir(versionDirectory, {recursive: true, mode: 0o700})
  const assetPath = path.join(versionDirectory, name)
  let existing: Buffer | undefined
  try {
    existing = await fs.readFile(assetPath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error
    }
  }
  if (!existing || sha256(existing) !== digest) {
    const response = await fetch(
      `https://github.com/cloudflare/cloudflared/releases/download/${RELEASE}/${name}`,
      {signal: AbortSignal.any([signal, AbortSignal.timeout(600000)])}
    )
    if (!response.ok) {
      throw new Error(`Cloudflare download failed (${response.status}).`)
    }
    const contents = Buffer.from(await response.arrayBuffer())
    if (sha256(contents) !== digest) {
      throw new Error('Cloudflare download checksum did not match. Try again.')
    }
    const temp = await fs.mkdtemp(path.join(versionDirectory, 'download-'))
    try {
      const pending = path.join(temp, name)
      await fs.writeFile(pending, contents, {mode: 0o700})
      signal.throwIfAborted()
      await fs.rename(pending, assetPath)
    } finally {
      await fs.rm(temp, {recursive: true, force: true})
    }
  }
  signal.throwIfAborted()
  // Never use or change a developer's existing named-tunnel configuration.
  await fs.writeFile(path.join(versionDirectory, 'quick-tunnel.yml'), '{}\n', {mode: 0o600})
  if (!name.endsWith('.tgz')) {
    if (process.platform !== 'win32') {
      await fs.chmod(assetPath, 0o700)
    }
    return assetPath
  }
  // Only unpack the executable from the checksum-verified official macOS archive.
  const temp = await fs.mkdtemp(path.join(versionDirectory, 'extract-'))
  const executable = path.join(versionDirectory, 'cloudflared')
  try {
    await promisify(execFile)('tar', ['-xzf', assetPath, '-C', temp, 'cloudflared'], {signal})
    await fs.chmod(path.join(temp, 'cloudflared'), 0o700)
    signal.throwIfAborted()
    await fs.rename(path.join(temp, 'cloudflared'), executable)
    return executable
  } finally {
    await fs.rm(temp, {recursive: true, force: true})
  }
}

const getQuickTunnelUrl = (output: string) => (
  output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s|$)/)?.[0]
)

const startCloudflared = (binary: string, args: string[]): ChildProcess => {
  const env = Object.fromEntries(Object.entries(process.env).filter(
    ([key]) => !/^(TUNNEL_|CLOUDFLARED_)/i.test(key)
  ))
  return spawn(binary, args, {stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env})
}

const checkPublicPreview = async (url: string, signal: AbortSignal) => {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      redirect: 'manual',
    })
    await res.body?.cancel()
    return res.ok
  } catch {
    return false
  }
}

type Options = {
  install?: typeof ensureCloudflared
  launch?: typeof startCloudflared
  probe?: typeof checkPublicPreview
  timeout?: number
  interval?: number
}

// A Quick Tunnel belongs to a single running local project server. It cannot accept
// an arbitrary URL from the renderer and it does not run until the user chooses Start.
const createCloudflareTunnel = (port: number, directory: string, options: Options = {}) => {
  const {
    install = ensureCloudflared,
    launch = startCloudflared,
    probe = checkPublicPreview,
    timeout = 300000,
    interval = 1000,
  } = options
  let status: QuickTunnelStatus = {state: 'idle'}
  let controller: AbortController | undefined
  let job: Promise<void> | undefined

  const run = async (signal: AbortSignal) => {
    let child: ChildProcess | undefined
    let closed: Promise<void> | undefined
    let exited = false
    let failure: string | undefined
    let errorMessage: string | undefined
    try {
      const binary = await install(directory, signal)
      signal.throwIfAborted()
      const tunnelProcess = launch(binary, [
        'tunnel', '--config', path.join(path.dirname(binary), 'quick-tunnel.yml'),
        '--no-autoupdate', '--url', `http://127.0.0.1:${port}`,
      ])
      child = tunnelProcess
      closed = new Promise<void>((resolve) => {
        tunnelProcess.once('error', (err) => {
          failure = err.message
        })
        tunnelProcess.once('close', () => {
          exited = true
          resolve()
        })
      })
      let output = ''
      let publicUrl: string | undefined
      const handleOutput = (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-8192)
        publicUrl = publicUrl || getQuickTunnelUrl(output)
      }
      tunnelProcess.stdout?.on('data', handleOutput)
      tunnelProcess.stderr?.on('data', handleOutput)
      const deadline = Date.now() + timeout
      // Cloudflare may announce the URL well before public DNS and routing are ready.
      // Only reveal the QR after the preview actually responds over HTTPS.
      /* eslint-disable no-await-in-loop */
      while (!exited && !failure && Date.now() < deadline) {
        signal.throwIfAborted()
        if (publicUrl && await probe(publicUrl, signal)) {
          signal.throwIfAborted()
          if (!exited && !failure) {
            status = {state: 'running', url: publicUrl}
          }
          break
        }
        await delay(interval, undefined, {signal})
      }
      if (status.state !== 'running') {
        throw new Error(failure || (exited
          ? 'Cloudflare Tunnel exited before the preview was ready.'
          : 'Cloudflare Tunnel did not become reachable in time. Try again.'))
      }
      // Remain responsible for the process until either Stop or a process exit.
      while (!exited && !failure) {
        await delay(interval, undefined, {signal})
      }
      throw new Error(failure || 'Cloudflare Tunnel disconnected.')
      /* eslint-enable no-await-in-loop */
    } catch (error) {
      if (!signal.aborted) {
        errorMessage = error instanceof Error ? error.message : String(error)
      }
    } finally {
      if (child && closed && !exited) {
        child.kill()
        await Promise.race([closed, delay(5000, undefined, {ref: false})])
        if (!exited) {
          child.kill('SIGKILL')
          await closed
        }
      }
      if (errorMessage && !signal.aborted) {
        status = {state: 'error', message: errorMessage}
      }
    }
  }

  const runAndReset = async (signal: AbortSignal) => {
    try {
      await run(signal)
    } finally {
      job = undefined
      controller = undefined
    }
  }

  const start = (): QuickTunnelStatus => {
    if (!job) {
      status = {state: 'starting'}
      controller = new AbortController()
      job = runAndReset(controller.signal)
    }
    return status
  }

  const stop = async (): Promise<QuickTunnelStatus> => {
    controller?.abort()
    await job
    status = {state: 'idle'}
    return status
  }

  return {start, stop, getStatus: () => status}
}

export {
  createCloudflareTunnel,
  ensureCloudflared,
  getQuickTunnelUrl,
}
