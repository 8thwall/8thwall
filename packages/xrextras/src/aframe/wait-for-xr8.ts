import {getXrEntities, isXrScene} from './xr-scene'

declare const AFRAME: any

// Delays the start of an A-Frame scene until the 8th Wall engine (XR8) has loaded.
//
// xr.js is usually loaded asynchronously. When it loads, it registers its A-Frame components
// (xrweb, xrface, xrlayers, xrconfig, ...) on window.AFRAME by itself. A-Frame initializes the
// components of the scene when the scene loads, and the scene only loads after all its child nodes
// have loaded. The <xrextras-wait-for-xr8> node emits `loaded` only once XR8 is available, so as a
// child of <a-scene> it guarantees that the XR components are registered before the scene
// initializes its components and starts rendering.
//
// Entities of the scene are initialized before the scene, when their own children have loaded. An
// entity with an engine component (xrlayerscene) gets the node as a child too, so it initializes
// once XR8 is available: before that, the component may not be registered yet (xrconfig re-adds
// it later) or may be registered while window.XR8 isn't set yet.
//
// The xrextras-wait-for-xr8 system adds this node automatically to a scene that uses xrweb,
// xrface, xrlayers or xrconfig, and to its entities that use xrlayerscene, so a scene works with
// stock A-Frame without changes. A-Frame initializes the scene systems before the entities of the
// scene are connected, both for a scene in the HTML and for a scene added later. The node can also
// be added explicitly in the HTML:
//
//   <a-scene xrweb>
//     <xrextras-wait-for-xr8></xrextras-wait-for-xr8>
//     ...
//   </a-scene>

const WAIT_FOR_XR8_TAG = 'xrextras-wait-for-xr8'

const defineWaitForXr8Element = (): boolean => {
  if (customElements.get(WAIT_FOR_XR8_TAG)) {
    return true
  }

  // A-Frame nodes are classes that can be extended (requires A-Frame 1.8 or later).
  const {ANode} = AFRAME
  if (typeof ANode !== 'function' || !(ANode.prototype instanceof HTMLElement)) {
    return false
  }

  class WaitForXr8 extends ANode {
    doConnectedCallback(): void {
      super.doConnectedCallback()
      const onxrloaded = () => this.load()
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions
      window.XR8 ? onxrloaded() : window.addEventListener('xrloaded', onxrloaded, {once: true})
    }
  }

  customElements.define(WAIT_FOR_XR8_TAG, WaitForXr8 as unknown as CustomElementConstructor)
  return true
}

// Delays the load of el until XR8 has loaded, unless a node already does it: a node anywhere in el
// delays it, since el waits for its children to load, which wait for theirs.
const addWaitForXr8 = (el: Element): void => {
  if (el.querySelector(WAIT_FOR_XR8_TAG)) {
    return
  }
  el.appendChild(document.createElement(WAIT_FOR_XR8_TAG))
}

const waitForXr8System = () => ({
  init(this: {el: Element}) {
    const scene = this.el
    if (window.XR8) {
      return
    }

    if (!isXrScene(scene)) {
      return
    }

    // The entities first: their nodes also delay the scene start.
    getXrEntities(scene).forEach(addWaitForXr8)
    addWaitForXr8(scene)
  },
})

const registerWaitForXr8 = (): void => {
  if (!defineWaitForXr8Element()) {
    return
  }
  AFRAME.registerSystem(WAIT_FOR_XR8_TAG, waitForXr8System())
}

export {
  registerWaitForXr8,
}
