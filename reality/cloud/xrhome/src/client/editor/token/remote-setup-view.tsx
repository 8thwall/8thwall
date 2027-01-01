import React from 'react'
import {createUseStyles} from 'react-jss'
import {Trans, useTranslation} from 'react-i18next'
import {useQuery, useQueryClient} from '@tanstack/react-query'

import {SpaceBetween} from '../../ui/layout/space-between'
import CopyableLine from '../../widgets/copyable-line'
import {useLocalBuildUrl, useMaybeLocalSyncContext} from '../../studio/local-sync-context'
import {requestQuickTunnel, extractApiError} from '../../studio/local-sync-api'
import type {QuickTunnelStatus} from '../../../shared/desktop/local-sync-types'
import {PrimaryButton} from '../../ui/components/primary-button'
import {SecondaryButton} from '../../ui/components/secondary-button'
import {Loader} from '../../ui/components/loader'
import {gray5} from '../../static/styles/settings'
import {BasicQrCode} from '../../widgets/basic-qr-code'
import {hexColorWithAlpha} from '../../../shared/colors'
import {combine} from '../../common/styles'
import {Icon} from '../../ui/components/icon'
import {StandardRadioButton} from '../../ui/components/standard-radio-group'
import {StandardTextField} from '../../ui/components/standard-text-field'
import {Tooltip} from '../../ui/components/tooltip'
import {StandardLink} from '../../ui/components/standard-link'

const useStyles = createUseStyles({
  remoteSetupView: {
    'position': 'relative',
    'display': 'grid',
    'gridTemplateColumns': '20rem 20rem',
    'gap': '1rem',
  },
  leftColumn: {
    'marginLeft': '1rem',
    'marginTop': '1rem',
    'marginBottom': '1rem',
    'display': 'flex',
    'flexDirection': 'column',
    'gap': '1rem',
    'justifyContent': 'flex-end',
  },
  rightColumn: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  qrImg: {
    display: 'block',
    margin: '2rem auto',
    width: '163px',
    height: '163px',
  },
  qrPlaceholder: {
    opacity: 0.5,
    filter: 'blur(6px)',
  },
  qrOverlayLink: {
    'cursor': 'pointer',
    'backgroundColor': hexColorWithAlpha(gray5, 0.3),
    'display': 'flex',
    'justifyContent': 'center',
    'alignItems': 'center',
    'transition': 'opacity 0.3s, background 0.3s',
    'padding': '0.25rem 0',
    '&:hover, &:focus-visible': {
      'backgroundColor': hexColorWithAlpha(gray5, 0.5),
      'opacity': 1,
    },
  },
})

const extractValidUrl = (url: string) => {
  if (!url) {
    return null
  }

  try {
    return new URL(url).href
  } catch {
    try {
      return new URL(`https://${url}`).href
    } catch {
      // Ignore
    }
  }

  return null
}

const useRemoteProxyUrl = () => {
  const [remoteProxyUrl, _setRemoteProxyUrl] = React.useState(() => (
    localStorage.getItem('remote-proxy-url') || ''
  ))

  const setRemoteProxyUrl = (newValue: string) => {
    localStorage.setItem('remote-proxy-url', newValue)
    _setRemoteProxyUrl(newValue)
  }

  return [remoteProxyUrl, setRemoteProxyUrl] as const
}

const useQrCodeMode = (cloudflareAvailable: boolean) => {
  const [qrCodeMode, _setQrCodeMode] = React.useState(() => (
    localStorage.getItem('qr-code-mode') || 'proxy'
  ))

  const setQrCodeMode = (newValue: string) => {
    localStorage.setItem('qr-code-mode', newValue)
    _setQrCodeMode(newValue)
  }

  return [
    qrCodeMode === 'cloudflare' && !cloudflareAvailable ? 'proxy' : qrCodeMode,
    setQrCodeMode,
  ] as const
}

const useQuickTunnel = (appKey?: string, remoteDeviceUrl?: string) => {
  const queryClient = useQueryClient()
  const [busy, setBusy] = React.useState(false)
  const [requestError, setRequestError] = React.useState('')
  const actionPending = React.useRef(false)
  const queryKey = ['quick-tunnel', appKey, remoteDeviceUrl]
  const {data, isError} = useQuery<QuickTunnelStatus>({
    queryKey,
    queryFn: () => (
      appKey
        ? requestQuickTunnel(appKey)
        : Promise.resolve({state: 'idle'})
    ),
    enabled: !!appKey && !busy,
    refetchInterval: 1000,
    gcTime: 0,
    retry: false,
  })
  const status: QuickTunnelStatus = !isError && data ? data : {state: 'idle'}

  const change = async (method: 'POST' | 'DELETE') => {
    if (!appKey || actionPending.current) {
      return false
    }
    actionPending.current = true
    setBusy(true)
    setRequestError('')
    try {
      await queryClient.cancelQueries({queryKey, exact: true})
      queryClient.setQueryData(queryKey, await requestQuickTunnel(appKey, method))
      return true
    } catch (error) {
      setRequestError(await extractApiError(error as Error))
      return false
    } finally {
      setBusy(false)
      actionPending.current = false
    }
  }

  return {status, busy, requestError, change}
}

