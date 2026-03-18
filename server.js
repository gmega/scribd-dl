import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { app } from './src/App.js'
import { configLoader } from './src/utils/io/ConfigLoader.js'

const PORT = process.env.PORT || 3000
const output = configLoader.load("DIRECTORY", "output")

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Scribd Downloader</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background: #1a1a2e;
    color: #eee;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .container {
    background: #16213e;
    border-radius: 12px;
    padding: 40px;
    width: 100%;
    max-width: 540px;
    box-shadow: 0 8px 32px rgba(0,0,0,0.3);
  }
  h1 { font-size: 1.5rem; margin-bottom: 8px; }
  .subtitle { color: #888; font-size: 0.9rem; margin-bottom: 24px; }
  .input-group {
    display: flex;
    gap: 8px;
    margin-bottom: 20px;
  }
  input[type="text"] {
    flex: 1;
    padding: 12px 16px;
    border: 1px solid #333;
    border-radius: 8px;
    background: #0f3460;
    color: #eee;
    font-size: 0.95rem;
    outline: none;
  }
  input[type="text"]:focus { border-color: #e94560; }
  button {
    padding: 12px 24px;
    background: #e94560;
    color: #fff;
    border: none;
    border-radius: 8px;
    font-size: 0.95rem;
    cursor: pointer;
    white-space: nowrap;
  }
  button:hover { background: #c73652; }
  button:disabled { background: #555; cursor: not-allowed; }
  .progress-area { display: none; margin-top: 16px; }
  .progress-area.active { display: block; }
  .progress-bar-bg {
    background: #0f3460;
    border-radius: 8px;
    height: 24px;
    overflow: hidden;
    position: relative;
  }
  .progress-bar-fill {
    height: 100%;
    background: linear-gradient(90deg, #e94560, #ff6b6b);
    border-radius: 8px;
    transition: width 0.4s ease;
    width: 0%;
  }
  .progress-text {
    margin-top: 8px;
    font-size: 0.85rem;
    color: #aaa;
  }
  .error { color: #e94560; margin-top: 12px; font-size: 0.9rem; }
  .success { color: #4ecdc4; margin-top: 12px; font-size: 0.9rem; }
</style>
</head>
<body>
<div class="container">
  <h1>Scribd Downloader</h1>
  <p class="subtitle">Paste a Scribd, Slideshare, or Everand URL to download as PDF</p>
  <div class="input-group">
    <input type="text" id="url" placeholder="https://www.scribd.com/document/..." />
    <button id="btn" onclick="startDownload()">Download</button>
  </div>
  <div class="progress-area" id="progress-area">
    <div class="progress-bar-bg"><div class="progress-bar-fill" id="bar"></div></div>
    <div class="progress-text" id="status">Starting...</div>
  </div>
  <div id="message"></div>
</div>
<script>
const steps = [
  { pct: 5,  text: "Launching browser..." },
  { pct: 15, text: "Loading page..." },
  { pct: 30, text: "Rendering document..." },
  { pct: 50, text: "Processing pages..." },
  { pct: 65, text: "Generating images..." },
  { pct: 80, text: "Building PDF..." },
  { pct: 90, text: "Finalizing..." },
];

let fakeInterval;

function extractUrl(input) {
  const match = input.match(/https?:\\/\\/[^\\s'"]+/);
  return match ? match[0] : input.trim();
}

function startDownload() {
  const url = extractUrl(document.getElementById('url').value);
  if (!url) return;
  const btn = document.getElementById('btn');
  const bar = document.getElementById('bar');
  const status = document.getElementById('status');
  const msg = document.getElementById('message');
  const area = document.getElementById('progress-area');

  btn.disabled = true;
  msg.innerHTML = '';
  area.classList.add('active');
  bar.style.width = '0%';
  status.textContent = 'Starting...';

  let step = 0;
  fakeInterval = setInterval(() => {
    if (step < steps.length) {
      bar.style.width = steps[step].pct + '%';
      status.textContent = steps[step].text;
      step++;
    }
  }, 3000);

  fetch('/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url })
  })
  .then(async res => {
    clearInterval(fakeInterval);
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Download failed');
    }
    const filename = res.headers.get('X-Filename') || 'document.pdf';
    const blob = await res.blob();
    bar.style.width = '100%';
    status.textContent = 'Complete!';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
    msg.innerHTML = '<p class="success">Download complete!</p>';
  })
  .catch(err => {
    clearInterval(fakeInterval);
    bar.style.width = '0%';
    area.classList.remove('active');
    msg.innerHTML = '<p class="error">' + err.message + '</p>';
  })
  .finally(() => { btn.disabled = false; });
}

document.getElementById('url').addEventListener('keydown', e => {
  if (e.key === 'Enter') startDownload();
});
</script>
</body>
</html>`

function parseBody(req) {
    return new Promise((resolve, reject) => {
        let body = ''
        req.on('data', chunk => body += chunk)
        req.on('end', () => {
            try { resolve(JSON.parse(body)) }
            catch { reject(new Error('Invalid JSON')) }
        })
    })
}

async function findGeneratedPdf(beforeFiles) {
    const afterFiles = fs.existsSync(output)
        ? fs.readdirSync(output).filter(f => f.endsWith('.pdf'))
        : []
    const newFile = afterFiles.find(f => !beforeFiles.includes(f))
    return newFile || afterFiles.sort((a, b) => {
        return fs.statSync(path.join(output, b)).mtimeMs - fs.statSync(path.join(output, a)).mtimeMs
    })[0]
}

const server = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end(HTML)
        return
    }

    if (req.method === 'POST' && req.url === '/download') {
        try {
            const { url } = await parseBody(req)
            if (!url) {
                res.writeHead(400, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ error: 'URL is required' }))
                return
            }

            const beforeFiles = fs.existsSync(output)
                ? fs.readdirSync(output).filter(f => f.endsWith('.pdf'))
                : []

            await app.execute(url)

            const pdfName = await findGeneratedPdf(beforeFiles)
            if (!pdfName) {
                res.writeHead(500, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ error: 'PDF was not generated' }))
                return
            }

            const pdfPath = path.join(output, pdfName)
            const pdfData = fs.readFileSync(pdfPath)
            res.writeHead(200, {
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="${encodeURIComponent(pdfName)}"`,
                'X-Filename': pdfName,
                'Content-Length': pdfData.length,
            })
            res.end(pdfData)
        } catch (err) {
            console.error('Download error:', err)
            res.writeHead(500, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: err.message || 'Download failed' }))
        }
        return
    }

    res.writeHead(404)
    res.end('Not found')
})

server.listen(PORT, () => {
    console.log(`Scribd Downloader running at http://localhost:${PORT}`)
})
