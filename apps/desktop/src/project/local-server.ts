import path from 'path'
import {app} from 'electron'
import {fetch, Agent} from 'undici'
import getPort, {portNumbers, clearLockedPorts} from 'get-port'

import {guessIp} from '@repo/c8/cli/ip'

import {
  MILLISECONDS_PER_SECOND, MILLISECONDS_PER_MINUTE,
} from '@repo/reality/cloud/xrhome/src/shared/time-utils'
import {runServeCommand, runInstallCommand} from './run-commands'
import {dispatchSystemLog, forwardProcessOutput} from '../system-log/listeners'
import {createCloudflareTunnel} from './cloudflare-tunnel'
import {startLocalProxy} from './local-proxy'
import {createDev8WebSocketServer} from '../dev8-socket/dev8-socket-server'

interface LocalServer {
  quickTunnel: ReturnType<typeof createCloudflareTunnel>
  stop: () => Promise<void>
  checkRunning: () => Promise<boolean>
  waitForServerReady: () => Promise<boolean>
  getLocalBuildUrl: () => Promise<string>
  getLocalBuildRemoteUrl: () => Promise<string>
}

const DEV_SERVER_POLLING_INTERVAL = 0.5 * MILLISECONDS_PER_SECOND
const DEV_SERVER_POLLING_TIMEOUT = 2 * MILLISECONDS_PER_MINUTE

const LOCAL_BUILD_URL_BASE = 'http://localhost:'

const createLocalServer = async (
  appKey: string,
  savePath: string
): Promise<LocalServer> => {
  dispatchSystemLog({appKey, type: 'log', text: 'Installing packages'})
  try {
    await runInstallCommand(appKey, savePath)
  } catch (err: any) {
    throw Object.assign(err, {reason: 'npm-install'})
  }
  const [primaryPort, buildPort, dev8SocketPort] = await Promise.all([
    getPort({port: portNumbers(58000, 58999)}),
    getPort({port: portNumbers(59000, 59999)}),
    getPort({port: portNumbers(60000, 60999)}),
  ])
  dispatchSystemLog({appKey, type: 'log', text: 'Starting build server'})
  const webpackDevServer = runServeCommand(savePath, buildPort)
  const dev8Socket = createDev8WebSocketServer(appKey, dev8SocketPort)
  forwardProcessOutput(appKey, webpackDevServer.nodeChildProcess)
  const proxy = startLocalProxy({primaryPort, buildPort, dev8SocketPort})
  const quickTunnel = createCloudflareTunnel(
    primaryPort, path.join(app.getPath('userData'), 'cloudflared')
  )

  const localServerCheck = async () => {
    try {
      const res = await fetch(`${LOCAL_BUILD_URL_BASE}${primaryPort}`, {
        signal: AbortSignal.timeout(1000),
        dispatcher: new Agent({
          bodyTimeout: 1000,
        }),
      })
      return res.status === 200
    } catch {
      return false
    }
  }

  const waitForServerReady = async () => {
    const end = performance.now() + DEV_SERVER_POLLING_TIMEOUT
    /* eslint-disable no-await-in-loop */
    while (performance.now() < end) {
      if (!webpackDevServer.isRunning()) {
        return false
      }
      if (await localServerCheck()) {
        return true
      }
      await new Promise(r => setTimeout(r, DEV_SERVER_POLLING_INTERVAL))
    }
    return false
  }

  const handleStop = async () => {
    await quickTunnel.stop()
    proxy.stop()
    dev8Socket.close()
    if (webpackDevServer) {
      await webpackDevServer.kill()
    }
    clearLockedPorts()
  }

  const handleGetLocalBuildUrl = async (): Promise<string> => {
    try {
      const isRunning = await localServerCheck()
      return isRunning ? `${LOCAL_BUILD_URL_BASE}${primaryPort}` : ''
    } catch {
      return ''
    }
  }

  // We don't check that webpack is running. User should call checkRunning() if needed.
  // This should return a URL string (includes the schema)
  const handleGetLocalBuildRemoteUrl = async (): Promise<string> => {
    if (!primaryPort) {
      return ''
    }

    return `http://${guessIp()}:${primaryPort}`
  }

  return {
    quickTunnel,
    stop: handleStop,
    checkRunning: localServerCheck,
    waitForServerReady,
    getLocalBuildUrl: handleGetLocalBuildUrl,
    getLocalBuildRemoteUrl: handleGetLocalBuildRemoteUrl,
  }
}

export {
  createLocalServer,
}

export type {

  LocalServer,
}
