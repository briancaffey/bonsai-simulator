import { expect, test, type Page } from '@playwright/test'

// The simulator is the whole page. This checks that it fills the window
// without scrolling, that a new garden is the nine starting trees, that the
// tour, the notes and zen work, that pruning produces a clipping which can be
// put back or swept away, that trees can be grown (and regrown from a code),
// that the language switch works, and that full screen works.
// Where the browser has no WebGL the page must say so instead of throwing.
//
// The page check runs everywhere. The checks that drive the scene need a
// real graphics card: CI renders WebGL in software, and with the room, the
// garden and nine trees a frame takes long enough that clicks time out.

type Hook = {
  state: { cuts: number, focus: number, held: boolean, trees: Array<{ id: number, species: string, where: string, slot: number }> }
  removeTree(id: number): void
  setFocus(id: number, look: boolean): void
  debug: { cutRandom(order: number): boolean, pieces(): number, eye(): { x: number, y: number, z: number } }
}

const pieces = (page: Page) => page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.debug.pieces())

// What is this? The card's small view of the thing: `debug.look()` draws it and reads it back, `debug.lookLive()` counts its renderers.
type Look = { ready: boolean, centre: number[], corner: number[], print: number, calls: number, round: number, up: number, pole: boolean, memory: { geometries: number, textures: number } }
type Asking = {
  debug: {
    look(): Look | null, lookLive(): number, find(key: string): { x: number, y: number } | null
    stand(x: number, z: number, yaw: number, pitch?: number, kneel?: boolean): void
  }
}
const look = async (page: Page): Promise<Look> => {
  await expect.poll(() => page.evaluate(() => (window as unknown as { __bonsai: Asking }).__bonsai.debug.look()?.ready ?? false), { timeout: 20_000 }).toBe(true)
  return await page.evaluate(() => (window as unknown as { __bonsai: Asking }).__bonsai.debug.look()) as Look
}
/** The open card has a name, words, and a picture of the thing: its middle is not the bare ground. */
async function card (page: Page) {
  const about = page.getByTestId('bonsai-about')
  await expect(about.locator('h3')).not.toBeEmpty()
  await expect(about.locator('.about__text')).not.toBeEmpty()
  await expect(page.getByTestId('bonsai-about-view')).toBeVisible()
  const l = await look(page)
  const far = Math.abs((l.centre[0] ?? 0) - (l.corner[0] ?? 0)) + Math.abs((l.centre[1] ?? 0) - (l.corner[1] ?? 0)) + Math.abs((l.centre[2] ?? 0) - (l.corner[2] ?? 0))
  expect(far).toBeGreaterThan(12)
  expect(await page.evaluate(() => (window as unknown as { __bonsai: Asking }).__bonsai.debug.lookLive())).toBe(1)
}

test('the simulator fills the page and nothing scrolls', async ({ page }) => {
  await page.goto('./')
  const widget = page.getByTestId('bonsai')
  await expect(widget).toBeVisible()
  await expect(page).toHaveTitle('Bonsai simulator')

  const size = await page.evaluate(() => {
    const box = document.querySelector('[data-testid=bonsai]')?.getBoundingClientRect()
    return {
      fills: !!box && Math.round(box.width) === window.innerWidth && Math.round(box.height) === window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight
    }
  })
  expect(size.fills).toBe(true)
  expect(size.scrollWidth).toBeLessThanOrEqual(size.clientWidth)
  expect(size.scrollHeight).toBeLessThanOrEqual(size.clientHeight)
})

