import assert from 'node:assert/strict'
import { test } from 'node:test'
import HanziWriter from 'hanzi-writer'

test('Hanzi Writer refuses an out-of-order or backwards stroke before advancing', async () => {
  const listeners = {}
  const writer = HanziWriter.create({}, '十', {
    width: 200,
    height: 200,
    padding: 20,
    charDataLoader: (_, done) => done({
      strokes: ['M 100 400 L 850 400', 'M 480 800 L 480 100'],
      medians: [[[100, 400], [850, 400]], [[480, 800], [480, 100]]],
    }),
    rendererOverride: {
      HanziWriterRenderer: class { mount() {} render() {} destroy() {} },
      createRenderTarget: () => ({
        addPointerStartListener: (fn) => { listeners.start = fn },
        addPointerMoveListener: (fn) => { listeners.move = fn },
        addPointerEndListener: (fn) => { listeners.end = fn },
      }),
    },
    showOutline: false,
    strokeFadeDuration: 0,
    drawingFadeDuration: 0,
  })
  const attempted = []
  const accepted = []
  let complete
  await writer.quiz({
    acceptBackwardsStrokes: false,
    showHintAfterMisses: false,
    highlightOnComplete: false,
    onMistake: (stroke) => attempted.push([stroke.strokeNum, stroke.isBackwards]),
    onCorrectStroke: (stroke) => accepted.push(stroke.strokeNum),
    onComplete: (summary) => { complete = summary },
  })
  const { x, y, scale } = HanziWriter.getScalingTransform(200, 200, 20)
  function draw(ax, ay, bx, by) {
    const point = (cx, cy) => ({ preventDefault() {}, getPoint: () => ({ x: x + cx * scale, y: 200 - y - cy * scale }) })
    listeners.start(point(ax, ay))
    for (let n = 1; n <= 16; n++) listeners.move(point(ax + (bx - ax) * n / 16, ay + (by - ay) * n / 16))
    listeners.end()
  }
  draw(480, 800, 480, 100)
  draw(850, 400, 100, 400)
  assert.deepEqual(attempted, [[0, false], [0, true]])
  assert.deepEqual(accepted, [])
  draw(100, 400, 850, 400)
  assert.deepEqual(accepted, [0])
  draw(480, 800, 480, 100)
  assert.deepEqual(accepted, [0, 1])
  assert.equal(complete.totalMistakes, 2)
})
