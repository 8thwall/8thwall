// Components that make an <a-scene> an 8th Wall scene.
const XR_SCENE_COMPONENTS = ['xrweb', 'xrface', 'xrlayers', 'xrconfig']

// 8th Wall Engine components used on entities inside the scene.
const XR_ENTITY_COMPONENTS = ['xrlayerscene']

const isXrScene = (scene: Element): boolean => (
  XR_SCENE_COMPONENTS.some(name => scene.hasAttribute(name))
)

// Entities of the scene that use 8th Wall Engine components.
const getXrEntities = (scene: Element): Element[] => Array.from(
  scene.querySelectorAll(XR_ENTITY_COMPONENTS.map(name => `[${name}]`).join(','))
)

export {
  isXrScene,
  getXrEntities,
}