test('bonsai simulator starts, prunes, grows a tree, changes tools and language, answers questions, walks and goes full screen', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))

  await page.goto('./')
  const widget = page.getByTestId('bonsai')
  await expect(widget).toBeVisible()

  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  if (!webgl) {
    await expect(widget).toContainText('could not start WebGL', { timeout: 60_000 })
    expect(errors).toEqual([])
    return
  }

  await test.step('the scene starts', async () => {
    await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
    await expect(widget.locator('canvas')).toBeVisible()
  })

  await test.step('a new garden has nine different trees, and opens on the pine in the middle of the table', async () => {
    const garden = await page.evaluate(() => {
      const game = (window as unknown as { __bonsai: Hook }).__bonsai
      const table = game.state.trees.filter(t => t.where === 'table').sort((a, b) => a.slot - b.slot)
      return { count: game.state.trees.length, kinds: new Set(game.state.trees.map(t => t.species)).size, table: table.map(t => t.species), middle: table[1]?.id === game.state.focus }
    })
    expect(garden).toEqual({ count: 9, kinds: 9, table: ['maple', 'pine', 'juniper'], middle: true })
    await expect(page.getByTestId('bonsai-name')).toHaveText('Japanese black pine')
  })

  await test.step('a newcomer is offered the tour, and it can be walked through or left', async () => {
    const card = page.getByTestId('bonsai-tour')
    await expect(card).toBeVisible({ timeout: 10_000 })
    await page.getByTestId('bonsai-tour-yes').click()
    await expect(card.locator('h3')).toHaveText('The room')
    await page.getByTestId('bonsai-tour-next').click()
    await expect(card.locator('h3')).toHaveText('The garden')
    await page.keyboard.press('Escape')
    await expect(card).toBeHidden()
    // It waits in the Guide for another time.
    await page.getByTestId('bonsai-guide-tab').click()
    await page.getByTestId('bonsai-tour-again').click()
    await expect(card.locator('h3')).toHaveText('The room')
    await page.keyboard.press('Escape')
    await expect(card).toBeHidden()
  })

  await test.step('the notes on a tree are folded away until its name is pressed', async () => {
    await expect(page.getByTestId('bonsai-notes')).toBeHidden()
    await page.getByTestId('bonsai-title').click()
    await expect(page.getByTestId('bonsai-notes')).toContainText('Pinus thunbergii')
    await page.getByTestId('bonsai-title').click()
    await expect(page.getByTestId('bonsai-notes')).toBeHidden()
  })

  await test.step('zen hides the interface, and it comes back', async () => {
    await page.getByTestId('bonsai-zen').click()
    await expect(widget).toHaveClass(/bonsai--zen/)
    await expect(page.getByTestId('bonsai-water')).toBeHidden()
    await page.getByTestId('bonsai-zen-back').click({ force: true })
    await expect(widget).not.toHaveClass(/bonsai--zen/)
    await expect(page.getByTestId('bonsai-water')).toBeVisible()
  })

  await test.step('a cut leaves a clipping, and sweeping puts it away', async () => {
    const cuts = await page.evaluate(() => {
      const game = (window as unknown as { __bonsai: Hook }).__bonsai
      game.debug.cutRandom(1)
      return game.state.cuts
    })
    expect(cuts).toBe(1)
    expect(await pieces(page)).toBe(1)
    await expect(page.getByTestId('bonsai-sweep')).toBeEnabled({ timeout: 30_000 })
    await page.getByTestId('bonsai-sweep').click()
    await expect.poll(() => pieces(page), { timeout: 90_000 }).toBe(0)
  })

  await test.step('a cut can be put back', async () => {
    await page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.debug.cutRandom(1))
    expect(await pieces(page)).toBe(1)
    await page.getByTestId('bonsai-undo').click()
    await expect.poll(() => pieces(page)).toBe(0)
  })

  await test.step('a new tree joins the collection', async () => {
    // The garden starts full: four trees are given away to make room.
    const before = await page.evaluate(() => {
      const game = (window as unknown as { __bonsai: Hook }).__bonsai
      for (const t of game.state.trees.filter(t => t.where === 'shelf').slice(0, 4)) { game.removeTree(t.id) }
      return game.state.trees.length
    })
    await page.getByTestId('bonsai-tree').click()
    await page.getByTestId('bonsai-species-elm').click()
    await page.getByTestId('bonsai-new').click()
    await expect(page.getByTestId('bonsai-name')).toHaveText('Chinese elm', { timeout: 30_000 })
    expect(await page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.state.trees.length)).toBe(before + 1)
  })

  await test.step('a code grows the same tree every time', async () => {
    const shape = () => page.evaluate(() => {
      const tree = (window as unknown as { __bonsai: { debug: { tree(): { nodes: Array<{ pos: { x: number, y: number }, radius: number }> } } } }).__bonsai.debug.tree()
      let h = 0
      for (const n of tree.nodes) { h = (h * 31 + Math.round(n.pos.x * 1e5) + Math.round(n.pos.y * 1e5) * 7 + Math.round(n.radius * 1e6)) | 0 }
      return tree.nodes.length + ':' + h
    })
    const grow = async (code: string) => {
      const count = await page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.state.trees.length)
      await page.getByTestId('bonsai-code-input').fill(code)
      await page.getByTestId('bonsai-code-grow').click()
      await expect.poll(() => page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.state.trees.length)).toBe(count + 1)
      return shape()
    }
    const first = await grow('maple-moyogi-1z5')
    expect(await grow(' Maple Moyogi 1Z5 ')).toBe(first)
    await page.getByTestId('bonsai-code-input').fill('oak-moyogi-12')
    await page.getByTestId('bonsai-code-grow').click({ force: true })
    await expect(page.getByTestId('bonsai-code-input')).toHaveClass(/code__field--bad/)
    await page.getByTestId('bonsai-tree').click()
  })

  await test.step('tools change, and the branch view opens', async () => {
    await page.getByTestId('bonsai-tool-saw').click()
    await expect(page.getByTestId('bonsai-tool-saw')).toHaveClass(/dock__b--on/)
    await page.getByTestId('bonsai-tool-shears').click()
    // The branch view is of a tree on the table.
    await page.evaluate(() => {
      const game = (window as unknown as { __bonsai: Hook }).__bonsai
      const onTable = game.state.trees.find(t => t.where === 'table')
      if (onTable) { game.setFocus(onTable.id, false) }
    })
    await page.getByTestId('bonsai-branch-toggle').click()
    await expect(page.getByTestId('bonsai-branch')).toBeVisible()
    await page.getByTestId('bonsai-branch-toggle').click()
  })

  await test.step('the jin knife is in the roll', async () => {
    await page.getByTestId('bonsai-tool-knife').click()
    await expect(page.getByTestId('bonsai-tool-knife')).toHaveClass(/dock__b--on/)
    await page.getByTestId('bonsai-tool-shears').click()
  })

  await test.step('the tool can be put down and taken up again, and the leaves taken off to see the branches', async () => {
    const put = page.getByTestId('bonsai-put-down')
    const shears = page.getByTestId('bonsai-tool-shears')
    const held = () => page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.state.held)
    await put.click()
    await expect(put).toHaveClass(/dock__b--on/)
    await expect(shears).not.toHaveClass(/dock__b--on/)
    expect(await held()).toBe(false)
    // Asking for the tool takes it up again; asking for it while it is held puts it down.
    await shears.click()
    await expect(shears).toHaveClass(/dock__b--on/)
    await shears.click()
    expect(await held()).toBe(false)
    await shears.click()
    expect(await held()).toBe(true)

    const bare = page.getByTestId('bonsai-bare')
    const nodes = () => page.evaluate(() => (window as unknown as { __bonsai: { debug: { tree(): { nodes: unknown[] } } } }).__bonsai.debug.tree().nodes.length)
    const before = await nodes()
    await bare.click()
    await expect(bare).toHaveClass(/dock__b--on/)
    // To the eye only: the tree itself is as it was.
    expect(await nodes()).toBe(before)
    await bare.click()
    await expect(bare).not.toHaveClass(/dock__b--on/)
  })

  await test.step('asking about a thing opens its card, which shows the thing and turns it', async () => {
    await page.getByTestId('bonsai-ask').click()
    const box = await widget.boundingBox()
    if (!box) { throw new Error('no widget') }
    // The middle of the picture is always something: a tree, its pot, the table or the wall.
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.55)
    await expect(page.getByTestId('bonsai-about')).toBeVisible({ timeout: 10_000 })
    await card(page)
    // Held still (the reset stops it turning by itself), the view stays where it is, and so does the thing: no leaf stirs
    // while the world's wind and clock go on. Dragged, it turns, and the picture changes.
    await page.getByTestId('bonsai-about-reset').click()
    await page.waitForTimeout(400)
    const still = await look(page)
    await page.waitForTimeout(1200)
    expect((await look(page)).round).toBe(still.round)
    expect((await look(page)).print).toBe(still.print)
    const view = await page.getByTestId('bonsai-about-view').boundingBox()
    if (!view) { throw new Error('no view') }
    await page.mouse.move(view.x + view.width * 0.5, view.y + view.height * 0.5)
    await page.mouse.down()
    await page.mouse.move(view.x + view.width * 0.75, view.y + view.height * 0.45, { steps: 8 })
    await page.mouse.up()
    await expect.poll(async () => Math.abs((await look(page)).round - still.round)).toBeGreaterThan(100)
    expect((await look(page)).print).not.toBe(still.print)
    // The drag was the view's: the card is still open.
    await expect(page.getByTestId('bonsai-about')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('bonsai-about')).toBeHidden()
    // Closed, its renderer is let go.
    expect(await page.evaluate(() => (window as unknown as { __bonsai: Asking }).__bonsai.debug.lookLive())).toBe(0)
  })

  await test.step('walking about on foot', async () => {
    const eye = () => page.evaluate(() => { const p = (window as unknown as { __bonsai: Hook }).__bonsai.debug.eye(); return p.x + p.z * 100 })
    await page.getByTestId('bonsai-walk').click()
    await expect(widget).toHaveClass(/bonsai--walk/)
    // Up from the table one starts on the knees, and can stand.
    const kneel = page.getByTestId('bonsai-kneel')
    await expect(kneel).toHaveClass(/dock__b--on/)
    await kneel.click()
    await expect(kneel).not.toHaveClass(/dock__b--on/)
    const before = await eye()
    await widget.hover()
    await page.keyboard.down('s')
    await page.waitForTimeout(600)
    await page.keyboard.up('s')
    expect(await eye()).not.toBe(before)
    await page.getByTestId('bonsai-walk').click()
    await expect(widget).not.toHaveClass(/bonsai--walk/)
  })

  await test.step('up above the house and down again, with the tools put away while aloft', async () => {
    const tools = widget.locator('nav.tools')
    await expect(tools).toBeVisible()
    const eye = () => page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.debug.eye().y)
    const low = await eye()
    const above = page.getByTestId('bonsai-aerial')
    await above.click()
    await expect(widget).toHaveClass(/bonsai--aerial/)
    await expect(above).toHaveClass(/dock__b--on/)
    await expect(tools).toBeHidden()
    // The flight ends high over the land.
    await expect.poll(eye, { timeout: 20_000 }).toBeGreaterThan(low + 40)
    await above.click()
    await expect(widget).not.toHaveClass(/bonsai--aerial/)
    await expect(above).not.toHaveClass(/dock__b--on/)
    await expect(tools).toBeVisible()
    await expect.poll(eye, { timeout: 20_000 }).toBeLessThan(low + 10)
  })

  await test.step('a photograph goes into the book', async () => {
    await page.getByTestId('bonsai-photo').click()
    await page.getByTestId('bonsai-photos-tab').click()
    await expect(page.getByTestId('bonsai-photos').locator('img')).toHaveCount(1, { timeout: 15_000 })
    await page.getByTestId('bonsai-photos-tab').click()
  })

  await test.step('the interface changes language', async () => {
    await page.getByTestId('bonsai-lang-ja').click()
    await expect(page.getByTestId('bonsai-water')).toContainText('水やり')
    await page.getByTestId('bonsai-lang-zh').click()
    await expect(page.getByTestId('bonsai-water')).toContainText('浇水')
    await page.getByTestId('bonsai-lang-en').click()
    await expect(page.getByTestId('bonsai-water')).toContainText('Water')
  })

  await test.step('full screen and back', async () => {
    const button = page.getByTestId('bonsai-fullscreen')
    await button.click()
    await expect(widget).toHaveClass(/bonsai--full/)
    await button.click()
    await expect(widget).not.toHaveClass(/bonsai--full/)
  })

  expect(errors).toEqual([])
})

// Spots: trees stand about the house, are carried there on foot or sent from
// the list, and are where they were left after a reload.
type Spots = {
  state: { trees: Array<{ id: number, where: string, slot: number }> }
  debug: {
    stand(x: number, z: number, yaw: number, pitch?: number, kneel?: boolean): void
    aim(): { kind: string, id?: number, spot?: string } | null
    carrying(): number
    spots(): Array<{ id: string, tree: number }>
  }
}

test('a tree is picked up on foot, set down in the alcove, sent to the garden bench, and stays there after a reload', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const view = page.viewportSize() ?? { width: 1280, height: 720 }
  const stand = (x: number, z: number, yaw: number, pitch: number) =>
    page.evaluate(([x, z, yaw, pitch]) => (window as unknown as { __bonsai: Spots }).__bonsai.debug.stand(x, z, yaw, pitch), [x, z, yaw, pitch] as const)
  const aim = () => page.evaluate(() => (window as unknown as { __bonsai: Spots }).__bonsai.debug.aim())
  const carrying = () => page.evaluate(() => (window as unknown as { __bonsai: Spots }).__bonsai.debug.carrying())
  const on = (spot: string) => page.evaluate(s => (window as unknown as { __bonsai: Spots }).__bonsai.debug.spots().find(o => o.id === s)?.tree ?? -1, spot)
  const where = (id: number) => page.evaluate(i => (window as unknown as { __bonsai: Spots }).__bonsai.state.trees.find(t => t.id === i)?.where, id)

  let id = -1
  await test.step('on foot at the table, E picks up the tree in front', async () => {
    await stand(0, 2.3, 0, -0.7)
    await page.mouse.move(view.width / 2, view.height / 2)
    await expect.poll(async () => (await aim())?.kind ?? '').toBe('lift')
    id = (await aim())?.id ?? -1
    await page.keyboard.press('e')
    await expect.poll(carrying).toBe(id)
    // The line at the foot says what the hands will do: it is carried, and the table has a place for it again.
    await expect(page.getByTestId('bonsai-line').last()).toContainText(/Carrying|set it down/)
  })

  await test.step('at the alcove, E sets it down there; Escape with it in the hands puts it back', async () => {
    await stand(-1.7, -2.0, 0.1, -0.3)
    await expect.poll(async () => (await aim())?.spot ?? '').toBe('toko:0')
    await page.keyboard.press('e')
    await expect.poll(carrying).toBe(-1)
    await expect.poll(() => on('toko:0')).toBe(id)
    await expect.poll(() => where(id)).toBe('toko')
    // Picked up again and let go of: it goes back to the alcove.
    await stand(-1.5, -2.2, 0, -0.5)
    await expect.poll(async () => (await aim())?.kind ?? '').toBe('lift')
    await page.keyboard.press('e')
    await expect.poll(carrying).toBe(id)
    await page.keyboard.press('Escape')
    await expect.poll(carrying).toBe(-1)
    await expect.poll(() => on('toko:0')).toBe(id)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('bonsai')).not.toHaveClass(/bonsai--walk/)
  })

  const shelved = await page.evaluate(() => (window as unknown as { __bonsai: Spots }).__bonsai.state.trees.find(t => t.where === 'shelf')?.id ?? -1)
  await test.step('from the list, a tree on the shelf is sent to the bench in the garden', async () => {
    await page.getByTestId('bonsai-tree').click()
    await page.getByTestId('bonsai-info-' + shelved).click()
    await page.getByTestId('bonsai-send-bench').click()
    await expect.poll(() => where(shelved)).toBe('bench')
    await expect(page.getByTestId('bonsai-where-' + shelved)).toBeVisible()
  })

  await test.step('after a reload both are where they were left', async () => {
    await page.reload()
    await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
    await expect.poll(() => where(id)).toBe('toko')
    await expect.poll(() => where(shelved)).toBe('bench')
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bonsai-garden-v2') ?? '{}') as { v?: number })
    expect(saved.v).toBe(6)
  })
  expect(errors).toEqual([])
})

