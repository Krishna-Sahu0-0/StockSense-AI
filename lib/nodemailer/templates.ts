import 'server-only';

type Block = { text: string; href?: string };

function escapeHtml(value: string) {
    return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

// Both formats use the same ordered content. Only the renderer supplies destinations.
export function template(title: string, blocks: Block[]) {
    const text = ['StockSense AI', title, ...blocks.map(block =>
        block.href ? block.text + '\n' + block.href : block.text,
    )].join('\n\n');
    const paragraphs = blocks.map(block => {
        const label = escapeHtml(block.text);
        const body = block.href
            ? `<a style="color:#1555ac;font-weight:600" href="${escapeHtml(block.href)}">${label}</a>`
            : label;
        return `<p style="margin:12px 0 20px">${body}</p>`;
    }).join('');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${escapeHtml(title)}</title></head>
        <body style="background:#f1f5f9;color:#182338;font:16px/1.55 Arial,sans-serif;padding:16px">
        <main style="background:white;max-width:560px;padding:28px;margin:auto;border-top:5px solid #1555ac">
        <strong style="color:#1555ac">StockSense AI</strong>
        <h1 style="font-size:24px">${escapeHtml(title)}</h1>${paragraphs}
        </main></body></html>`;
    return { html, text };
}
