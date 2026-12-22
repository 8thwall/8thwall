// @package(npm-ecs)
// @attr(externalize_npm = 1)

import {describe, it, assert} from '@repo/bzl/js/chai-js'

import {pickBackCamera} from './back-camera'

const device = (label: string, facingMode?: string) => ({
  deviceId: `id:${label}`,
  kind: 'videoinput',
  label,
  ...(facingMode ? {getCapabilities: () => ({facingMode: [facingMode]})} : {}),
}) as any as MediaDeviceInfo

describe('pickBackCamera', () => {
  it('picks "Back Camera" on a phone in English', () => {
    assert.equal(pickBackCamera([
      device('Front Camera'),
      device('Back Triple Camera'),
      device('Back Dual Wide Camera'),
      device('Back Ultra Wide Camera'),
      device('Back Camera'),
      device('Back Telephoto Camera'),
    ]), 'id:Back Camera')
  })

  it('picks the wide camera on a phone in another language', () => {
    assert.equal(pickBackCamera([
      device('C\u00e1mara frontal', 'user'),
      device('C\u00e1mara trasera triple', 'environment'),
      device('C\u00e1mara trasera dual con gran angular', 'environment'),
      device('C\u00e1mara trasera', 'environment'),
      device('C\u00e1mara trasera ultra gran angular', 'environment'),
    ]), 'id:C\u00e1mara trasera')
  })

  it('never picks a front camera with a shorter label', () => {
    assert.equal(pickBackCamera([
      device('Front', 'user'),
      device('R\u00fcckseitige Dual-Kamera', 'environment'),
      device('R\u00fcckseitige Kamera', 'environment'),
    ]), 'id:R\u00fcckseitige Kamera')
  })

  it('takes the first device for the front camera without facing modes', () => {
    assert.equal(pickBackCamera([
      device('Front'),
      device('Kamera tylna potr\u00f3jna'),
      device('Kamera tylna'),
    ]), 'id:Kamera tylna')
  })

  it('picks the second device without labels', () => {
    const unlabelled = ['a', 'b', 'c'].map(deviceId => (
      {deviceId, kind: 'videoinput', label: ''} as any as MediaDeviceInfo
    ))
    assert.equal(pickBackCamera(unlabelled), 'b')
  })

  it('picks nothing when there is no back camera', () => {
    assert.isUndefined(pickBackCamera([]))
    assert.isUndefined(pickBackCamera([device('Front Camera')]))
  })
})
