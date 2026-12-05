import { CombinedPointer } from '@pmndrs/pointer-events'
import { setupSyncIsVisible } from '@pmndrs/xr'
import {
  XRState as BaseXRState,
  XRStore as BaseXRStore,
  XRStoreOptions as BaseXRStoreOptions,
  createXRStore as createXRStoreImpl,
  DefaultXRControllerOptions,
  DefaultXRGazeOptions,
  DefaultXRHandOptions,
  DefaultXRScreenInputOptions,
  DefaultXRTransientPointerOptions,
} from '@pmndrs/xr/internals'
import { Camera, Frameloop, useFrame, useStore as useRootStore, useThree } from '@react-three/fiber'
import { ComponentType, ReactNode, useContext, useEffect, useMemo } from 'react'
import { useStoreWithEqualityFn } from 'zustand/traditional'
import { combinedPointerContext, xrContext } from './contexts.js'
import { XRElements } from './elements.js'

type XRElementImplementation = {
  /**
   * @default true
   */
  hand: ComponentType | boolean | DefaultXRHandOptions
  /**
   * @default true
   */
  controller: ComponentType | boolean | DefaultXRControllerOptions
  /**
   * @default true
   */
  transientPointer: ComponentType | boolean | DefaultXRTransientPointerOptions
  /**
   * @default true
   */
  gaze: ComponentType | boolean | DefaultXRGazeOptions
  /**
   * @default true
   */
  screenInput: ComponentType | boolean | DefaultXRScreenInputOptions
  /**
   * @default false
   */
  detectedMesh: ComponentType | false
  /**
   * @default false
   */
  detectedPlane: ComponentType | false
}

export type XRStore = BaseXRStore<XRElementImplementation>

export type XRStoreOptions = BaseXRStoreOptions<XRElementImplementation>

export type XRState = BaseXRState<XRElementImplementation>

/**
 * Starting point for each XR application.
 * Allows to configure the session's features and defaults such as what controllers are rendered and how they can interact with the scene
 * @returns A new XR store
 */
export function createXRStore(options?: XRStoreOptions) {
  return createXRStoreImpl<XRElementImplementation>(options)
}

export type XRProperties = {
  children?: ReactNode
  store: XRStore
}

/**
 * Core XR component for connecting the `XRStore` with the scene.
 * Requires an `XRStore` which it will provide to its children.
 *
 * @param props
 * #### `children` - Children to be rendered inside the context.
 * #### `store` - The `XRStore` to be used for the session.
 */
export function XR({ children, store }: XRProperties) {
  const renderer = useThree((s) => s.renderer)
  store.setXRManager(renderer.xr)
  const rootStore = useRootStore()
  useEffect(() => {
    // R3F v10 (alpha.6) の標準 XR 連携は WebXRManager 固有の renderer.xr.setAnimationLoop を呼び出して失敗するため、
    // R3F 側のリスナーを外し WebGPURenderer.setAnimationLoop と scheduler を直接調停する
    rootStore.getState().xr?.disconnect()

    let previousFrameloop: Frameloop | undefined
    const handleXRFrame = (timestamp: number) => {
      const state = rootStore.getState()
      if (!renderer.xr.isPresenting || state.frameloop === 'never') {
        return
      }
      state.advance(timestamp, true)
    }

    const restoreFrameloop = () => {
      const state = rootStore.getState()
      const { rootId, scheduler } = state.internal
      if (scheduler != null && rootId != null && previousFrameloop != null) {
        scheduler.setRootFrameloop(rootId, previousFrameloop)
        previousFrameloop = undefined
        state.invalidate()
      }
    }

    store.setBeforeSetSession(async () => {
      const state = rootStore.getState()
      const { rootId, scheduler } = state.internal
      if (previousFrameloop == null) {
        previousFrameloop = state.frameloop
      }
      renderer.xr.enabled = true
      if (scheduler != null && rootId != null) {
        scheduler.setRootFrameloop(rootId, 'never')
      }
      await renderer.setAnimationLoop(handleXRFrame)
      return () => {
        renderer.setAnimationLoop(null).catch(console.error)
        renderer.xr.enabled = false
        restoreFrameloop()
      }
    })

    const handleSessionEnd = () => {
      renderer.xr.enabled = false
      renderer.setAnimationLoop(null).catch(console.error)
      restoreFrameloop()
    }
    renderer.xr.addEventListener('sessionend', handleSessionEnd)

    return () => {
      store.setBeforeSetSession(undefined)
      renderer.xr.removeEventListener('sessionend', handleSessionEnd)
    }
  }, [renderer, rootStore, store])
  useEffect(() => {
    let initialCamera: Camera | undefined
    return store.subscribe((state, prevState) => {
      if (state.session === prevState.session) {
        return
      }
      //session has changed
      if (state.session != null) {
        const { camera } = rootStore.getState()
        initialCamera = camera
        rootStore.setState({ camera: renderer.xr.getCamera() })
        return
      }
      if (initialCamera == null) {
        //we always were in xr?
        return
      }
      rootStore.setState({ camera: initialCamera })
    })
  }, [renderer, rootStore, store])
  useFrame((state) => store.onBeforeFrame(state.scene, state.camera, state.renderer.xr.getFrame() ?? undefined), {
    phase: 'start',
    priority: 1000,
  })
  useFrame(() => store.onBeforeRender(), { before: 'render' })
  return (
    <xrContext.Provider value={store}>
      <RootCombinedPointer>
        <XRElements />
        {children}
      </RootCombinedPointer>
    </xrContext.Provider>
  )
}

/**
 * Component for hiding the xr context to all child components. Can be used to create virtual displays and similar allowing the components inside the display to think they are not inside an XR environment, making them behave like when outside XR.
 *
 * @param props
 * @param props.children Children to be rendered inside the context.
 */
export function NotInXR({ children }: { children?: ReactNode }) {
  const emptyStore = useMemo(() => createXRStore(), [])
  return <xrContext.Provider value={emptyStore}>{children}</xrContext.Provider>
}

export function RootCombinedPointer({ children }: { children?: ReactNode }) {
  const store = useXRStore()
  const pointer = useMemo(() => new CombinedPointer(true), [])
  useEffect(
    () => setupSyncIsVisible(store, (visible) => pointer.setEnabled(visible, { timeStamp: performance.now() })),
    [store, pointer],
  )
  useFrame((state) => pointer.move(state.scene, { timeStamp: performance.now() }), { phase: 'input', priority: 50 })
  return <combinedPointerContext.Provider value={pointer}>{children}</combinedPointerContext.Provider>
}

/**
 * Hook for getting the xr store from the context
 */
export function useXRStore() {
  const store = useContext(xrContext)
  if (store == null) {
    throw new Error(`XR features can only be used inside the <XR> component`)
  }
  return store
}

/**
 * Returns the XR store object from a parent {@link XR} component. If no component is found `undefined` is returned.
 * You most likely should be using {@link useXRStore} instead.
 */
export function UNSAFE_useXRStore() {
  const store = useContext(xrContext)
  return store
}

/**
 * Hook for reading the state from the xr store
 */
export function useXR<T = XRState>(
  selector: (s: XRState) => T = (state) => state as unknown as T,
  equalityFn?: (a: T, b: T) => boolean,
) {
  return useStoreWithEqualityFn(useXRStore(), selector, equalityFn)
}
