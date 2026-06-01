// In-Memory state management
window.panZoomInstances = {};
let globalConfig = {};
let navigationTree = [];

// Initialize Mermaid.js configuration
mermaid.initialize({
  startOnLoad: false,
  theme: 'dark',
  securityLevel: 'loose',
  flowchart: { useMaxWidth: false, htmlLabels: true }
});

// ==========================================
// Bootstrap SPA Application
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  bootstrapApp();
  setupThemeListeners();
  setupSearchFilter();
  
  // Intercept spec links in content blocks to load dynamically (SPA navigation)
  document.getElementById('page-content-canvas').addEventListener('click', (e) => {
    const docLink = e.target.closest('.doc-link');
    if (docLink) {
      e.preventDefault();
      const targetPath = docLink.getAttribute('data-path');
      loadPage(targetPath);
    }
  });
});

async function bootstrapApp() {
  const loader = document.getElementById('page-loader');
  loader.classList.add('active');
  
  try {
    const res = await fetch('/api/tree');
    if (!res.ok) throw new Error('Failed to load navigation tree.');
    
    const data = await res.json();
    globalConfig = data.config;
    navigationTree = data.tree;
    
    // 1. Render Project Info in Sidebar
    document.getElementById('project-name-label').textContent = globalConfig.projectName || 'SDDE Project';
    document.getElementById('project-version-tag').textContent = globalConfig.version || '1.0.0';
    
    // 2. Render Navigation Links
    renderNavigation(navigationTree);
    
    // 3. Sync theme
    const activeTheme = localStorage.getItem('sdde-theme') || globalConfig.theme || 'system';
    applyTheme(activeTheme);

    // 4. If index page is present in root directory, load it by default
    const welcomeItem = navigationTree.find(item => item.type === 'file' && item.path === 'index.json');
    if (welcomeItem) {
      loadPage(welcomeItem.path);
    }

  } catch (err) {
    console.error('[SDDE] Bootstrap failed:', err);
    document.getElementById('project-name-label').textContent = 'Error Loading Specs';
  } finally {
    loader.classList.remove('active');
  }
}

// ==========================================
// Rendering Navigation Tree (Recursive)
// ==========================================
function renderNavigation(tree, container = document.getElementById('navigation-list-root')) {
  container.innerHTML = '';
  
  function buildTreeDOM(nodes, parentUL) {
    nodes.forEach(node => {
      const li = document.createElement('li');
      
      if (node.type === 'directory') {
        li.className = 'nav-item-folder';
        
        // Folder trigger header
        const trigger = document.createElement('div');
        trigger.className = 'folder-trigger';
        
        // Folder SVGs (Chevron and Icon)
        trigger.innerHTML = `
          <svg class="folder-chevron" viewBox="0 0 24 24"><path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.41z"/></svg>
          <svg class="folder-icon" viewBox="0 0 24 24"><path d="M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/></svg>
          <span>${node.name}</span>
        `;
        
        const childUL = document.createElement('ul');
        childUL.className = 'folder-content';
        
        // Click behavior to fold/unfold
        trigger.addEventListener('click', (e) => {
          e.stopPropagation();
          const chevron = trigger.querySelector('.folder-chevron');
          chevron.classList.toggle('expanded');
          childUL.classList.toggle('open');
        });
        
        li.appendChild(trigger);
        li.appendChild(childUL);
        
        buildTreeDOM(node.children, childUL);
      } else {
        // File item link
        const fileLink = document.createElement('a');
        fileLink.className = 'file-link';
        fileLink.href = `#${node.path}`;
        fileLink.dataset.path = node.path;
        fileLink.innerHTML = `
          <svg class="file-icon" viewBox="0 0 24 24"><path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/></svg>
          <span>${node.name}</span>
        `;
        
        fileLink.addEventListener('click', (e) => {
          e.preventDefault();
          loadPage(node.path);
        });
        
        li.appendChild(fileLink);
      }
      
      parentUL.appendChild(li);
    });
  }
  
  buildTreeDOM(tree, container);
}