type Pond = {
  debug: {
    stand(x: number, z: number, yaw: number, pitch?: number, kneel?: boolean): void
    eye(): { x: number, y: number, z: number }
    house(): { shown: string[], underfoot: string | null, doors: Record<string, number> }
    koi(): { fish: Array<{ x: number, z: number, mode: string }>, food: number } | null
    feedAt(): { x: number, z: number } | null
  }
}

test('on foot from the veranda to the pond, the koi come to food, the bridge holds, and the wicket gate opens', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const view = page.viewportSize() ?? { width: 1280, height: 720 }
  const stand = (x: number, z: number, yaw: number, pitch: number) =>
    page.evaluate(([x, z, yaw, pitch]) => (window as unknown as { __bonsai: Pond }).__bonsai.debug.stand(x, z, yaw, pitch), [x, z, yaw, pitch] as const)
  const house = () => page.evaluate(() => (window as unknown as { __bonsai: Pond }).__bonsai.debug.house())
  const eye = () => page.evaluate(() => (window as unknown as { __bonsai: Pond }).__bonsai.debug.eye())

  await test.step('down from the shoe stone and across the moss to the water, which stops the feet', async () => {
    // On the shoe stone, facing the garden and the beach beyond it.
    await stand(0, 7.5, Math.PI + 0.12, -0.4)
    await page.mouse.move(view.width / 2, view.height / 2)
    await expect.poll(async () => (await house()).shown).toContain('west')
    const from = await eye()
    const ground: string[] = []
    await page.keyboard.down('w')
    for (let i = 0; i < 14; i++) {
      await page.waitForTimeout(250)
      ground.push((await house()).underfoot ?? '')
    }
    await page.keyboard.up('w')
    const to = await eye()
    // Out into the garden, over moss, stones or the beach, and never into the pond.
    expect(to.z - from.z).toBeGreaterThan(2)
    expect(ground).not.toContain('water')
    expect(ground.some(g => g === 'moss' || g === 'stone' || g === 'gravel')).toBe(true)
  })

  await test.step('at the edge, E scatters food on the water and the fish come to it', async () => {
    await stand(-0.4, 10.2, Math.PI - 0.5, -0.75)
    await page.mouse.move(view.width / 2, view.height / 2)
    await expect.poll(() => page.evaluate(() => (window as unknown as { __bonsai: Pond }).__bonsai.debug.feedAt())).not.toBeNull()
    await expect(page.getByTestId('bonsai-line').last()).toContainText(/koi/)
    const at = await page.evaluate(() => (window as unknown as { __bonsai: Pond }).__bonsai.debug.feedAt()) as { x: number, z: number }
    await page.keyboard.press('e')
    await expect.poll(async () => (await page.evaluate(() => (window as unknown as { __bonsai: Pond }).__bonsai.debug.koi()))?.food ?? 0).toBeGreaterThan(0)
    // Within a while some of them are there, and they eat.
    await expect.poll(async () => {
      const k = await page.evaluate(() => (window as unknown as { __bonsai: Pond }).__bonsai.debug.koi())
      return k ? k.fish.filter(f => Math.hypot(f.x - at.x, f.z - at.z) < 1.5).length : 0
    }, { timeout: 30_000 }).toBeGreaterThan(0)
  })

  await test.step('the bridge is stood on, above the water', async () => {
    // The eye follows the feet on the next frame drawn, and both places are
    // stone, so wait for the eye to have arrived before reading its height.
    const arrived = async (x: number, z: number) => {
      await expect.poll(async () => { const e = await eye(); return Math.hypot(e.x - x, e.z - z) }).toBeLessThan(0.05)
      await expect.poll(async () => (await house()).underfoot).toBe('stone')
      return eye()
    }
    await stand(2.95, 13.5, Math.PI, -0.3)
    const water = await arrived(2.95, 13.5)
    await stand(0.8, 8.6, Math.PI, -0.3)
    const stone = await arrived(0.8, 8.6)
    // The slabs stand a little proud of the stepping stones.
    expect(water.y).toBeGreaterThan(stone.y)
  })

  await test.step('the wicket gate to the dry garden opens with E', async () => {
    await stand(-3.4, 7.5, Math.PI / 2 + 0.1, -0.1)
    await page.mouse.move(view.width / 2, view.height / 2)
    await page.keyboard.press('e')
    await expect.poll(async () => (await house()).doors.shiorido).toBe(1)
  })
  expect(errors).toEqual([])
})

type Sky = {
  state: { weather: string, hour: number, trees: Array<{ id: number, species: string, where: string }> }
  sendTree(id: number, place: string): void
  debug: {
    sky(o: { day?: number, hour?: number, weather?: string, snow?: number }): { target: string, look: { rain: number, snow: number } }
    treeSnow(id: number, amount?: number): { caps: number, landed: number, amount: number } | null
    lookAt(id: number, dist: number): unknown
  }
}

test('the weather is chosen in the Care menu, and is still chosen after a reload', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const weather = () => page.evaluate(() => (window as unknown as { __bonsai: Sky }).__bonsai.state.weather)
  const rain = () => page.evaluate(() => (window as unknown as { __bonsai: Sky }).__bonsai.debug.sky({}).look.rain)

  await page.getByTestId('bonsai-care').click()
  await expect(page.getByTestId('bonsai-weather-auto')).toHaveClass(/seg--on/)
  await page.getByTestId('bonsai-weather-rain').click()
  await expect.poll(weather).toBe('rain')
  await expect(page.getByTestId('bonsai-weather-rain')).toHaveClass(/seg--on/)
  // It comes on over a while, not at once; the debug hook settles it.
  await expect.poll(rain).toBeGreaterThan(0.5)
  // The hour moves the sun.
  await page.getByTestId('bonsai-hour').fill('17')
  await expect.poll(() => page.evaluate(() => (window as unknown as { __bonsai: Sky }).__bonsai.state.hour)).toBe(17)
  // The ? beside it tells of the season's weather.
  await page.getByTestId('bonsai-weather-about').click()
  await expect(page.getByTestId('bonsai-about')).toBeVisible()

  await page.waitForTimeout(1500)
  await page.reload()
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  await expect.poll(weather).toBe('rain')
  expect(errors).toEqual([])
})

test('snow settles on a tree standing out on the bench, and not on one indoors', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const ids = await page.evaluate(() => {
    const g = (window as unknown as { __bonsai: Sky }).__bonsai
    const pine = g.state.trees.find(t => t.species === 'pine')
    const other = g.state.trees.find(t => t.where === 'table' && t !== pine)
    return { pine: pine?.id ?? -1, inside: other?.id ?? -1 }
  })
  expect(ids.pine).toBeGreaterThan(-1)
  await page.evaluate(id => (window as unknown as { __bonsai: Sky }).__bonsai.sendTree(id, 'bench'), ids.pine)
  await expect.poll(() => page.evaluate(id => (window as unknown as { __bonsai: Sky }).__bonsai.state.trees.find(t => t.id === id)?.where, ids.pine)).toBe('bench')
  // Winter, snowing; look at the pine.
  await page.evaluate(id => { const g = (window as unknown as { __bonsai: Sky }).__bonsai; g.debug.sky({ day: 100, hour: 11, weather: 'snow' }); g.debug.lookAt(id, 2.4) }, ids.pine)
  const snowOn = (id: number) => page.evaluate(i => (window as unknown as { __bonsai: Sky }).__bonsai.debug.treeSnow(i), id)
  // Caps appear and grow in number as it falls, and flakes are seen landing.
  await expect.poll(async () => (await snowOn(ids.pine))?.caps ?? 0, { timeout: 30_000 }).toBeGreaterThan(0)
  const first = (await snowOn(ids.pine))?.caps ?? 0
  await expect.poll(async () => (await snowOn(ids.pine))?.caps ?? 0, { timeout: 40_000 }).toBeGreaterThan(first + 50)
  expect((await snowOn(ids.pine))?.landed ?? 0).toBeGreaterThan(0)
  // The tree on the table, indoors, has none.
  expect((await snowOn(ids.inside))?.caps ?? 0).toBe(0)
  expect(errors).toEqual([])
})

