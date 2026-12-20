// What a worker draws on a canvas of its own (textures.ts `drawn`, run by
// textureWorker.ts): pictures drawn with the 2D canvas's own calls (type,
// strokes, gradients), too long to draw on the page's thread while it is
// being looked at. Each is a function of its arguments that returns its
// canvases (OffscreenCanvases there) and any other results.

import { newspaperPixels } from './shinbun'
import { ranmaPictures } from './tsuginomaArt'
import { koiPicture } from './koiArt'
import { frostedPictures, sinkPictures } from './houseArt'
import { clothPictures, specklePictures } from './roomTextures'
import { toolMapPictures } from './toolArt'
import { flakePixels } from './flakes'

export const DRAWERS = {
  newspaper: newspaperPixels,
  ranma: ranmaPictures,
  koi: koiPicture,
  frosted: frostedPictures,
  sink: sinkPictures,
  cloth: clothPictures,
  speckle: specklePictures,
  toolMaps: toolMapPictures,
  flakes: flakePixels
}

export type DrawerName = keyof typeof DRAWERS
