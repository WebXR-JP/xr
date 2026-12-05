import { ForwardEventsOptions, forwardHtmlEvents } from '@pmndrs/pointer-events'
import { EventManager, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'

export function PointerEvents({
  batchEvents,
  clickThesholdMs,
  clickThresholdMs,
  contextMenuButton,
  customSort,
  dblClickThresholdMs,
  filter,
  forwardPointerCapture,
  intersectEveryFrame,
  pointerTypePrefix,
}: ForwardEventsOptions) {
  const domElement = useThree((s) => s.renderer.domElement)
  const alwaysRendering = useThree((s) => s.frameloop === 'always')
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const updateRef = useRef<(() => void) | undefined>(undefined)
  useEffect(() => {
    const { destroy, update } = forwardHtmlEvents(domElement, () => camera, scene, {
      batchEvents: batchEvents ?? alwaysRendering,
      clickThesholdMs,
      clickThresholdMs,
      contextMenuButton,
      customSort,
      dblClickThresholdMs,
      filter,
      forwardPointerCapture,
      intersectEveryFrame,
      pointerTypePrefix,
    })
    updateRef.current = update
    return () => {
      updateRef.current = undefined
      destroy()
    }
  }, [
    domElement,
    camera,
    scene,
    alwaysRendering,
    batchEvents,
    clickThresholdMs,
    clickThesholdMs,
    contextMenuButton,
    customSort,
    dblClickThresholdMs,
    filter,
    forwardPointerCapture,
    intersectEveryFrame,
    pointerTypePrefix,
  ])
  useFrame(() => updateRef.current?.(), { phase: 'start' })
  return null
}

export const noEvents = (): EventManager<Element> => ({ enabled: false, priority: 0 })
