(function () {
  const vscode = acquireVsCodeApi();
  const files = typeof imageData === 'string' ? JSON.parse(imageData) : imageData;

  const grid = document.getElementById('grid');
  const searchInput = document.getElementById('search');
  const sizeSlider = document.getElementById('sizeSlider');
  const sizeLabel = document.getElementById('sizeLabel');
  const countEl = document.getElementById('count');
  const emptyEl = document.getElementById('empty');
  const themeToggle = document.getElementById('themeToggle');
  const batchCompressBtn = document.getElementById('batchCompress');
  const toastEl = document.getElementById('toast');

  let iconSize = 48;
  let currentTheme = 'dark';
  let toastTimer = null;

  function applyTheme(theme) {
    currentTheme = theme;
    if (theme === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
      themeToggle.textContent = '☀️';
      themeToggle.title = 'Switch to dark theme';
    } else {
      document.documentElement.removeAttribute('data-theme');
      themeToggle.textContent = '🌙';
      themeToggle.title = 'Switch to light theme';
    }
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2500);
  }

  function escapeAttr(str) {
    return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function getExtension(name) {
    var dot = name.lastIndexOf('.');
    return dot !== -1 ? name.substring(dot + 1).toLowerCase() : '';
  }

  function render() {
    grid.innerHTML = '';
    files.forEach(function (file) {
      var card = document.createElement('div');
      card.className = 'card';
      card.dataset.name = file.name.toLowerCase();
      card.dataset.path = file.fsPath;

      var ext = getExtension(file.name);
      var isSvg = ext === 'svg';

      var badgeHtml = '<span class="badge">' + ext + '</span>';

      var actionsHtml =
        '<button class="primary" data-action="copyName" data-value="' + escapeAttr(file.name) + '">Copy Name</button>' +
        '<button data-action="copyPath" data-value="' + escapeAttr(file.fsPath) + '">Copy Path</button>' +
        '<button data-action="openSource" data-value="' + escapeAttr(file.fsPath) + '">' + (isSvg ? 'View Source' : 'Open File') + '</button>';

      if (isSvg) {
        actionsHtml += '<button class="danger" data-action="compressSvg" data-value="' + escapeAttr(file.fsPath) + '">SVGO Compress</button>';
      }

      card.innerHTML =
        badgeHtml +
        '<div class="preview">' +
          '<img src="' + file.webviewUri + '" alt="' + escapeAttr(file.name) + '" width="' + iconSize + '" height="' + iconSize + '" style="object-fit:contain">' +
        '</div>' +
        '<div class="name">' + escapeAttr(file.name) + '</div>' +
        '<div class="actions">' + actionsHtml + '</div>';

      grid.appendChild(card);
    });

    updateCount();
  }

  function updateCount() {
    var visible = grid.querySelectorAll('.card:not([style*="display: none"])');
    var total = grid.querySelectorAll('.card');
    if (visible.length === total.length) {
      countEl.textContent = total.length + ' images';
    } else {
      countEl.textContent = visible.length + ' / ' + total.length + ' images';
    }
    emptyEl.style.display = visible.length === 0 ? '' : 'none';
  }

  function filterCards(query) {
    var q = query.toLowerCase();
    var cards = grid.querySelectorAll('.card');
    cards.forEach(function (card) {
      card.style.display = card.dataset.name.includes(q) ? '' : 'none';
    });
    updateCount();
  }

  function updateSize(size) {
    iconSize = size;
    sizeLabel.textContent = size + 'px';
    var imgs = grid.querySelectorAll('.preview img');
    imgs.forEach(function (img) {
      img.setAttribute('width', size);
      img.setAttribute('height', size);
    });
  }

  searchInput.addEventListener('input', function () {
    filterCards(this.value);
  });

  sizeSlider.addEventListener('input', function () {
    updateSize(parseInt(this.value, 10));
  });

  themeToggle.addEventListener('click', function () {
    applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
  });

  batchCompressBtn.addEventListener('click', function () {
    var svgPaths = files
      .filter(function (f) { return getExtension(f.name) === 'svg'; })
      .map(function (f) { return f.fsPath; });
    if (svgPaths.length === 0) {
      showToast('No SVG files to compress');
      return;
    }
    batchCompressBtn.disabled = true;
    batchCompressBtn.textContent = '⏳ Compressing...';
    vscode.postMessage({ type: 'batchCompressSvg', value: JSON.stringify(svgPaths) });
  });

  grid.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-action]');
    if (!btn) { return; }
    vscode.postMessage({
      type: btn.dataset.action,
      value: btn.dataset.value,
    });
  });

  window.addEventListener('message', function (event) {
    var msg = event.data;
    if (msg.type === 'toast') {
      showToast(msg.text);
    }
    if (msg.type === 'batchDone') {
      batchCompressBtn.disabled = false;
      batchCompressBtn.textContent = '⚡ Batch SVGO';
    }
  });

  applyTheme('dark');
  render();
})();
