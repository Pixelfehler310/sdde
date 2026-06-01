#!/usr/bin/env node

import fs from 'fs';
import path from 'path';

const docsDir = path.resolve(process.cwd(), 'docs');

if (!fs.existsSync(docsDir)) {
  console.error('\x1b[31m[Error] Docs directory not found at:\x1b[0m', docsDir);
  process.exit(1);
}

console.log('\x1b[34m======================================================\x1b[0m');
console.log('\x1b[36mSDDE Spec Compiler & Cross-Link Validator\x1b[0m');
console.log('\x1b[34m======================================================\x1b[0m\n');

let totalFiles = 0;
let errorsCount = 0;
const allFiles = [];

function scanDocs(dir) {
  const items = fs.readdirSync(dir, { withFileTypes: true });
  for (const item of items) {
    if (item.name.startsWith('.') || item.name === 'node_modules') continue;
    const absPath = path.join(dir, item.name);
    if (item.isDirectory()) {
      scanDocs(absPath);
    } else if (item.isFile() && item.name.endsWith('.json')) {
      if (item.name === 'spec.config.json') continue;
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
  console.log(`\x1b[33m- Validating spec:\x1b[0m ${relativePath}`);

  let content;
  try {
    content = fs.readFileSync(file, 'utf8');
  } catch (error) {
    console.error(`  \x1b[31m[FAIL] Could not read file:\x1b[0m ${error.message}`);
    errorsCount++;
    continue;
  }

  let json;
  try {
    json = JSON.parse(content);
  } catch (error) {
    console.error(`  \x1b[31m[FAIL] Invalid JSON syntax:\x1b[0m ${error.message}`);
    errorsCount++;
    continue;
  }

  if (typeof json.title !== 'string' || json.title.length === 0) {
    console.error('  \x1b[31m[FAIL] Missing or invalid root key: "title"\x1b[0m');
    errorsCount++;
  }
  if (!Array.isArray(json.content)) {
    console.error('  \x1b[31m[FAIL] Missing or invalid root key: "content" (must be an array)\x1b[0m');
    errorsCount++;
    continue;
  }

  for (const [index, block] of json.content.entries()) {
    const blockRef = `content[${index}]`;
    if (typeof block?.type !== 'string') {
      console.error(`  \x1b[31m[FAIL] ${blockRef} missing key "type"\x1b[0m`);
      errorsCount++;
      continue;
    }

    const validTypes = new Set(['heading', 'paragraph', 'bullet-list', 'table', 'diagram']);
    if (!validTypes.has(block.type)) {
      console.error(`  \x1b[31m[FAIL] ${blockRef} has invalid type "${block.type}"\x1b[0m`);
      errorsCount++;
      continue;
    }

    if (block.type === 'heading') {
      if (typeof block.text !== 'string') {
        console.error(`  \x1b[31m[FAIL] ${blockRef} (heading) missing "text"\x1b[0m`);
        errorsCount++;
      }
      if (
        block.level !== undefined &&
        (typeof block.level !== 'number' || block.level < 1 || block.level > 6)
      ) {
        console.error(`  \x1b[31m[FAIL] ${blockRef} (heading) invalid "level" (1-6)\x1b[0m`);
        errorsCount++;
      }
    }

    if (block.type === 'paragraph' && typeof block.text !== 'string') {
      console.error(`  \x1b[31m[FAIL] ${blockRef} (paragraph) missing "text"\x1b[0m`);
      errorsCount++;
    }

    if (block.type === 'bullet-list' && !Array.isArray(block.items)) {
      console.error(`  \x1b[31m[FAIL] ${blockRef} (bullet-list) missing "items" array\x1b[0m`);
      errorsCount++;
    }

    if (block.type === 'table') {
      if (!Array.isArray(block.headers)) {
        console.error(`  \x1b[31m[FAIL] ${blockRef} (table) missing "headers" array\x1b[0m`);
        errorsCount++;
      }
      if (!Array.isArray(block.rows)) {
        console.error(`  \x1b[31m[FAIL] ${blockRef} (table) missing "rows" array\x1b[0m`);
        errorsCount++;
      }
    }

    if (block.type === 'diagram') {
      if (block.format !== 'mermaid') {
        console.error(`  \x1b[31m[FAIL] ${blockRef} (diagram) must use format "mermaid"\x1b[0m`);
        errorsCount++;
      }
      if (typeof block.code !== 'string') {
        console.error(`  \x1b[31m[FAIL] ${blockRef} (diagram) missing "code"\x1b[0m`);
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
          console.error(`  \x1b[31m[LINK BROKEN] In ${blockRef}: missing file "${linkPath}"\x1b[0m`);
          errorsCount++;
        }
      }
    }
  }
}

console.log('\n\x1b[34m======================================================\x1b[0m');
if (errorsCount === 0) {
  console.log(`\x1b[32m[SUCCESS] All ${totalFiles} specifications validated with 0 errors.\x1b[0m`);
  console.log('\x1b[34m======================================================\x1b[0m\n');
  process.exit(0);
}

console.error(`\x1b[31m[FAILURE] Validation failed with ${errorsCount} error(s).\x1b[0m`);
console.log('\x1b[34m======================================================\x1b[0m\n');
process.exit(1);