type Hearth = {
  debug: {
    stand(x: number, z: number, yaw: number, pitch?: number, kneel?: boolean): void
    eye(): { x: number, y: number, z: number }
    house(): { here: string, shown: string[], underfoot: string | null, doors: Record<string, number> }
  }
}

test('in at the lattice door, shoes off at the step, through to the kitchen and on into the living room', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const view = page.viewportSize() ?? { width: 1280, height: 720 }
  const stand = (x: number, z: number, yaw: number, pitch: number) =>
    page.evaluate(([x, z, yaw, pitch]) => (window as unknown as { __bonsai: Hearth }).__bonsai.debug.stand(x, z, yaw, pitch), [x, z, yaw, pitch] as const)
  const house = () => page.evaluate(() => (window as unknown as { __bonsai: Hearth }).__bonsai.debug.house())
  /** Walk forward for a while, noting what is underfoot and where the eye is. */
  const walk = async (ms: number) => {
    const ground: string[] = []; const places: string[] = []
    await page.keyboard.down('w')
    for (let t = 0; t < ms; t += 250) {
      await page.waitForTimeout(250)
      const h = await house()
      ground.push(h.underfoot ?? ''); places.push(h.here)
    }
    await page.keyboard.up('w')
    return { ground, places }
  }

  await test.step('on the stepping stones, E slides the lattice door, and the walk goes in over the earth floor and up onto the boards', async () => {
    // Outside, by the last stone before the door (the house is built in idle time; ask again until it is there).
    await expect.poll(async () => { await stand(19.6, -1.5, Math.PI / 2, -0.1); return (await house()).here }, { timeout: 30_000 }).toBe('north')
    await page.mouse.move(view.width / 2, view.height / 2)
    await page.keyboard.press('e')
    await expect.poll(async () => (await house()).doors.genkan).toBe(1)
    const { ground, places } = await walk(7000)
    expect(places).toContain('genkan')
    expect(ground).toContain('earth')
    expect(ground[ground.length - 1]).toBe('boards')
    expect((await house()).here).toBe('genkan')
  })

  await test.step('from the hall, E slides the board door, and the walk goes on into the kitchen', async () => {
    await stand(13.55, -1.3, Math.PI, -0.1)
    await page.mouse.move(view.width / 2, view.height / 2)
    await page.keyboard.press('e')
    await expect.poll(async () => (await house()).doors.genkanDaidokoro).toBe(1)
    const { places } = await walk(2500)
    expect(places[places.length - 1]).toBe('daidokoro')
  })

  await test.step('from the kitchen boards, E slides the fusuma, and the walk goes into the living room', async () => {
    await stand(13.5, 1.3, Math.PI / 2, -0.1)
    await page.mouse.move(view.width / 2, view.height / 2)
    await page.keyboard.press('e')
    await expect.poll(async () => (await house()).doors.chanomaDaidokoro).toBe(1)
    const { places, ground } = await walk(2500)
    expect(places[places.length - 1]).toBe('chanoma')
    expect(ground[ground.length - 1]).toBe('tatami')
  })

  await test.step('a shut door keeps the walker in', async () => {
    await stand(13.5, 1.3, Math.PI / 2, -0.1)
    await page.mouse.move(view.width / 2, view.height / 2)
    await page.keyboard.press('e')
    await expect.poll(async () => (await house()).doors.chanomaDaidokoro).toBe(0)
    const { places } = await walk(1500)
    expect(places).not.toContain('chanoma')
  })
  expect(errors).toEqual([])
})

test('up the shikidai and through every door of the new wing, the bath, the court and the yard, and back', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(300_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const view = page.viewportSize() ?? { width: 1280, height: 720 }
  const stand = (x: number, z: number, yaw: number) =>
    page.evaluate(([x, z, yaw]) => (window as unknown as { __bonsai: Hearth }).__bonsai.debug.stand(x, z, yaw, -0.1), [x, z, yaw] as const)
  const house = () => page.evaluate(() => (window as unknown as { __bonsai: Hearth }).__bonsai.debug.house())
  const eye = () => page.evaluate(() => (window as unknown as { __bonsai: Hearth }).__bonsai.debug.eye())
  const PI = Math.PI
  // Each door: where to stand on its first side, the way to face (yaw 0 looks toward -z, π/2 toward -x), and the places either side.
  // A door between two parts of one place (the bath's, the toilet's) is checked by which side of its line the walk ends.
  const doors: Array<{ id: string, line: number, at: [number, number], yaw: number, from: string, to: string }> = [
    { id: 'shikidai', line: -5.06, at: [16.25, -3.4], yaw: 0, from: 'genkan', to: 'roka' },
    { id: 'toritsugiRoka', line: 15.06, at: [16.4, -6.4], yaw: PI / 2, from: 'roka', to: 'toritsugi' },
    { id: 'toritsugiTsugi', line: -10, at: [13.76, -8.7], yaw: 0, from: 'toritsugi', to: 'tsuginoma' },
    { id: 'tsuginomaRoka', line: 15.06, at: [13.7, -13.74], yaw: -PI / 2, from: 'tsuginoma', to: 'roka' },
    { id: 'higashiToritsugi', line: 4.94, at: [6.3, -5.6], yaw: PI / 2, from: 'toritsugi', to: 'higashi' },
    { id: 'tsuginomaEn', line: 4.94, at: [3.8, -15], yaw: -PI / 2, from: 'higashi', to: 'tsuginoma' },
    { id: 'ranmaA', line: -20, at: [8.76, -18.7], yaw: 0, from: 'tsuginoma', to: 'butsuma' },
    { id: 'ranmaB', line: -20, at: [13.76, -21.3], yaw: PI, from: 'butsuma', to: 'tsuginoma' },
    { id: 'butsumaEn', line: 4.94, at: [6.3, -23.75], yaw: PI / 2, from: 'butsuma', to: 'higashi' },
    { id: 'butsumaNando', line: -27.5, at: [11.85, -26.2], yaw: 0, from: 'butsuma', to: 'nando' },
    { id: 'nandoSagyo', line: 10, at: [11.3, -32.2], yaw: PI / 2, from: 'nando', to: 'sagyoba' },
    { id: 'enSagyo', line: -27.5, at: [4.45, -26.2], yaw: 0, from: 'higashi', to: 'sagyoba' },
    { id: 'datsui', line: -25, at: [16.87, -23.7], yaw: 0, from: 'roka', to: 'furo' },
    { id: 'yudono', line: -30, at: [17, -28.7], yaw: 0, from: 'furo', to: 'furo' },
    { id: 'benjo', line: -25, at: [19.18, -26.3], yaw: PI, from: 'furo', to: 'furo' },
    { id: 'shiori2', line: -5, at: [-6.3, -8.07], yaw: -PI / 2, from: 'south', to: 'naka' },
    { id: 'nakaYard', line: -27.5, at: [-3.5, -26.2], yaw: 0, from: 'naka', to: 'yard' },
    { id: 'higashiS', line: -5, at: [-6.3, -5.58], yaw: -PI / 2, from: 'south', to: 'higashi' },
    { id: 'higashiNaka', line: -6.9, at: [0.5, -5.8], yaw: 0, from: 'higashi', to: 'naka' }
  ]
  /** Hold W until the eye is past the door's line by a step and more, or the time is up; where the walk ended. */
  const through = async (line: { axis: 'x' | 'z', line: number }, sign: number, ms: number) => {
    await page.keyboard.down('w')
    const end = Date.now() + ms
    let p = await eye()
    while (Date.now() < end) {
      await page.waitForTimeout(150)
      p = await eye()
      if (((line.axis === 'x' ? p.z : p.x) - line.line) * sign > 1.3) { break }
    }
    await page.keyboard.up('w')
    await page.waitForTimeout(150)
    return p
  }
  // The door's line, and which way along it the walk goes: facing along z, the door lies across z (an 'x' door).
  const lineOf = (d: typeof doors[number]) => Math.abs(Math.cos(d.yaw)) > 0.5
    ? { axis: 'x' as const, line: d.line, sign: -Math.sign(Math.cos(d.yaw)) }
    : { axis: 'z' as const, line: d.line, sign: -Math.sign(Math.sin(d.yaw)) }

  // The rest of the house, and then the wing, are built in idle time: standing in it builds it at once.
  await expect.poll(async () => { await stand(16.25, -3.4, 0); return (await house()).here }, { timeout: 30_000 }).toBe('genkan')
  // The car stands under its carport (layout.ts `PARKED`, yard.ts); the truck, by the workroom's doors, is put out on the road
  // for this walk, as a driver might leave it, so the doors on that side are clear.
  await expect.poll(() => page.evaluate(() => {
    const drive = (window as unknown as { __bonsai: { drive?: { place(s: unknown): void, poses(): { crown: number[] } } } }).__bonsai.drive
    if (!drive) { return false }
    drive.place({ crown: [14, -44.5, 0.02], kei: [30, -5, 0], last: 'crown' })
    return Math.abs((drive.poses().crown[1] as number) + 44.5) < 0.5
  }), { timeout: 30_000 }).toBe(true)
  for (const d of doors) {
    await test.step(`${d.id}: from ${d.from} into ${d.to}, and back`, async () => {
      const l = lineOf(d)
      await stand(d.at[0], d.at[1], d.yaw)
      await expect.poll(async () => (await house()).here, { timeout: 10_000 }).toBe(d.from)
      await page.mouse.move(view.width / 2, view.height / 2)
      if ((await house()).doors[d.id] !== 1) {
        await page.keyboard.press('e')
        await expect.poll(async () => (await house()).doors[d.id], { timeout: 15_000 }).toBe(1)
      }
      const p = await through(l, l.sign, 4000)
      expect(((l.axis === 'x' ? p.z : p.x) - l.line) * l.sign, `${d.id}: through`).toBeGreaterThan(1.0)
      await expect.poll(async () => (await house()).here, { timeout: 10_000 }).toBe(d.to)
      // Turn round where the walk ended, and go back the same way.
      await stand(p.x, p.z, d.yaw + PI)
      const q = await through(l, -l.sign, 4000)
      expect(((l.axis === 'x' ? q.z : q.x) - l.line) * -l.sign, `${d.id}: back`).toBeGreaterThan(1.0)
      await expect.poll(async () => (await house()).here, { timeout: 10_000 }).toBe(d.from)
    })
  }
  await test.step('the new rooms are drawn only from where they can be seen: none of them from the table\'s room', async () => {
    await stand(-2.5, 2.5, 0.7)
    await page.waitForTimeout(400)
    const shown = (await house()).shown
    for (const z of ['higashi', 'toritsugi', 'tsuginoma', 'butsuma', 'nando', 'sagyoba', 'roka', 'furo', 'naka', 'yard']) { expect(shown).not.toContain(z) }
  })
  expect(errors).toEqual([])
})

