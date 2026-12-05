import { Canvas } from '@react-three/fiber'
import { PointerEvents, noEvents, createXRStore, XR, XRLayer, XROrigin } from '@react-three/xr'
import { useEffect, useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace, VideoTexture } from 'three'

function Label({ text, position }: { text: string; position: [number, number, number] }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 96
    const ctx = canvas.getContext('2d')
    if (ctx != null) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.font = 'bold 36px sans-serif'
      ctx.fillStyle = 'black'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, canvas.width / 2, canvas.height / 2)
    }
    const canvasTexture = new CanvasTexture(canvas)
    canvasTexture.colorSpace = SRGBColorSpace
    return canvasTexture
  }, [text])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh position={position} scale={[0.5, 0.09375, 1]}>
      <planeGeometry />
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  )
}

const store = createXRStore({
  foveation: 0,
})

export function App() {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const video = useMemo(() => {
    const result = document.createElement('video')
    result.src = 'test.mp4'
    return result
  }, [])
  const videoTexture = useMemo(() => {
    const texture = new VideoTexture(video)
    texture.colorSpace = SRGBColorSpace
    return texture
  }, [video])
  return (
    <>
      <button onClick={() => store.enterAR()}>Enter AR</button>
      <Canvas
        events={noEvents}
        style={{ width: '100%', flexGrow: 1 }}
        camera={{ position: [0, 0, 0], rotation: [0, 0, 0] }}
      >
        <PointerEvents />
        <XR store={store}>
          <Label text="32x32 XRLayer with DPR=32" position={[-0.6, 0.28, -0.5]} />
          <XROrigin position={[0, -1.5, 0]} />
          <XRLayer
            rotation-y={Math.PI / 16}
            dpr={32}
            pixelWidth={32}
            pixelHeight={32}
            position={[-0.6, 0, -0.5]}
            scale={0.5}
            shape="quad"
          >
            <mesh>
              <boxGeometry />
              <meshBasicMaterial color="red" toneMapped={false} />
            </mesh>
          </XRLayer>

          <Label text="With XRLayer" position={[0, 0.28, -0.5]} />
          <XRLayer position={[0, 0, -0.5]} onClick={() => video.play()} scale={0.5} shape="quad" src={video} />

          <Label text="Without XRLayer" position={[0.6, 0.28, -0.5]} />
          <mesh rotation-y={-Math.PI / 16} position={[0.6, 0, -0.5]} scale={0.5}>
            <planeGeometry />
            <meshBasicMaterial map={videoTexture} toneMapped={false} />
          </mesh>
        </XR>
      </Canvas>
    </>
  )
}
