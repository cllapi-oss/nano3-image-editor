// Local fake API for trying the editor without spending anything:
//   npm run mock            (listens on 127.0.0.1:8791)
//   set NANO3_API=http://127.0.0.1:8791 && npm run dev
// Images come back unchanged after 2 seconds; put "#fail" in the prompt to get an error.
// Split into layers returns 3 layers (all copies of the picture); MOCK_LAYERS_FAIL=1 makes the main line fail so you can try the official-line retry.
import http from 'node:http'

const PORT = Number(process.env.PORT || 8791)
const send = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(obj))
}
http
  .createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      if (!/^Bearer \S+/.test(req.headers.authorization || '')) return send(res, 401, { error: { message: 'invalid key' } })
      if (req.url === '/v1/models') return send(res, 200, { data: [{ id: 'Nano-Banana-3' }] })
      let j = {}
      try {
        j = JSON.parse(body || '{}')
      } catch {
        return send(res, 400, { error: { message: 'bad json' } })
      }
      if (req.url === '/v1/chat/completions') {
        const text = JSON.stringify([
          { label: '主体', box_2d: [200, 250, 800, 750] },
          { label: '背景', box_2d: [0, 0, 300, 1000] },
        ])
        return setTimeout(() => send(res, 200, { choices: [{ message: { content: text } }] }), 600)
      }
      if (req.url === '/v1/images/generations') {
        if (/#fail/.test(j.prompt || '')) return setTimeout(() => send(res, 500, { error: { message: 'mock failure' } }), 800)
        const first = Array.isArray(j.image) ? String(j.image[0] || '') : ''
        const b64 = first.split(',')[1] || ''
        if (/-Layers/.test(j.model || '')) {
          if (process.env.MOCK_LAYERS_FAIL === '1' && j.model === 'Nano-Banana-3-Layers') return setTimeout(() => send(res, 500, { error: { message: 'mock layer failure' } }), 800)
          const data = ['background', 'subject', 'text'].map((name, layer) => ({ b64_json: b64, name, layer }))
          return setTimeout(() => send(res, 200, { task_id: 'LYMOCK' + Date.now(), data }), 2000)
        }
        return setTimeout(() => send(res, 200, { task_id: 'IMGMOCK' + Date.now(), data: [{ b64_json: b64 }] }), 2000)
      }
      send(res, 404, { error: { message: 'not found' } })
    })
  })
  .listen(PORT, '127.0.0.1', () => console.log('mock API on http://127.0.0.1:' + PORT))
