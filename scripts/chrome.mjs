// Which Chrome to launch, and the flags that give it the real graphics card,
// for the tests, the filming and the measure. One place, so they agree.
//
// macOS: the installed Chrome, ANGLE on Metal.
// Linux: the installed Chrome, headless, ANGLE on the card's own OpenGL
//   through EGL (no display needed). Without these flags headless Chrome
//   falls back to SwiftShader, which draws on the processor.
//   ANGLE=vulkan in the environment tries the Vulkan back end instead.
import { existsSync } from 'node:fs'

const candidates = process.platform === 'darwin'
  ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
  : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']

/** The installed Chrome, or '' where there is none. */
export const chromePath = process.env.CHROME_PATH || candidates.find(p => existsSync(p)) || ''

const angle = process.env.ANGLE || (process.platform === 'darwin' ? 'metal' : 'gl-egl')

/** Flags for a real graphics card. */
export const gpuArgs = [
  ...(process.platform === 'darwin' ? [] : ['--use-gl=angle']),
  `--use-angle=${angle}`,
  ...(angle === 'vulkan' ? ['--enable-features=Vulkan'] : []),
  '--enable-gpu',
  '--ignore-gpu-blocklist'
]

/** Flags that let frames run as fast as the card draws them, for measuring. */
export const uncappedArgs = ['--disable-gpu-vsync', '--disable-frame-rate-limit']

/** Launch options for Playwright's chromium.launch(). */
export const launchOptions = (extra = []) => ({
  ...(chromePath ? { executablePath: chromePath } : {}),
  args: [...gpuArgs, ...extra]
})

/** The graphics card a page is really drawing with, as WebGL reports it. */
export const rendererOf = page => page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2')
  if (!gl) { return '' }
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
})

/** True when the renderer is software (SwiftShader, llvmpipe): no card. */
export const isSoftware = renderer => /swiftshader|llvmpipe|software/i.test(renderer)