type Looking = {
  feet: { yaw: number, pitch: number }
  debug: {
    stand(x: number, z: number, yaw: number, pitch?: number, kneel?: boolean): void
    eye(): { x: number, y: number, z: number }
  }
}

test('I, J, K and L turn the head at an even rate, beside W, A, S and D', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const view = page.viewportSize() ?? { width: 1280, height: 720 }
  const stand = (x: number, z: number, yaw: number, pitch: number) =>
    page.evaluate(([x, z, yaw, pitch]) => (window as unknown as { __bonsai: Looking }).__bonsai.debug.stand(x, z, yaw, pitch), [x, z, yaw, pitch] as const)
  const head = () => page.evaluate(() => { const f = (window as unknown as { __bonsai: Looking }).__bonsai.feet; return { yaw: f.yaw, pitch: f.pitch } })
  const eye = () => page.evaluate(() => (window as unknown as { __bonsai: Looking }).__bonsai.debug.eye())
  const deg = (r: number) => r * 180 / Math.PI

  // The land and the rest of the house are still being built for a while after the water shows, and a held
  // key turns less while frames are long: wait until everything stands.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __bonsai: { debug: { settled(): boolean } } }).__bonsai.debug.settled()), { timeout: 60_000 }).toBe(true)

  // On open tatami in the bonsai room, facing across it.
  await stand(-3.6, 3.6, -Math.PI / 2, 0)
  await page.mouse.move(view.width / 2, view.height / 2)
  await page.waitForTimeout(200)

  await test.step('L held for half a second turns the head right by about 45 degrees', async () => {
    const from = await head()
    await page.keyboard.down('KeyL')
    await page.waitForTimeout(500)
    await page.keyboard.up('KeyL')
    await page.waitForTimeout(300)
    const turned = deg(from.yaw - (await head()).yaw)
    // About 90 degrees a second, less the moment it takes to come up to that.
    expect(turned).toBeGreaterThan(28)
    expect(turned).toBeLessThan(65)
  })

  await test.step('I raises the head, and it stops where dragging stops', async () => {
    const from = await head()
    await page.keyboard.down('KeyI')
    await page.waitForTimeout(400)
    expect((await head()).pitch).toBeGreaterThan(from.pitch + 0.2)
    await page.waitForTimeout(2000)
    await page.keyboard.up('KeyI')
    expect((await head()).pitch).toBeCloseTo(1.1, 3)
  })

  await test.step('W with J held walks and turns at once', async () => {
    await stand(-3.6, 3.6, -Math.PI / 2, 0)
    // The eye follows the feet on the next frame drawn.
    await page.waitForTimeout(200)
    const from = await head(); const at = await eye()
    await page.keyboard.down('KeyW')
    await page.keyboard.down('KeyJ')
    await page.waitForTimeout(600)
    await page.keyboard.up('KeyJ')
    await page.keyboard.up('KeyW')
    await page.waitForTimeout(300)
    const to = await eye()
    expect(Math.hypot(to.x - at.x, to.z - at.z)).toBeGreaterThan(0.8)
    expect(deg((await head()).yaw - from.yaw)).toBeGreaterThan(30)
  })
  expect(errors).toEqual([])
})

// What is this? on foot: a right-click (as at the table) on the scroll in the
// bonsai room, and on the snow-viewing lantern in the pond garden. Each card
// shows the thing; each way of closing it lets its renderer go.
test('what is this? on foot in the bonsai room and in the pond garden', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const stand = (x: number, z: number, yaw: number, pitch: number) =>
    page.evaluate(([x, z, yaw, pitch]) => (window as unknown as { __bonsai: Asking }).__bonsai.debug.stand(x, z, yaw, pitch), [x, z, yaw, pitch] as const)
  const find = async (key: string) => {
    await expect.poll(() => page.evaluate(k => (window as unknown as { __bonsai: Asking }).__bonsai.debug.find(k), key), { timeout: 30_000 }).not.toBeNull()
    return await page.evaluate(k => (window as unknown as { __bonsai: Asking }).__bonsai.debug.find(k), key) as { x: number, y: number }
  }
  const live = () => page.evaluate(() => (window as unknown as { __bonsai: Asking }).__bonsai.debug.lookLive())

  await test.step('on foot in the bonsai room, a right-click on the scroll', async () => {
    await stand(-1.5, 1.5, 0.15, 0.05)
    const at = await find('scroll')
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await expect(page.getByTestId('bonsai-about')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByTestId('bonsai-about').locator('h3')).toHaveText('Hanging scroll')
    await expect(page.getByTestId('bonsai-about-reading')).toContainText('かけじく')
    await card(page)
    await page.getByTestId('bonsai-about-close').click()
    await expect(page.getByTestId('bonsai-about')).toBeHidden()
    expect(await live()).toBe(0)
  })

  await test.step('in the pond garden, a right-click on the lantern', async () => {
    await page.evaluate(() => (window as unknown as { __bonsai: { debug: { sky(o: object): void } } }).__bonsai.debug.sky({ hour: 11, weather: 'clear' }))
    await stand(2.5, 6.3, Math.PI, -0.38)
    const at = await find('yukimi')
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await expect(page.getByTestId('bonsai-about')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByTestId('bonsai-about').locator('h3')).toHaveText('Snow-viewing lantern')
    await card(page)
    // A click outside the card closes it.
    await page.mouse.click(4, 4)
    await expect(page.getByTestId('bonsai-about')).toBeHidden()
    expect(await live()).toBe(0)
  })
  expect(errors).toEqual([])
})

// The card's view on things of every size: a tool on the table stands alone;
// twenty cards opened and closed on it leave the main renderer holding what
// it held, and no view alive; a garden pine stands beside a ranging pole, and
// holds still in the card while its twin in the garden sways.
test('what is this? a sense of size, stillness, and nothing kept', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(180_000)
  type Main = { renderer: { info: { memory: { geometries: number, textures: number } } }, closeAbout(): void, setWalk(on: boolean): void, state: { walk: boolean } }
  type G = { __bonsai: Asking & Main & { debug: { askAt(x: number, y: number): string | null, sky(o: object): void } } }
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  await page.evaluate(() => (window as unknown as G).__bonsai.debug.sky({ hour: 11, weather: 'clear' }))
  // The rest of the house and the land go on being built for a while, and their textures would be counted as kept.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __bonsai: { debug: { settled(): boolean } } }).__bonsai.debug.settled()), { timeout: 60_000 }).toBe(true)
  await page.waitForTimeout(1500)
  /** Ask about a thing with this key from where one stands now (as a right-click on it would); its card's view, ready. Found once, then asked at the same place. */
  let found: { key: string, x: number, y: number } | null = null
  const ask = async (key: string) => {
    if (found?.key !== key) {
      await expect.poll(() => page.evaluate(k => (window as unknown as G).__bonsai.debug.find(k), key), { timeout: 30_000 }).not.toBeNull()
      found = await page.evaluate((k) => {
        const g = (window as unknown as G & { __bonsai: { renderer: { domElement: HTMLCanvasElement } } }).__bonsai
        const at = g.debug.find(k) as { x: number, y: number }
        const c = g.renderer.domElement.getBoundingClientRect()
        return { key: k, x: (at.x - c.left) / c.width * 2 - 1, y: 1 - (at.y - c.top) / c.height * 2 }
      }, key)
    }
    const at = found as { x: number, y: number }
    expect(await page.evaluate(([x, y]) => (window as unknown as G).__bonsai.debug.askAt(x, y), [at.x, at.y] as const)).toBe(key)
    await expect(page.getByTestId('bonsai-about-view')).toBeVisible({ timeout: 10_000 })
    return await look(page)
  }
  const close = () => page.evaluate(() => (window as unknown as G).__bonsai.closeAbout())

  await test.step('a tool on the table is small enough to hold: no pole', async () => {
    expect((await ask('saw')).pole).toBe(false)
    await close()
  })

  await test.step('twenty cards opened and closed keep nothing', async () => {
    const memory = () => page.evaluate(() => ({ ...(window as unknown as G).__bonsai.renderer.info.memory }))
    // Once first, so that anything made once for good (a shader, a baked surface) is made.
    await ask('saw'); await close()
    await page.waitForTimeout(500)
    const before = await memory()
    let held: Look['memory'] | null = null
    for (let i = 0; i < 20; i++) {
      const l = await ask('saw')
      // Each view holds the same, and lets all of it go.
      if (held) { expect(l.memory).toEqual(held) }
      held = l.memory
      await close()
      expect(await page.evaluate(() => (window as unknown as G).__bonsai.debug.lookLive())).toBe(0)
    }
    await page.waitForTimeout(500)
    expect(await memory()).toEqual(before)
  })
  await test.step('a garden pine stands beside the pole, and is still in the card', async () => {
    await page.evaluate(() => (window as unknown as G).__bonsai.debug.stand(-6.5, 2, 3.14, 0.2))
    await page.waitForTimeout(1500)
    const l = await ask('matsu')
    expect(l.pole).toBe(true)
    await page.getByTestId('bonsai-about-reset').click()
    await page.waitForTimeout(400)
    const a = (await look(page)).print
    await page.waitForTimeout(1500)
    expect((await look(page)).print).toBe(a)
    await close()
  })

  expect(errors).toEqual([])
})

