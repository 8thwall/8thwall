// Picks the back wide camera from a phone's video devices, for iOS >= 16.4, where the engine opens
// a camera by its device id.

const facingModesOf = (device: MediaDeviceInfo): string[] => {
  // Where the browser supports it, this tells a device's facing mode without opening it.
  const {facingMode} = (device as InputDeviceInfo).getCapabilities?.() || {}
  return facingMode || []
}

// An iPhone lists each back camera and each group of them as a device: "Back Camera", which is the
// wide camera alone, "Back Triple Camera", "Back Ultra Wide Camera" and so on. The groups switch
// lenses by themselves, which changes the field of view under the intrinsics we track with, so we
// want the wide camera.
//
// Safari reports the labels in the phone's language, so "Back Camera" only matches on a phone in
// English. In any language, the other back cameras add words to the wide camera's label, so among
// the back cameras the wide one has the shortest label.
const pickBackCamera = (videoDevices: MediaDeviceInfo[]): string | undefined => {
  const englishBackCamera = videoDevices.find(d => d.label === 'Back Camera')
  if (englishBackCamera) {
    return englishBackCamera.deviceId
  }

  // Where Safari doesn't tell the facing mode, the first device is the front camera.
  const environmentDevices = videoDevices.filter(d => facingModesOf(d).includes('environment'))
  const backDevices = environmentDevices.length ? environmentDevices : videoDevices.slice(1)

  return backDevices.reduce<MediaDeviceInfo | undefined>((best, device) => (
    !best || device.label.length < best.label.length ? device : best
  ), undefined)?.deviceId
}

export {
  pickBackCamera,
}
