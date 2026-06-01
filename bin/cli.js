#!/usr/bin/env node

import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Helper for relative paths inside the package
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '../frontend');
const packageRootDir = path.resolve(__dirname, '..');
const packagedSkillDir = path.resolve(packageRootDir, '.github/skills/sdde-spec-writer');

const args = process.argv.slice(2);
const command = args[0] && !args[0].startsWith('-') ? args[0] : 'dev';
const commandArgs = command === 'dev' || command === 'validate' || command === 'init' || command === 'sync-skill'
  ? args.slice(1)
  : args;

if (command === 'dev') {
  const options = parseCommandOptions(commandArgs);
  startDevServer(options);
} else if (command === 'validate') {
  process.exitCode = validateDocs(getDocsDir(commandArgs));
} else if (command === 'init') {
  initializeWorkspace(commandArgs);
} else if (command === 'sync-skill') {
  syncSkill(commandArgs);
} else if (command === 'help' || command === '--help' || command === '-h') {
  printHelp();
} else {
  console.error(`[SDDE] Unknown command: ${command}`);
  printHelp();
  process.exitCode = 1;
}

function parseCommandOptions(argv) {
  let docsDir = path.resolve(process.cwd(), 'docs');
  let port = 3000;

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--port' || arg === '-p') {
      const parsedPort = parseInt(argv[index + 1], 10);
      if (!Number.isNaN(parsedPort)) {
        port = parsedPort;
        index++;
      }
      continue;
    }

    if (arg === '--docs-dir' || arg === '-d') {
      if (argv[index + 1]) {
        docsDir = path.resolve(process.cwd(), argv[index + 1]);
        index++;
      }
      continue;
    }

    if (!arg.startsWith('-')) {
      docsDir = path.resolve(process.cwd(), arg);
    }
  }

  return { docsDir, port };
}

function getDocsDir(argv) {
  return parseCommandOptions(argv).docsDir;
}

function startDevServer({ docsDir, port }) {
  ensureDocsDir(docsDir);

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

    if (pathname === '/api/tree') {
      handleTreeRequest(docsDir, res);
      return;
    }

    if (pathname === '/api/page') {
      handlePageRequest(docsDir, parsedUrl, res);
      return;
    }

    let targetFile = path.join(frontendDir, pathname === '/' ? 'index.html' : pathname);
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      targetFile = path.join(frontendDir, 'index.html');
    }

    serveStaticFile(targetFile, res);
  });

  server.listen(port, () => {
    console.log('\n======================================================');
    console.log('SDDE is running');
    console.log(`   - Server: http://localhost:${port}`);
    console.log(`   - Docs directory: ${docsDir}`);
    console.log('======================================================\n');
  });
}

function initializeWorkspace(argv) {
  const docsDir = getDocsDir(argv);
  const targetSkillDir = path.resolve(process.cwd(), '.github/skills/sdde-spec-writer');

  ensureDocsDir(docsDir);
  ensureDefaultDocs(docsDir);
  syncSkillTo(targetSkillDir, false);
  ensurePackageScripts();

  console.log(`[SDDE] Workspace initialized in ${process.cwd()}`);
  console.log(`[SDDE] Docs directory ready at ${docsDir}`);
  console.log(`[SDDE] Skill installed at ${targetSkillDir}`);
}

function syncSkill(argv) {
  const overwrite = argv.includes('--force');
  const targetSkillDir = path.resolve(process.cwd(), '.github/skills/sdde-spec-writer');
  syncSkillTo(targetSkillDir, overwrite);
  console.log(`[SDDE] Skill synchronized to ${targetSkillDir}`);
}

function syncSkillTo(targetSkillDir, overwrite) {
  if (!fs.existsSync(packagedSkillDir)) {
    throw new Error(`Packaged skill directory not found at ${packagedSkillDir}`);
  }

  copyDirectory(packagedSkillDir, targetSkillDir, overwrite);
}

function ensureDefaultDocs(docsDir) {
  writeJsonIfMissing(path.join(docsDir, 'spec.config.json'), {
    projectName: 'SDDE Project',
    version: '1.0.0',
    theme: 'system'
  });

  writeJsonIfMissing(path.join(docsDir, 'index.json'), {
    title: 'Welcome to SDDE',
    description: 'Start writing lightweight JSON specs in this docs folder.',
    order: 1,
    content: [
      {
        type: 'heading',
        level: 1,
        text: 'Getting Started'
      },
      {
        type: 'paragraph',
        text: 'Run `npx sdde dev` to preview your documentation locally.'
      },
      {
        type: 'bullet-list',
        items: [
          'Create flat JSON files under `docs/`.',
          'Use the copied skill in `.github/skills/` for AI-assisted authoring.',
          'Validate changes with `npx sdde validate`.'
        ]
      }
    ]
  });
}