test('the table draws the same after a trip into the air and back', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(120_000)
  type Perf = {
    setSpeed(v: number): void
    debug: { quality(hold: boolean): unknown, orbit(speed: number): void, settled(): boolean, perfReset(): void, perf(): { calls: number }, eye(): { x: number, y: number, z: number } }
  }
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  await page.evaluate(() => { const g = (window as unknown as { __bonsai: Perf }).__bonsai; g.setSpeed(0); g.debug.quality(true); g.debug.orbit(0) })
  await expect.poll(() => page.evaluate(() => (window as unknown as { __bonsai: Perf }).__bonsai.debug.settled()), { timeout: 60_000 }).toBe(true)
  await page.waitForTimeout(1500)
  /** The worst frame's draw calls over a second and a half. */
  const calls = async () => {
    await page.evaluate(() => (window as unknown as { __bonsai: Perf }).__bonsai.debug.perfReset())
    await page.waitForTimeout(1500)
    return page.evaluate(() => (window as unknown as { __bonsai: Perf }).__bonsai.debug.perf().calls)
  }
  const eye = () => page.evaluate(() => (window as unknown as { __bonsai: Perf }).__bonsai.debug.eye())
  const start = await eye()
  const before = await calls()
  const above = page.getByTestId('bonsai-aerial')
  await above.click()
  await expect.poll(async () => (await eye()).y, { timeout: 20_000 }).toBeGreaterThan(start.y + 40)
  await above.click()
  // Down by the way it went up, to the very view it left.
  await expect.poll(async () => { const e = await eye(); return Math.hypot(e.x - start.x, e.y - start.y, e.z - start.z) }, { timeout: 20_000 }).toBeLessThan(0.01)
  await page.waitForTimeout(1000)
  const after = await calls()
  // Nothing shown for the air is left drawn: the same calls, give or take the mirror's flicker.
  expect(Math.abs(after - before)).toBeLessThanOrEqual(6)
})

// The garden's own trees (collection.ts): drawn cheaply from afar and in full
// close to, one can be picked up and carried in to the table, where it is a
// working tree and is saved; a garden saved before they existed still loads.
type Collected = {
  state: { trees: Array<{ id: number, where: string, slot: number }> }
  removeTree(id: number): void
  save(): Promise<boolean>
  debug: {
    stand(x: number, z: number, yaw: number, pitch?: number, kneel?: boolean): void
    aim(): { kind: string, id?: number | string, spot?: string } | null
    carrying(): number
    settled(): boolean
    collection(): Array<{ id: string, full: boolean, cheap: boolean, hidden: boolean, taken: boolean }>
  }
}

test('a collection tree is cheap from afar and full close to, is carried to the table and kept, and an old save still loads', async ({ page, context }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const g = (p: Page) => ({
    settled: () => p.evaluate(() => (window as unknown as { __bonsai: Collected }).__bonsai.debug.settled()),
    tree: (id: string) => p.evaluate(i => (window as unknown as { __bonsai: Collected }).__bonsai.debug.collection().find(c => c.id === i), id),
    trees: () => p.evaluate(() => (window as unknown as { __bonsai: Collected }).__bonsai.state.trees.map(t => ({ id: t.id, where: t.where, slot: t.slot })))
  })
  const here = g(page)
  const stand = (x: number, z: number, yaw: number, pitch: number) =>
    page.evaluate(([x, z, yaw, pitch]) => (window as unknown as { __bonsai: Collected }).__bonsai.debug.stand(x, z, yaw, pitch), [x, z, yaw, pitch] as const)
  const aim = () => page.evaluate(() => (window as unknown as { __bonsai: Collected }).__bonsai.debug.aim())
  const carrying = () => page.evaluate(() => (window as unknown as { __bonsai: Collected }).__bonsai.debug.carrying())
  await expect.poll(here.settled, { timeout: 60_000 }).toBe(true)

  // The garden as it is before anything is taken, saved as the version before the collection was.
  const old = await page.evaluate(async () => {
    const b = (window as unknown as { __bonsai: Collected }).__bonsai
    await b.save()
    return localStorage.getItem('bonsai-garden-v2') ?? ''
  })
  const v4 = JSON.parse(old) as { v: number, at: number, taken?: string[], trees: Array<{ id: number, spot: string }> }
  expect(v4.v).toBe(6)
  delete v4.taken
  v4.v = 4

  await test.step('from the veranda the bench trees are cheap; at the bench the nearest is drawn in full', async () => {
    await stand(2.5, 6.3, Math.PI, -0.38)
    await expect.poll(async () => (await here.tree('tana-1'))?.full).toBe(false)
    expect((await here.tree('tana-1'))?.cheap).toBe(true)
    await stand(16.4, 10.8, -Math.PI / 2, -0.55)
    await expect.poll(async () => (await here.tree('tana-1'))?.full, { timeout: 20_000 }).toBe(true)
  })

  let id = -1
  await test.step('E picks it up: it is a working tree now, and its place on the bench is empty', async () => {
    // Room on the table for it.
    const first = (await here.trees()).find(t => t.where === 'table')?.id ?? -1
    await page.evaluate(i => (window as unknown as { __bonsai: Collected }).__bonsai.removeTree(i), first)
    await page.mouse.move(640, 360)
    await expect.poll(async () => { const a = await aim(); return a?.kind === 'take' ? a.id : '' }, { timeout: 10_000 }).toBe('tana-1')
    await page.keyboard.press('e')
    await expect.poll(carrying).toBeGreaterThan(0)
    id = await carrying()
    expect((await here.tree('tana-1'))?.taken).toBe(true)
    expect((await here.tree('tana-1'))?.hidden).toBe(true)
  })

  await test.step('carried in to the table and set down there', async () => {
    await stand(0, 2.3, 0, -0.7)
    await expect.poll(async () => { const a = await aim(); return a?.kind === 'set' ? a.spot ?? '' : '' }, { timeout: 10_000 }).toMatch(/^table/)
    await page.keyboard.press('e')
    await expect.poll(carrying).toBe(-1)
    await expect.poll(async () => (await here.trees()).find(t => t.id === id)?.where).toBe('table')
  })

  await test.step('after a reload it is still on the table, and the bench place still empty', async () => {
    await page.evaluate(() => (window as unknown as { __bonsai: Collected }).__bonsai.save())
    await page.reload()
    await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
    await expect.poll(async () => (await here.trees()).find(t => t.id === id)?.where).toBe('table')
    await expect.poll(async () => (await here.tree('tana-1'))?.taken).toBe(true)
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bonsai-garden-v2') ?? '{}') as { v?: number, taken?: string[] })
    expect(saved.v).toBe(6)
    expect(saved.taken).toContain('tana-1')
  })
  expect(errors).toEqual([])

  await test.step('a garden saved before the collection loads with its trees where they were, and the collection whole', async () => {
    await page.close()
    const older = await context.newPage()
    const errs: string[] = []
    older.on('pageerror', error => errs.push(error.message))
    // Put the old save in place before the page reads it, and newer than the copy in IndexedDB.
    await older.addInitScript((d) => {
      if (sessionStorage.getItem('planted')) { return }
      sessionStorage.setItem('planted', '1')
      localStorage.setItem('bonsai-garden-v2', JSON.stringify({ ...JSON.parse(d), at: Date.now() + 1e9 }))
    }, JSON.stringify(v4))
    await older.goto('./?notour')
    await expect(older.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
    const there = g(older)
    const trees = await there.trees()
    expect(trees.map(t => t.id).sort()).toEqual(v4.trees.map(t => t.id).sort())
    for (const t of v4.trees) { expect(trees.find(o => o.id === t.id)?.where).toBe(t.spot.split(':')[0]) }
    await expect.poll(async () => (await there.tree('tana-1'))?.taken).toBe(false)
    expect(errs).toEqual([])
  })
})

type Outside = {
  feet: { x: number, z: number, y: number, yaw: number }
  debug: {
    stand(x: number, z: number, yaw: number, pitch?: number, kneel?: boolean): void
    door(id: string, open: number): void
    eye(): { x: number, y: number, z: number }
    house(): { here: string, underfoot: string | null, built: boolean }
    land(): unknown
  }
}

test('out of the gate, along the road and across the yard to the Crown, the eye on the ground all the way', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const hook = () => page.evaluate(() => {
    const b = (window as unknown as { __bonsai: Outside }).__bonsai
    return { ...b.debug.eye(), feet: b.feet.y, here: b.debug.house().here, underfoot: b.debug.house().underfoot }
  })
  const face = (yaw: number) => page.evaluate((yaw) => { (window as unknown as { __bonsai: Outside }).__bonsai.feet.yaw = yaw }, yaw)
  /** Hold W for a while, noting the eye's height above the ground under it each quarter second. */
  const walk = async (ms: number) => {
    const rows: Array<{ x: number, y: number, z: number, feet: number, underfoot: string | null }> = []
    await page.keyboard.down('w')
    for (let t = 0; t < ms; t += 250) { await page.waitForTimeout(250); rows.push(await hook()) }
    await page.keyboard.up('w')
    return rows
  }
  // The land is built after the room; the gate stands open.
  await expect.poll(() => page.evaluate(() => { const b = (window as unknown as { __bonsai: Outside }).__bonsai; b.debug.stand(20.5, -2.6, -Math.PI / 2, -0.05); return b.debug.house().built && !!b.debug.land() }), { timeout: 60_000 }).toBe(true)
  await page.evaluate(() => (window as unknown as { __bonsai: Outside }).__bonsai.debug.door('mon', 1))
  // The outside's shaders are compiled in the background once the land is built (game.ts prewarm); that stall, a second or
  // more, is let pass before the walk is timed.
  await page.waitForTimeout(3000)
  const view = page.viewportSize() ?? { width: 1280, height: 720 }
  await page.mouse.move(view.width / 2, view.height / 2)

  await test.step('through the gate and onto the road', async () => {
    const rows = await walk(2600)
    const last = rows[rows.length - 1]!
    expect(last.x).toBeGreaterThan(27)
    expect(last.underfoot).toBe('stone')
  })
  await test.step('east along the road, climbing with it', async () => {
    const before = await hook()
    await face(0)
    const rows = await walk(3800)
    const last = rows[rows.length - 1]!
    expect(last.z).toBeLessThan(before.z - 10)
    // The road climbs to the east: the feet went up with it, and never by a jump.
    expect(last.feet).toBeGreaterThan(before.feet + 0.05)
    for (let i = 1; i < rows.length; i++) { expect(Math.abs(rows[i]!.feet - rows[i - 1]!.feet)).toBeLessThan(0.12) }
  })
  await test.step('on along the road past the end of the plot wall, to the drive-in', async () => {
    // Walked until the plot wall has ended beside the road (layout.ts PLOT_WALL: at z -38), or the road's edge stops the feet.
    await page.keyboard.down('w')
    const t0 = Date.now(); let here = await hook(); let was = here.z + 1
    while (here.z > -39.5 && Date.now() - t0 < 12_000) {
      await page.waitForTimeout(500); was = here.z; here = await hook()
      if (Math.abs(here.z - was) < 0.05) { break }
    }
    await page.keyboard.up('w')
    expect(here.z).toBeLessThan(-36)
    expect(here.underfoot).not.toBe(null)
  })
  await test.step('south off the road, down the drive-in and across the yard to the Crown, which is walked round, not through', async () => {
    // From the road's edge down the drive-in's concrete (landform.ts DRIVE_IN) into the yard, beside the carport's posts.
    await page.evaluate(() => (window as unknown as { __bonsai: Outside }).__bonsai.debug.stand(33.4, -39.8, Math.PI / 2, -0.05))
    const rows = await walk(7000)
    const last = rows[rows.length - 1]!
    expect(last.underfoot).toBe('earth')
    // Down the slope a step at a time (a quarter second's walk falls no more than the ramp's steepest one in seven): never a jump.
    for (let i = 1; i < rows.length; i++) { expect(Math.abs(rows[i]!.feet - rows[i - 1]!.feet)).toBeLessThan(0.2) }
    expect(last.x).toBeLessThan(24)
    expect(rows[0]!.feet - last.feet).toBeGreaterThan(0.4)
    // The Crown stands by the drive-in at x 14, z -44.5 (layout.ts PARKED), 4.7 m long: the walker stops at its nose or slides past it, never inside it.
    for (const r of rows) { expect(Math.abs(r.x - 14) < 6 && Math.abs(r.z + 44.5) < 2.2).toBe(false) }
    expect(Math.hypot(last.x - 14, last.z + 44.5)).toBeLessThan(12)
  })
  expect(errors).toEqual([])
})