// ==========================================
// Search Filtering Mechanism
// ==========================================
function setupSearchFilter() {
  const searchInput = document.getElementById('search-filter');
  
  searchInput.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase().trim();
    const listItems = document.querySelectorAll('#navigation-list-root > li');
    
    function filterNode(li, q) {
      let match = false;
      
      // If it's a folder, filter recursively
      if (li.classList.contains('nav-item-folder')) {
        const folderText = li.querySelector('.folder-trigger span').textContent.toLowerCase();
        const children = li.querySelectorAll('.folder-content > li');
        let childMatchCount = 0;
        
        children.forEach(child => {
          if (filterNode(child, q)) {
            childMatchCount++;
          }
        });
        
        const folderChevron = li.querySelector('.folder-chevron');
        const folderContent = li.querySelector('.folder-content');
        
        if (q === '') {
          // Reset folder state if query is empty
          li.style.display = '';
          folderChevron.classList.remove('expanded');
          folderContent.classList.remove('open');
          match = true;
        } else if (childMatchCount > 0 || folderText.includes(q)) {
          // Show folder and expand if any children match
          li.style.display = '';
          folderChevron.classList.add('expanded');
          folderContent.classList.add('open');
          match = true;
        } else {
          li.style.display = 'none';
        }
      } else {
        // If it's a file
        const fileText = li.querySelector('.file-link span').textContent.toLowerCase();
        if (q === '' || fileText.includes(q)) {
          li.style.display = '';
          match = true;
        } else {
          li.style.display = 'none';
        }
      }
      
      return match;
    }
    
    listItems.forEach(li => filterNode(li, query));
  });
}

// ==========================================
// Fetch and Hydrate Page Content
// ==========================================
async function loadPage(relativePath) {
  const loader = document.getElementById('page-loader');
  loader.classList.add('active');
  
  // Highlight active link in sidebar
  document.querySelectorAll('.file-link').forEach(link => {
    link.classList.remove('active');
    if (link.dataset.path === relativePath) {
      link.classList.add('active');
      
      // Auto expand parent folders of active item
      let parent = link.parentElement;
      while (parent && parent.id !== 'navigation-list-root') {
        if (parent.classList.contains('nav-item-folder')) {
          parent.querySelector('.folder-chevron').classList.add('expanded');
          parent.querySelector('.folder-content').classList.add('open');
        }
        parent = parent.parentElement;
      }
    }
  });

  try {
    const res = await fetch(`/api/page?path=${encodeURIComponent(relativePath)}`);
    if (!res.ok) throw new Error('Page not found.');
    
    const json = await res.json();
    
    // Clean up older pan-zoom instances
    Object.keys(window.panZoomInstances).forEach(key => {
      try {
        window.panZoomInstances[key].destroy();
      } catch (e) {}
    });
    window.panZoomInstances = {};

    // 1. Build Breadcrumbs
    hydrateBreadcrumbs(relativePath);
    
    // 2. Hydrate Header (Title and Description)
    document.getElementById('page-breadcrumbs').style.display = 'flex';
    document.getElementById('page-header').style.display = 'flex';
    document.getElementById('page-title-label').textContent = json.title || toTitleCase(relativePath);
    document.getElementById('page-description-label').textContent = json.description || '';
    
    // 3. Render Content Grid
    const canvas = document.getElementById('page-content-canvas');
    canvas.innerHTML = '';
    
    if (json.content && Array.isArray(json.content)) {
      for (let index = 0; index < json.content.length; index++) {
        const block = json.content[index];
        const blockElement = await renderContentBlock(block, index);
        if (blockElement) {
          canvas.appendChild(blockElement);
        }
      }
      
      // Render compiled diagrams synchronously
      await renderMermaidDiagrams();
    }
    
    // Scroll Main Panel to top
    document.querySelector('.main-panel').scrollTo({ top: 0, behavior: 'smooth' });

  } catch (err) {
    console.error('[SDDE] Failed to load page:', err);
    const canvas = document.getElementById('page-content-canvas');
    canvas.innerHTML = `
      <div style="text-align: center; padding: 40px; border: 1px dashed var(--glass-border); border-radius: 12px;">
        <svg style="width: 48px; height: 48px; fill: #ef4444; margin-bottom: 12px;" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>
        <h3 style="font-size: 1.25rem; font-weight: 600; margin-bottom: 8px;">Error Loading Spec</h3>
        <p style="color: var(--text-secondary); font-size: 0.95rem;">${err.message}</p>
      </div>
    `;
  } finally {
    loader.classList.remove('active');
  }
}

