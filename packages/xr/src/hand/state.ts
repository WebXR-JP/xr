import { XRHandLoaderOptions, getXRHandAssetPath } from './model.js'
import { createHandPoseState, updateXRHandPoseState } from './pose.js'
import type { XRHandState } from '../input.js'
import type { XRManager } from '../store.js'

export type XRHandInputSource = XRInputSource & { hand: XRHand }

export function isXRHandInputSource(inputSource: XRInputSource): inputSource is XRHandInputSource {
  return inputSource.hand != null
}

export function createXRHandState(
  id: string,
  inputSource: XRInputSource,
  options: XRHandLoaderOptions | undefined,
  events: ReadonlyArray<XRInputSourceEvent>,
  isPrimary: boolean,
): XRHandState {
  return {
    id,
    isPrimary,
    type: 'hand',
    inputSource: inputSource as XRHandInputSource,
    pose: createHandPoseState(inputSource.hand!),
    assetPath: getXRHandAssetPath(inputSource.handedness, options),
    events,
  }
}

export function updateXRHandState(
  { inputSource, pose }: XRHandState,
  frame: XRFrame | undefined,
  manager: XRManager,
): void {
  updateXRHandPoseState(pose, frame, inputSource.hand, manager, inputSource.handedness)
}