const RemoteSetupViewContent: React.FC<{
  appKey?: string
  remoteDeviceUrl?: string
}> = ({appKey, remoteDeviceUrl}) => {
  const classes = useStyles()
  const {t} = useTranslation('cloud-editor-pages')

  const port = remoteDeviceUrl && new URL(remoteDeviceUrl).port

  const [remoteProxyUrl, setRemoteProxyUrl] = useRemoteProxyUrl()
  const cloudflareAvailable = Build8.PLATFORM_TARGET === 'desktop' && !!appKey
  const [qrCodeMode, setQrCodeMode] = useQrCodeMode(cloudflareAvailable)
  const {status, busy, requestError, change} = useQuickTunnel(
    cloudflareAvailable ? appKey : undefined, remoteDeviceUrl
  )
  const tunnelActive = status.state === 'starting' || status.state === 'running'
  const selectMode = async (mode: string) => {
    if (qrCodeMode === 'cloudflare' && mode !== 'cloudflare') {
      if (!await change('DELETE')) {
        return
      }
    }
    setQrCodeMode(mode)
  }

  let currentUrl: string | null | undefined
  if (qrCodeMode === 'ip') {
    currentUrl = remoteDeviceUrl
  } else if (qrCodeMode === 'cloudflare') {
    currentUrl = status.state === 'running' ? status.url : null
  } else {
    currentUrl = extractValidUrl(remoteProxyUrl)
  }

  if (!port) {
    return <Loader>{t('remote_setup_view.initializing_server')}</Loader>
  }

  return (
    <div className={classes.remoteSetupView}>
      <div className={classes.leftColumn}>

        {qrCodeMode === 'proxy' &&
          <>
            <div>
              <Trans
                ns='cloud-editor-pages'
                i18nKey='remote_setup_view.recommend_ngrok'
                components={{
                  ngrokLink: <StandardLink newTab href='https://ngrok.com/download/' />,
                }}
              />
            </div>
            <CopyableLine
              // eslint-disable-next-line local-rules/hardcoded-copy
              text={`ngrok http ${port}`}
            />
            <div>
              {t('remote_setup_view.enter_url')}
            </div>
            {qrCodeMode === 'proxy' && <StandardTextField
              label={t('remote_setup_view.label.proxy_url')}
              value={remoteProxyUrl}
              height='small'
              placeholder='proxy-url.ngrok-example.dev'
              onChange={e => setRemoteProxyUrl(e.target.value)}
            />}
          </>}

        {qrCodeMode === 'cloudflare' && cloudflareAvailable &&
          <>
            <div>{t('remote_setup_view.cloudflare.warning')}</div>
            {status.state === 'starting' &&
              <div role='status'>{t('remote_setup_view.cloudflare.starting')}</div>}
            {status.state === 'running' &&
              <CopyableLine text={status.url} />}
            {(requestError || status.state === 'error') &&
              <div role='alert'>
                {requestError || (status.state === 'error' && status.message)}
              </div>}
            {tunnelActive &&
              <SecondaryButton disabled={busy} onClick={() => change('DELETE')}>
                {t('remote_setup_view.cloudflare.stop')}
              </SecondaryButton>}
            {!tunnelActive &&
              <PrimaryButton disabled={busy} onClick={() => change('POST')}>
                {t('remote_setup_view.cloudflare.start')}
              </PrimaryButton>}
          </>}

        {cloudflareAvailable &&
          <StandardRadioButton
            label={t('remote_setup_view.option.cloudflare')}
            checked={qrCodeMode === 'cloudflare'}
            disabled={busy}
            onChange={() => selectMode('cloudflare')}
          />}

        <StandardRadioButton
          label={t('remote_setup_view.option.proxy_server')}
          checked={qrCodeMode === 'proxy'}
          disabled={busy}
          onChange={() => selectMode('proxy')}
        />

        <StandardRadioButton
          label={(
            <SpaceBetween narrow>
              {t('remote_setup_view.option.direct_ip')}
              <Tooltip
                zIndex={2000}
                content={t('remote_setup_view.warning.direct_ip')}
              >
                <Icon stroke='warning' color='darkMango' />
              </Tooltip>
            </SpaceBetween>
          )}
          checked={qrCodeMode === 'ip'}
          disabled={busy}
          onChange={() => selectMode('ip')}
        />
      </div>
      <div className={classes.rightColumn}>

        {currentUrl
          ? (
            <a
              href={currentUrl}
              className={combine('style-reset', classes.qrOverlayLink)}
              target='_blank'
              rel='noreferrer'
            >
              <Trans
                ns='cloud-editor-pages'
                i18nKey='editor_page.dev_qr_code_popup.open_in_new_tab_2'
                components={{
                  icon: <Icon stroke='external' inline />,
                }}
              />
            </a>)
          : <span />}

        {currentUrl
          ? <BasicQrCode
              url={currentUrl}
              ecl='l'
              margin={0}
              className={classes.qrImg}
          />
          : <BasicQrCode
              url='not-a-real-qr-code'
              ecl='l'
              margin={0}
              className={combine(classes.qrImg, classes.qrPlaceholder)}
          />
        }

      </div>
    </div>
  )
}

// Remount the view if the project or its running server changes, so an old QR code
// cannot be shown for a different project while waiting for the new status.
const RemoteSetupView: React.FC = () => {
  const appKey = useMaybeLocalSyncContext()?.appKey
  const remoteDeviceUrl = useLocalBuildUrl('remote-device')
  return (
    <RemoteSetupViewContent
      key={`${appKey}:${remoteDeviceUrl}`}
      appKey={appKey}
      remoteDeviceUrl={remoteDeviceUrl}
    />
  )
}

export {
  RemoteSetupView,
}
