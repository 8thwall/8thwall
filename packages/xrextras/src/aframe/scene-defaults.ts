import {isXrScene} from './xr-scene'

// XRExtras components that show their own loading screen.
const LOADING_COMPONENTS = ['xrextras-loading', 'xrextras-start-flow']

const hasXrExtrasLoading = (scene: Element): boolean => (
  LOADING_COMPONENTS.some(name => scene.hasAttribute(name))
)

// A-Frame scene UI that conflicts with 8th Wall, disabled on the scenes where it conflicts. A value
// set on the scene is kept. Other scenes keep A-Frame's defaults.
const DISABLED_UI: Array<{name: string, conflicts: (scene: Element) => boolean}> = [
  // Renders its own loop on the scene canvas while XRExtras shows its loading screen.
  {name: 'loading-screen', conflicts: hasXrExtrasLoading},
  // Its enter VR/AR buttons would start a WebXR session outside of the 8th Wall Engine, which
  // starts headset sessions itself and shows its own "Enter AR/VR" button when needed.
  {name: 'xr-mode-ui', conflicts: isXrScene},
  // The 8th Wall Engine requests the motion permission itself.
  {name: 'device-orientation-permission-ui', conflicts: isXrScene},
]

// Sets `enabled: false` in the HTML attributes of the scene, before A-Frame sets it up. A-Frame
// then initializes the components with it, and reads `loading-screen` after creating the canvas.
// HTMLElement's setAttribute doesn't initialize the component.
const disableBeforeSetup = (scene: Element): void => {
  DISABLED_UI.forEach(({name, conflicts}) => {
    if (conflicts(scene) && !scene.hasAttribute(name)) {
      HTMLElement.prototype.setAttribute.call(scene, name, 'enabled: false')
    }
  })
}

// A-Frame sets up a scene in the HTML when the document becomes interactive, from a
// readystatechange listener added when the scene is connected, so after this one, added when
// XRExtras is loaded in the <head>.
const disableInHtmlScenes = (): void => {
  if (document.readyState !== 'loading') {
    return
  }
  const onReadyStateChange = () => {
    if (document.readyState === 'loading') {
      return
    }
    document.removeEventListener('readystatechange', onReadyStateChange)
    document.querySelectorAll('a-scene').forEach(disableBeforeSetup)
  }
  document.addEventListener('readystatechange', onReadyStateChange)
}

// A scene added later is set up as soon as it is connected. A-Frame has already initialized
// xr-mode-ui and device-orientation-permission-ui then, so disable them when it emits
// `render-target-loaded` (bubbling), after creating the canvas and before reading loading-screen.
// xr-mode-ui removes its buttons when disabled. device-orientation-permission-ui has already
// requested the permission on iOS: its dialog can still show, unless the scene sets
// `device-orientation-permission-ui="enabled: false"` itself.
const disableInLaterScenes = (): void => {
  document.addEventListener('render-target-loaded', (event) => {
    const scene = event.target as any
    if (!scene || !scene.isScene) {
      return
    }
    DISABLED_UI.forEach(({name, conflicts}) => {
      if (!conflicts(scene)) {
        return
      }
      const value = HTMLElement.prototype.getAttribute.call(scene, name)
      if (value === null) {
        HTMLElement.prototype.setAttribute.call(scene, name, 'enabled: false')
      } else if (value === '' && scene.components[name]) {
        // Added by A-Frame without a value.
        scene.setAttribute(name, 'enabled', false)
      }
    })
  })
}

// Disables A-Frame's enter VR/AR buttons and motion permission dialog on 8th Wall scenes, and its
// loading screen on scenes with XRExtras' loading screen. XRExtras needs to be loaded before the
// scene is added to the page, for example in the <head>.
const applySceneDefaults = (): void => {
  disableInHtmlScenes()
  disableInLaterScenes()
}

export {
  applySceneDefaults,
}