// ==========================================
// Breadcrumb Generation
// ==========================================
function hydrateBreadcrumbs(relativePath) {
  const container = document.getElementById('page-breadcrumbs');
  container.innerHTML = `<span class="breadcrumb-item">docs</span>`;
  
  const segments = relativePath.split('/');
  segments.forEach((seg, idx) => {
    const isLast = idx === segments.length - 1;
    const cleanSeg = toTitleCase(seg);
    
    const sep = document.createElement('span');
    sep.className = 'breadcrumb-sep';
    sep.textContent = '/';
    
    const item = document.createElement('span');
    item.className = 'breadcrumb-item';
    if (isLast) item.classList.add('last');
    item.textContent = cleanSeg;
    
    container.appendChild(sep);
    container.appendChild(item);
  });
}

// Helper to tidy string visual display
function toTitleCase(str) {
  let clean = str.replace(/^\d+[-_]/, '').replace(/\.json$/, '').replace(/[-_]+/g, ' ');
  return clean.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

// ==========================================
// JSON Blocks Renders (Parser Layer)
// ==========================================
async function renderContentBlock(block, blockIndex) {
  const blockId = `block-${blockIndex}`;
  
  switch (block.type) {
    case 'heading': {
      const lvl = Math.min(Math.max(block.level || 2, 1), 6);
      const h = document.createElement(`h${lvl}`);
      h.className = `content-heading-${lvl}`;
      h.innerHTML = parseInlineStyles(block.text || '');
      return h;
    }
    
    case 'paragraph': {
      const p = document.createElement('p');
      p.className = 'content-paragraph';
      p.innerHTML = parseInlineStyles(block.text || '');
      return p;
    }
    
    case 'bullet-list': {
      const ul = document.createElement('ul');
      ul.className = 'content-bullet-list';
      if (block.items && Array.isArray(block.items)) {
        block.items.forEach(itemText => {
          const li = document.createElement('li');
          li.className = 'bullet-item';
          li.innerHTML = parseInlineStyles(itemText);
          ul.appendChild(li);
        });
      }
      return ul;
    }
    
    case 'table': {
      const wrapper = document.createElement('div');
      wrapper.className = 'table-container';
      
      const tbl = document.createElement('table');
      tbl.className = 'content-table';
      
      // Render Headers
      if (block.headers && Array.isArray(block.headers)) {
        const thead = document.createElement('thead');
        const tr = document.createElement('tr');
        block.headers.forEach(hText => {
          const th = document.createElement('th');
          th.textContent = hText;
          tr.appendChild(th);
        });
        thead.appendChild(tr);
        tbl.appendChild(thead);
      }
      
      // Render Rows
      if (block.rows && Array.isArray(block.rows)) {
        const tbody = document.createElement('tbody');
        block.rows.forEach(rowData => {
          const tr = document.createElement('tr');
          rowData.forEach(cellText => {
            const td = document.createElement('td');
            td.innerHTML = parseInlineStyles(cellText);
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
      }
      
      wrapper.appendChild(tbl);
      return wrapper;
    }
    
    case 'diagram': {
      const card = document.createElement('div');
      card.className = 'diagram-card';
      card.innerHTML = `
        <div class="diagram-header">
          <span>Format: Mermaid Code Graph</span>
          <div class="diagram-controls">
            <button class="diagram-btn" data-action="zoom-in" data-target="${blockId}">Zoom +</button>
            <button class="diagram-btn" data-action="zoom-out" data-target="${blockId}">Zoom -</button>
            <button class="diagram-btn" data-action="reset" data-target="${blockId}">Reset</button>
          </div>
        </div>
        <div class="diagram-viewport" id="${blockId}" data-block-id="${blockId}">
          <pre class="mermaid-code" style="display:none;">${block.code || ''}</pre>
          <div class="spinner"></div>
        </div>
      `;
      
      // Register Button Handlers
      card.querySelectorAll('.diagram-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const action = btn.dataset.action;
          const target = btn.dataset.target;
          const instance = window.panZoomInstances[target];
          
          if (instance) {
            if (action === 'zoom-in') instance.zoomIn();
            if (action === 'zoom-out') instance.zoomOut();
            if (action === 'reset') {
              instance.resetZoom();
              instance.resetPan();
            }
          }
        });
      });
      
      return card;
    }
    
    default:
      return null;
  }
}

// Simple Inline Markdown Parser (**bold**, `code`)
function parseInlineStyles(text) {
  let escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  
  // Format bold (**text** or __text__)
  escaped = escaped.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  escaped = escaped.replace(/__(.*?)__/g, '<strong>$1</strong>');
  
  // Format inline code (`code`)
  escaped = escaped.replace(/`(.*?)`/g, '<span class="inline-code">$1</span>');
  
  // Format cross-page markdown links [Text](path/to/page.json)
  escaped = escaped.replace(/\[(.*?)\]\((.*?)\)/g, '<a href="#$2" class="doc-link" data-path="$2">$1</a>');
  
  return escaped;
}

// ==========================================
// Mermaid Rendering & svg-pan-zoom Hooks
// ==========================================
async function renderMermaidDiagrams() {
  const codes = document.querySelectorAll('.mermaid-code');
  
  for (const pre of codes) {
    const code = pre.textContent.trim();
    const viewport = pre.parentElement;
    const blockId = viewport.dataset.blockId;
    const containerId = `svg-${blockId}`;
    
    try {
      // Dynamic rendering using Mermaid Core API
      const { svg } = await mermaid.render(containerId, code);
      viewport.innerHTML = svg;
      
      // Fetch rendered SVG inside viewport
      const svgEl = viewport.querySelector('svg');
      if (svgEl) {
        svgEl.style.width = '100%';
        svgEl.style.height = '100%';
        
        // Connect svg-pan-zoom
        const pz = svgPanZoom(svgEl, {
          zoomEnabled: true,
          controlIconsEnabled: false,
          fit: true,
          center: true,
          minZoom: 0.1,
          maxZoom: 10,
          dblClickZoomEnabled: false
        });
        
        window.panZoomInstances[blockId] = pz;
      }
    } catch (err) {
      console.error('[SDDE] Mermaid diagram rendering failure:', err);
      viewport.innerHTML = `
        <div style="color: #ef4444; font-family: var(--font-mono); font-size: 0.82rem; padding: 24px;">
          <strong>Mermaid Parsing Error:</strong><br>${err.message}
        </div>
      `;
    }
  }
}

// ==========================================
// Theme Setup & Controllers
// ==========================================
function setupThemeListeners() {
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      localStorage.setItem('sdde-theme', mode);
      applyTheme(mode);
    });
  });
}

function applyTheme(mode) {
  const html = document.documentElement;
  
  // Update Active Button Visual State
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  
  if (mode === 'system') {
    const systemIsDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    html.setAttribute('data-theme', systemIsDark ? 'dark' : 'light');
    // Change mermaid theme configuration adaptively
    mermaid.initialize({ theme: systemIsDark ? 'dark' : 'default' });
  } else {
    html.setAttribute('data-theme', mode);
    mermaid.initialize({ theme: mode === 'dark' ? 'dark' : 'default' });
  }
}
