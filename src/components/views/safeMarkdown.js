// Markdown → HTML for model output. The renderer has Node access, so anything that can
// run code (scripts, event handlers, javascript: links) is removed before display.
export function renderSafeMarkdown(markdown) {
    const raw = window.marked ? window.marked.parse(markdown || '') : (markdown || '').replace(/</g, '&lt;');
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    doc.querySelectorAll('script,iframe,object,embed,style,link,meta,form,base').forEach(el => el.remove());
    doc.querySelectorAll('*').forEach(el => {
        for (const attr of [...el.attributes]) {
            const value = attr.value.trim().toLowerCase();
            if (attr.name.startsWith('on') || ((attr.name === 'href' || attr.name === 'src') && /^(javascript|vbscript|data):/.test(value))) {
                el.removeAttribute(attr.name);
            }
        }
    });
    doc.querySelectorAll('a[href]').forEach(a => a.setAttribute('data-external', '1'));
    return doc.body.innerHTML;
}

// Opens sanitized links in the system browser instead of inside the app window
export function handleExternalLinks(root) {
    root.addEventListener('click', e => {
        const link = e.target.closest?.('a[data-external]');
        if (!link) return;
        e.preventDefault();
        const href = link.getAttribute('href') || '';
        if (/^https?:/.test(href)) window.require('electron').ipcRenderer.invoke('open-external', href);
    });
}