type Driven = {
  save(): Promise<boolean>
  debug: {
    stand(x: number, z: number, yaw?: number, pitch?: number): void
    sky(s: { hour?: number, weather?: string }): void
    house(): { built: boolean }
    drive(): { car: string | null, speed: number, boarding: boolean, door: string | null, poses: Record<'crown' | 'kei', [number, number, number]> } | null
    vehicles(): Array<{ spec: { name: string } }>
  }
}

test('into the Crown by its door, thirty metres and out again; the car stays, after a reload too, and an old save puts it in the yard', async ({ page, context }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(240_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const drive = () => page.evaluate(() => (window as unknown as { __bonsai: Driven }).__bonsai.debug.drive())
  /** How far the Crown's wheels have rolled round (radians). */
  const spin = () => page.evaluate(() => {
    const v = (window as unknown as { __bonsai: Driven }).__bonsai.debug.vehicles().find(v => v.spec.name !== 'keiTruck') as unknown as { spin: number }
    return v.spin
  })
  await expect.poll(() => page.evaluate(() => { const b = (window as unknown as { __bonsai: Driven }).__bonsai; b.debug.stand(0.2, 2.9, 0, -0.1); return b.debug.house().built && !!b.debug.drive() }), { timeout: 90_000 }).toBe(true)
  const view = page.viewportSize() ?? { width: 1280, height: 720 }
  await page.mouse.move(view.width / 2, view.height / 2)
  const parked = (await drive())!.poses.crown

  await test.step('beside the driver\'s door the hint says E drives, and E gets in', async () => {
    await page.evaluate(() => { const b = (window as unknown as { __bonsai: Driven }).__bonsai; b.debug.sky({ hour: 11, weather: 'clear' }); b.debug.stand(13.6, -39.9, Math.PI, -0.1) })
    // The first frames out in the yard can be slow while the far side of the house is first drawn.
    await expect(page.getByTestId('bonsai-drive-here')).toBeVisible({ timeout: 15_000 })
    await page.keyboard.press('e')
    await expect.poll(async () => { const d = await drive(); return d?.car === 'crown' && !d.boarding }, { timeout: 10_000 }).toBe(true)
    await expect(page.getByTestId('bonsai-drive-help')).toBeVisible()
  })

  let moved: [number, number, number] = parked
  await test.step('thirty metres out of the yard and along the road: the car has gone that far and its wheels have turned', async () => {
    const before = await spin()
    // Driven as the touch pad drives (the same as W, A and D), by a hand in the page that steers round out of the drive-in and then for the road's middle.
    const path = await page.evaluate(() => new Promise<number>((resolve) => {
      const b = (window as unknown as { __bonsai: Driven & { setMove(f: number, s: number): void } }).__bonsai
      const d = b.debug as Driven['debug'] & { road(s?: number, x?: number, z?: number): { s: number, x: number, z: number } }
      const marks: Array<[number, number]> = [[24, -43.8], [29.6, -40.3], [32.6, -35.7], [33.5, -30]]
      let [px, pz] = d.drive()!.poses.crown; let gone = 0; const t0 = performance.now()
      const tick = () => {
        const r = d.drive()!; const [x, z, yaw] = r.poses.crown
        gone += Math.hypot(x - px, z - pz) / 2.5; px = x; pz = z
        if (gone > 30 || performance.now() - t0 > 40_000) {
          b.setMove(-1, 0)
          const stop = () => { if (Math.abs(d.drive()!.speed) < 0.05) { b.setMove(0, 0); resolve(gone) } else { requestAnimationFrame(stop) } }
          stop(); return
        }
        let tx: number; let tz: number
        if (marks.length && Math.hypot(marks[0]![0] - x, marks[0]![1] - z) < 4) { marks.shift() }
        if (marks.length) { [tx, tz] = marks[0]! } else { const q = d.road(d.road(undefined, x, z).s + 12); tx = q.x; tz = q.z }
        const e = Math.atan2(Math.sin(Math.atan2(-(tz - z), tx - x) - yaw), Math.cos(Math.atan2(-(tz - z), tx - x) - yaw))
        b.setMove(r.speed < (marks.length ? 3 : 6) ? 1 : 0, Math.max(-1, Math.min(1, -e * 2.2)))
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }))
    expect(path).toBeGreaterThan(30)
    moved = (await drive())!.poses.crown
    expect(Math.hypot(moved[0] - parked[0], moved[1] - parked[1]) / 2.5).toBeGreaterThan(15)
    // Rolled round as it went, by about the distance over the tyre's radius (0.3 m).
    expect(Math.abs((await spin()) - before)).toBeGreaterThan(60)
    await expect.poll(async () => Math.abs((await drive())!.speed), { timeout: 10_000 }).toBeLessThan(0.05)
  })

  await test.step('E gets out, beside the car, and the car stays where it stopped', async () => {
    await page.keyboard.press('e')
    await expect.poll(async () => (await drive())?.car ?? null, { timeout: 10_000 }).toBe(null)
    const d = (await drive())!
    expect(Math.hypot(d.poses.crown[0] - moved[0], d.poses.crown[1] - moved[1])).toBeLessThan(0.6)
    const eye = await page.evaluate(() => (window as unknown as { __bonsai: { debug: { eye(): { x: number, z: number } } } }).__bonsai.debug.eye())
    const away = Math.hypot(eye.x - d.poses.crown[0], eye.z - d.poses.crown[1])
    expect(away).toBeGreaterThan(1.5)
    expect(away).toBeLessThan(6)
    moved = d.poses.crown
  })

  await test.step('after a reload the car is where it was left', async () => {
    await page.evaluate(() => (window as unknown as { __bonsai: Driven }).__bonsai.save())
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bonsai-garden-v2') ?? '{}') as { v?: number, cars?: { crown: number[] } })
    expect(saved.v).toBe(6)
    expect(saved.cars?.crown[0]).toBeCloseTo(moved[0], 1)
    await page.reload()
    await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
    await expect.poll(async () => { const p = (await drive())?.poses.crown; return p ? Math.hypot(p[0] - moved[0], p[1] - moved[1]) : 99 }, { timeout: 90_000 }).toBeLessThan(0.2)
  })

  await test.step('a garden saved before the cars were remembered loads, with both in their places in the yard', async () => {
    const old = await page.evaluate(() => {
      const d = JSON.parse(localStorage.getItem('bonsai-garden-v2') ?? '{}') as { v: number, cars?: unknown }
      delete d.cars; d.v = 5
      return JSON.stringify(d)
    })
    await page.close()
    const older = await context.newPage()
    older.on('pageerror', error => errors.push(error.message))
    // Put the old save in place before the page reads it, and newer than the copy in IndexedDB.
    await older.addInitScript((d) => {
      if (sessionStorage.getItem('planted')) { return }
      sessionStorage.setItem('planted', '1')
      localStorage.setItem('bonsai-garden-v2', JSON.stringify({ ...JSON.parse(d), at: Date.now() + 1e9 }))
    }, old)
    await older.goto('./?notour')
    await expect(older.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
    await expect.poll(async () => {
      const p = (await older.evaluate(() => (window as unknown as { __bonsai: Driven }).__bonsai.debug.drive()))?.poses.crown
      return p ? Math.hypot(p[0] - parked[0], p[1] - parked[1]) : 99
    }, { timeout: 90_000 }).toBeLessThan(0.05)
  })
  expect(errors).toEqual([])
})

test('both vehicles drive from their places in the yard up the drive-in to the road, and back down into the yard', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(300_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  type Pilot = Driven & { setMove(f: number, s: number): void, debug: Driven['debug'] & { getIn(id: string): void, getOut(): void, road(s?: number, x?: number, z?: number): { x: number, z: number } } }
  await expect.poll(() => page.evaluate(() => { const b = (window as unknown as { __bonsai: Driven }).__bonsai; b.debug.stand(20, -36, Math.PI / 2, -0.1); return b.debug.house().built && !!b.debug.drive() }), { timeout: 90_000 }).toBe(true)
  await page.evaluate(() => (window as unknown as { __bonsai: Driven }).__bonsai.debug.sky({ hour: 11, weather: 'clear' }))
  /**
   * One leg through points, forward (`back` false) or backward, the rear leading: steered as the touch pad steers.
   * Resolves with where the car stopped and whether it got through them all.
   */
  const leg = (car: string, points: Array<[number, number]>, back: boolean, ms = 60_000, near = 3.2) => page.evaluate(({ car, points, back, ms, near }) => new Promise<{ x: number, z: number, done: boolean }>((resolve) => {
    const b = (window as unknown as { __bonsai: Pilot }).__bonsai; const d = b.debug
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
    const t0 = performance.now()
    const tick = () => {
      const r = d.drive()!; const [x, z, yaw] = r.poses[car as 'crown' | 'kei']; const v = r.speed
      if (points.length && Math.hypot(points[0]![0] - x, points[0]![1] - z) < (points.length === 1 ? 1.6 : near)) { points.shift() }
      if (!points.length || performance.now() - t0 > ms) {
        const stop = () => { const s = d.drive()!.speed; if (Math.abs(s) < 0.05) { b.setMove(0, 0); resolve({ x, z, done: !points.length }) } else { b.setMove(s > 0 ? -1 : 1, 0); requestAnimationFrame(stop) } }
        stop(); return
      }
      const [tx, tz] = points[0]!
      const want = Math.atan2(-(tz - z), tx - x)
      const e = wrap(want - (back ? yaw + Math.PI : yaw))
      const side = Math.max(-1, Math.min(1, (back ? 1 : -1) * e * (near < 3 && !back ? 6 : 2.2)))
      const speed = (back ? 1.8 : near < 3 ? 2 : 3) * Math.max(0.4, 1 - Math.abs(e))
      const fwd = back ? (v > -speed + 0.25 ? -1 : v < -speed - 1 ? 1 : 0) : (v < speed - 0.25 ? 1 : v > speed + 1 ? -1 : 0)
      b.setMove(fwd, side)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }), { car, points, back, ms, near })
  const onRoad = (x: number, z: number) => page.evaluate(([x, z]) => { const p = (window as unknown as { __bonsai: Pilot }).__bonsai.debug.road(undefined, x, z); return Math.hypot(p.x - x, p.z - z) }, [x, z])
  /** A point on the road's middle, `s` along it (east is the lower `s`). */
  const roadAt = (s: number) => page.evaluate((s) => { const p = (window as unknown as { __bonsai: Pilot }).__bonsai.debug.road(s); return [p.x, p.z] as [number, number] }, s)
  const sAt = (x: number, z: number) => page.evaluate(([x, z]) => ((window as unknown as { __bonsai: Pilot }).__bonsai.debug.road(undefined, x, z) as unknown as { s: number }).s, [x, z])
  const mouth = await sAt(31, -40)
  const east = await roadAt(mouth - 9); const east2 = await roadAt(mouth - 14); const above = await roadAt(mouth + 3)
  // Out of the yard, up the drive-in and right onto the road, going east; then backed the way it came, down the drive-in
  // into the yard, the rear leading, as a driver puts a car away to drive out nose first.
  const routes: Record<'crown' | 'kei', { first?: Array<[number, number]>, out: Array<[number, number]>, back: Array<[number, number]>, home?: Array<[number, number]> }> = {
    // The car under its carport, nose to the drive-in.
    crown: { out: [[24, -43.8], [29.5, -44.2], east, east2], back: [east, [29.5, -44.2], [24.5, -43.9], [19, -44.4], [15, -44.5]] },
    // The truck by the workroom's doors: backed round, its nose brought toward the lane, then along it to the drive-in;
    // home, backed up the road past the drive-in and down it nose first, round into the lane.
    kei: { first: [[-8.7, -30.5]], out: [[-6, -36], [-2, -38.2], [4, -38.1], [10, -38.6], [15, -38.8], [17, -38.95], [19, -39.3], [21, -40], [23, -40.9], [25.5, -42.3], [28.5, -43.6], east, east2], back: [east, above], home: [[30, -41.6], [27.8, -42.4], [25.5, -41.5], [23, -40.4], [21, -39.8], [19, -39.2], [17, -38.9], [15, -38.8], [10, -38.6]] }
  }
  // The truck first: its way runs past the carport's end, where the car, backed in, may stand a little further out.
  for (const car of ['kei', 'crown'] as const) {
    await test.step(`the ${car}: up to the road and back into the yard`, async () => {
      const start = (await page.evaluate(() => (window as unknown as { __bonsai: Driven }).__bonsai.debug.drive()))!.poses[car]
      await page.evaluate((car) => (window as unknown as { __bonsai: Pilot }).__bonsai.debug.getIn(car), car)
      await expect.poll(() => page.evaluate(() => { const d = (window as unknown as { __bonsai: Driven }).__bonsai.debug.drive(); return !!d?.car && !d.boarding }), { timeout: 15_000 }).toBe(true)
      const R = routes[car]
      if (R.first) {
        const f = await leg(car, [...R.first], true, 20_000)
        expect(f.done).toBe(true)
      }
      const up = await leg(car, [...R.out], false, 60_000, car === 'kei' ? 1.2 : 3.2)
      expect(up.done).toBe(true)
      expect(await onRoad(up.x, up.z)).toBeLessThan(2.5)
      let down = await leg(car, [...R.back], true, 90_000, 3.2)
      if (R.home && down.done) { down = await leg(car, [...R.home], false, 90_000, 1.2) }
      expect(down.done).toBe(true)
      // Back in the yard, west of the drive-in's foot; the car nearly where it stood.
      expect(down.x).toBeLessThan(24)
      // The car under its carport again (layout.ts CARPORT), within a car's length of where it stood.
      if (car === 'crown') { expect(down.x > 7 && down.x < 21.5 && down.z > -47 && down.z < -42).toBe(true); expect(Math.hypot(down.x - start[0], down.z - start[1])).toBeLessThan(6) }
      await page.evaluate(() => (window as unknown as { __bonsai: Pilot }).__bonsai.debug.getOut())
      await expect.poll(() => page.evaluate(() => (window as unknown as { __bonsai: Driven }).__bonsai.debug.drive()?.car ?? null), { timeout: 10_000 }).toBe(null)
    })
  }
  expect(errors).toEqual([])
})
