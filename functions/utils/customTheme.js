// 本 fork 自有：给所有 HTML 页面注入自定义样式表 /custom/quiet-theme.css。
// 只在支持 HTMLRewriter 的运行时（Cloudflare Pages / Workers）生效，其它环境原样返回。
// 样式本身放在 frontend-dist/custom/，与上游文件分开，减少同步上游时的冲突。
const THEME_HREF = '/custom/quiet-theme.css';

export function injectCustomTheme(response) {
    if (typeof HTMLRewriter === 'undefined' || !response.body) return response;
    const type = response.headers.get('content-type') || '';
    if (!type.includes('text/html')) return response;
    return new HTMLRewriter()
        .on('head', {
            element(head) {
                head.append(`<link rel="stylesheet" href="${THEME_HREF}">`, { html: true });
            },
        })
        .transform(response);
}
