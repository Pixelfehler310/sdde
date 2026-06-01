#!/usr/bin/env node

import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Helper for relative paths inside the package
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '../frontend');

// Default target docs directory (relative to where command is run)
let docsDir = path.resolve(process.cwd(), 'docs');

// Simple CLI Argument Parsing
const args = process.argv.slice(2);
let port = 3000;

// Parse arguments e.g., 'dev', '--port', '8080', or custom path
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--port' || args[i] === '-p') {
    const p = parseInt(args[i + 1], 10);
    if (!isNaN(p)) {
      port = p;
      i++;
    }
  } else if (args[i] !== 'dev' && !args[i].startsWith('-')) {
    // If it's a positional argument and not 'dev', treat it as custom docs directory
    docsDir = path.resolve(process.cwd(), args[i]);
  }
}

// Ensure docs directory exists
if (!fs.existsSync(docsDir)) {
  console.log(`[SDDE] Warning: Target directory "${docsDir}" does not exist.`);
  console.log(`[SDDE] Creating default "docs" folder...`);
  fs.mkdirSync(docsDir, { recursive: true });
}

// Helper to sanitize strings to Title Case visual names
function toTitleCase(str) {
  // Remove sorting prefix (e.g. "01-", "02_")
  let clean = str.replace(/^\d+[-_]/, '');
  // Remove file extension
  clean = clean.replace(/\.json$/, '');
  // Replace hyphens and underscores with spaces
  clean = clean.replace(/[-_]+/g, ' ');
  // Capitalize words
  return clean.split(' ').map(word => {
    if (!word) return '';
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(' ');
}

// Recursively builds the folder navigation tree
function buildNavTree(dirPath, relativePath = '') {
  const items = fs.readdirSync(dirPath, { withFileTypes: true });
  const children = [];

  for (const item of items) {
    // Exclude common ignored folders/files
    if (item.name.startsWith('.') || item.name === 'node_modules' || item.name === 'package.json') {
      continue;
    }

    const itemRelPath = relativePath ? path.join(relativePath, item.name) : item.name;
    const itemAbsPath = path.join(dirPath, item.name);

    if (item.isDirectory()) {
      const dirChildren = buildNavTree(itemAbsPath, itemRelPath);
      // Only include directories if they contain files or subfolders
      if (dirChildren.length > 0) {
        children.push({
          name: toTitleCase(item.name),
          type: 'directory',
          path: itemRelPath.replace(/\\/g, '/'), // normalization for URLs
          children: dirChildren
        });
      }
    } else if (item.isFile() && item.name.endsWith('.json')) {
      // Don't include global spec config in navigation items directly
      if (item.name === 'spec.config.json') {
        continue;
      }

      // Read file to parse Title & Order metadata if available
      let fileTitle = toTitleCase(item.name);
      let order = 999;
      try {
        const fileContent = fs.readFileSync(itemAbsPath, 'utf8');
        const json = JSON.parse(fileContent);
        if (json.title) fileTitle = json.title;
        if (typeof json.order === 'number') order = json.order;
      } catch (err) {
        // Fallback to filename-based values if JSON is malformed
      }

      children.push({
        name: fileTitle,
        type: 'file',
        path: itemRelPath.replace(/\\/g, '/'),
        order: order
      });
    }
  }

  // Sort: First by order (if available), then alphabetically
  children.sort((a, b) => {
    const aOrder = typeof a.order === 'number' ? a.order : 999;
    const bOrder = typeof b.order === 'number' ? b.order : 999;
    
    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }
    
    // Sort directories before files, or use string sorting
    return a.name.localeCompare(b.name);
  });

  return children;
}

// Serves static files with correct content types
function serveStaticFile(filePath, res) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
  };

  const contentType = mimeTypes[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end(`Server Error: ${err.code}`);
      }
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

// HTTP Server definition
const server = http.createServer((req, res) => {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname = parsedUrl.pathname;

  // API Endpoints
  if (pathname === '/api/tree') {
    try {
      const tree = buildNavTree(docsDir);
      
      // Load global config if exists
      let config = { projectName: 'SDDE Spec Engine', version: '1.0.0', theme: 'system' };
      const configPath = path.join(docsDir, 'spec.config.json');
      if (fs.existsSync(configPath)) {
        try {
          config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        } catch (e) {
          console.error('[SDDE] Failed to parse spec.config.json:', e.message);
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ config, tree }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Failed to scan documentation tree.', details: err.message }));
    }
    return;
  }

  if (pathname === '/api/page') {
    const pagePath = parsedUrl.searchParams.get('path');
    if (!pagePath) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing path parameter' }));
      return;
    }

    // Security: Resolve absolute path and prevent directory traversal
    const targetPath = path.resolve(docsDir, pagePath);
    if (!targetPath.startsWith(docsDir)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Access denied: Directory traversal detected' }));
      return;
    }

    if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Page not found' }));
      return;
    }

    try {
      const content = fs.readFileSync(targetPath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(content);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Failed to read page content.', details: err.message }));
    }
    return;
  }

  // Serve SPA Frontend statically
  let targetFile = path.join(frontendDir, pathname === '/' ? 'index.html' : pathname);

  // Security: Fallback / index serving for SPA routing or fallback to index.html if file doesn't exist
  if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
    targetFile = path.join(frontendDir, 'index.html');
  }

  serveStaticFile(targetFile, res);
});

// Start Server on available port
server.listen(port, () => {
  console.log('\n======================================================');
  console.log(`🚀 Spec-Driven JSON Documentation Engine (SDDE) is running`);
  console.log(`   - Server: http://localhost:${port}`);
  console.log(`   - Docs directory: ${docsDir}`);
  console.log(`======================================================\n`);
});