function ensurePackageScripts() {
  const packageJsonPath = path.resolve(process.cwd(), 'package.json');
  if (!fs.existsSync(packageJsonPath)) {
    return;
  }

  let packageJson;
  try {
    packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  } catch (error) {
    console.warn(`[SDDE] Skipping package.json script updates: ${error.message}`);
    return;
  }

  const nextScripts = {
    ...(packageJson.scripts || {}),
    'docs:dev': 'sdde dev',
    'docs:validate': 'sdde validate'
  };

  if (
    packageJson.scripts?.['docs:dev'] === nextScripts['docs:dev'] &&
    packageJson.scripts?.['docs:validate'] === nextScripts['docs:validate']
  ) {
    return;
  }

  packageJson.scripts = nextScripts;
  fs.writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`, 'utf8');
}

function ensureDocsDir(docsDir) {
  if (!fs.existsSync(docsDir)) {
    console.log(`[SDDE] Creating docs directory at ${docsDir}`);
    fs.mkdirSync(docsDir, { recursive: true });
  }
}

function writeJsonIfMissing(filePath, json) {
  if (fs.existsSync(filePath)) {
    return;
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
}

function copyDirectory(sourceDir, targetDir, overwrite) {
  fs.mkdirSync(targetDir, { recursive: true });
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });

  for (const entry of entries) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);

    if (entry.isDirectory()) {
      copyDirectory(sourcePath, targetPath, overwrite);
      continue;
    }

    if (!overwrite && fs.existsSync(targetPath)) {
      continue;
    }

    fs.copyFileSync(sourcePath, targetPath);
  }
}

function validateDocs(docsDir) {
  if (!fs.existsSync(docsDir)) {
    console.error('[Error] Docs directory not found at:', docsDir);
    return 1;
  }

  console.log('======================================================');
  console.log('SDDE Spec Validator');
  console.log('======================================================\n');

  let totalFiles = 0;
  let errorsCount = 0;
  const allFiles = [];

  function scanDocs(dir) {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    for (const item of items) {
      if (item.name.startsWith('.') || item.name === 'node_modules') {
        continue;
      }
      const absPath = path.join(dir, item.name);
      if (item.isDirectory()) {
        scanDocs(absPath);
      } else if (item.isFile() && item.name.endsWith('.json') && item.name !== 'spec.config.json') {
        allFiles.push(absPath);
      }
    }
  }

  function collectTexts(block) {
    const texts = [];
    if (typeof block.text === 'string') texts.push(block.text);
    if (Array.isArray(block.items)) texts.push(...block.items.filter(item => typeof item === 'string'));
    if (Array.isArray(block.headers)) texts.push(...block.headers.filter(item => typeof item === 'string'));
    if (Array.isArray(block.rows)) {
      for (const row of block.rows) {
        if (Array.isArray(row)) {
          texts.push(...row.filter(cell => typeof cell === 'string'));
        }
      }
    }
    return texts;
  }

  scanDocs(docsDir);
  console.log(`Scanning ${allFiles.length} specification files...\n`);

  for (const file of allFiles) {
    totalFiles++;
    const relativePath = path.relative(docsDir, file).replace(/\\/g, '/');
    console.log(`- Validating spec: ${relativePath}`);

    let content;
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch (error) {
      console.error(`  [FAIL] Could not read file: ${error.message}`);
      errorsCount++;
      continue;
    }

    let json;
    try {
      json = JSON.parse(content);
    } catch (error) {
      console.error(`  [FAIL] Invalid JSON syntax: ${error.message}`);
      errorsCount++;
      continue;
    }

    if (typeof json.title !== 'string' || json.title.length === 0) {
      console.error('  [FAIL] Missing or invalid root key: "title"');
      errorsCount++;
    }
    if (!Array.isArray(json.content)) {
      console.error('  [FAIL] Missing or invalid root key: "content" (must be an array)');
      errorsCount++;
      continue;
    }

    for (const [index, block] of json.content.entries()) {
      const blockRef = `content[${index}]`;
      if (typeof block?.type !== 'string') {
        console.error(`  [FAIL] ${blockRef} missing key "type"`);
        errorsCount++;
        continue;
      }

      const validTypes = new Set(['heading', 'paragraph', 'bullet-list', 'table', 'diagram']);
      if (!validTypes.has(block.type)) {
        console.error(`  [FAIL] ${blockRef} has invalid type "${block.type}"`);
        errorsCount++;
        continue;
      }

      if (block.type === 'heading') {
        if (typeof block.text !== 'string') {
          console.error(`  [FAIL] ${blockRef} (heading) missing "text"`);
          errorsCount++;
        }
        if (
          block.level !== undefined &&
          (typeof block.level !== 'number' || block.level < 1 || block.level > 6)
        ) {
          console.error(`  [FAIL] ${blockRef} (heading) invalid "level" (1-6)`);
          errorsCount++;
        }
      }

      if (block.type === 'paragraph' && typeof block.text !== 'string') {
        console.error(`  [FAIL] ${blockRef} (paragraph) missing "text"`);
        errorsCount++;
      }

      if (block.type === 'bullet-list' && !Array.isArray(block.items)) {
        console.error(`  [FAIL] ${blockRef} (bullet-list) missing "items" array`);
        errorsCount++;
      }

      if (block.type === 'table') {
        if (!Array.isArray(block.headers)) {
          console.error(`  [FAIL] ${blockRef} (table) missing "headers" array`);
          errorsCount++;
        }
        if (!Array.isArray(block.rows)) {
          console.error(`  [FAIL] ${blockRef} (table) missing "rows" array`);
          errorsCount++;
        }
      }

      if (block.type === 'diagram') {
        if (block.format !== 'mermaid') {
          console.error(`  [FAIL] ${blockRef} (diagram) must use format "mermaid"`);
          errorsCount++;
        }
        if (typeof block.code !== 'string') {
          console.error(`  [FAIL] ${blockRef} (diagram) missing "code"`);
          errorsCount++;
        }
      }

      for (const text of collectTexts(block)) {
        const linkRegex = /\[.*?\]\((.*?)\)/g;
        let match;
        while ((match = linkRegex.exec(text)) !== null) {
          const linkPath = match[1];
          if (linkPath.startsWith('http://') || linkPath.startsWith('https://')) {
            continue;
          }

          const resolvedLinkPath = path.resolve(docsDir, linkPath);
          if (!fs.existsSync(resolvedLinkPath)) {
            console.error(`  [LINK BROKEN] In ${blockRef}: missing file "${linkPath}"`);
            errorsCount++;
          }
        }
      }
    }
  }

  console.log('\n======================================================');
  if (errorsCount === 0) {
    console.log(`[SUCCESS] All ${totalFiles} specifications validated with 0 errors.`);
    console.log('======================================================\n');
    return 0;
  }

  console.error(`[FAILURE] Validation failed with ${errorsCount} error(s).`);
  console.log('======================================================\n');
  return 1;
}

function printHelp() {
  console.log(`SDDE commands:
  sdde dev [docsDir] [--port 3000]
  sdde validate [docsDir|--docs-dir path]
  sdde init [docsDir|--docs-dir path]
  sdde sync-skill [--force]`);
}

function handleTreeRequest(docsDir, res) {
  try {
    const tree = buildNavTree(docsDir);
    let config = { projectName: 'SDDE Spec Engine', version: '1.0.0', theme: 'system' };
    const configPath = path.join(docsDir, 'spec.config.json');
    if (fs.existsSync(configPath)) {
      try {
        config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      } catch (error) {
        console.error('[SDDE] Failed to parse spec.config.json:', error.message);
      }
    }

    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ config, tree }));
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Failed to scan documentation tree.', details: error.message }));
  }
}

function handlePageRequest(docsDir, parsedUrl, res) {
  const pagePath = parsedUrl.searchParams.get('path');
  if (!pagePath) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Missing path parameter' }));
    return;
  }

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
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Failed to read page content.', details: error.message }));
  }
}

function toTitleCase(str) {
  let clean = str.replace(/^\d+[-_]/, '');
  clean = clean.replace(/\.json$/, '');
  clean = clean.replace(/[-_]+/g, ' ');
  return clean.split(' ').map(word => {
    if (!word) return '';
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(' ');
}

function buildNavTree(dirPath, relativePath = '') {
  const items = fs.readdirSync(dirPath, { withFileTypes: true });
  const children = [];

  for (const item of items) {
    if (item.name.startsWith('.') || item.name === 'node_modules' || item.name === 'package.json') {
      continue;
    }

    const itemRelPath = relativePath ? path.join(relativePath, item.name) : item.name;
    const itemAbsPath = path.join(dirPath, item.name);

    if (item.isDirectory()) {
      const dirChildren = buildNavTree(itemAbsPath, itemRelPath);
      if (dirChildren.length > 0) {
        children.push({
          name: toTitleCase(item.name),
          type: 'directory',
          path: itemRelPath.replace(/\\/g, '/'),
          children: dirChildren
        });
      }
    } else if (item.isFile() && item.name.endsWith('.json')) {
      if (item.name === 'spec.config.json') {
        continue;
      }

      let fileTitle = toTitleCase(item.name);
      let order = 999;
      try {
        const fileContent = fs.readFileSync(itemAbsPath, 'utf8');
        const json = JSON.parse(fileContent);
        if (json.title) fileTitle = json.title;
        if (typeof json.order === 'number') order = json.order;
      } catch {
      }

      children.push({
        name: fileTitle,
        type: 'file',
        path: itemRelPath.replace(/\\/g, '/'),
        order
      });
    }
  }

  children.sort((a, b) => {
    const aOrder = typeof a.order === 'number' ? a.order : 999;
    const bOrder = typeof b.order === 'number' ? b.order : 999;
    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }
    return a.name.localeCompare(b.name);
  });

  return children;
}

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
    '.ico': 'image/x-icon'
  };

  const contentType = mimeTypes[ext] || 'application/octet-stream';

  fs.readFile(filePath, (error, data) => {
    if (error) {
      if (error.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end(`Server Error: ${error.code}`);
      }
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}
