// 仅由 Cloudflare 构建调用。保留仓库中的上游首页，在发布工作区生成带主题的副本。
import { execFileSync } from 'node:child_process';
import { access, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createBuildInfo, resolveDirty, writeBuildManifest } from '../.github/workflows/scripts/build-info.mjs';

const href = '/custom/quiet-theme.css';
const link = `<link rel="stylesheet" href="${href}">`;
const index = 'frontend-dist/index.html';

export function themedHtml(html) {
    // 主题必须排在 CDN 可替换区段之后，且始终从本站读取。
    const source = html.replaceAll(link, '');
    const head = source.match(/<\/head\s*>/i);
    const end = '<!--__SANYUE_ASSET_CDN_END__-->';
    if (!head || source.includes(href) || source.lastIndexOf(end) > head.index) {
        throw new Error('Unexpected frontend-dist/index.html structure for quiet theme');
    }
    return source.replace(head[0], link + head[0]);
}

// 只在同一工作区重复构建时排除由本脚本生成的两个文件，其他修改仍标记为 dirty。
function onlyGeneratedFiles(root, html, compressed) {
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    try {
        const changes = git('status', '--porcelain=v1', '--untracked-files=all').trimEnd().split('\n');
        return changes.every(line => line === ' M ' + index || line === ' M ' + index + '.gz')
            && html === themedHtml(git('show', 'HEAD:' + index))
            && compressed.equals(gzipSync(html));
    } catch {
        return false;
    }
}

export async function buildQuietTheme(root = fileURLToPath(new URL('../', import.meta.url)), env = process.env) {
    const path = join(root, index);
    await access(join(root, 'frontend-dist', href));
    const input = await readFile(path, 'utf8');
    const html = themedHtml(input);
    const gzip = gzipSync(html);
    let dirty = await resolveDirty(root, { env });
    if (dirty && !env.APP_BUILD_DIRTY && input === html &&
        onlyGeneratedFiles(root, html, await readFile(path + '.gz'))) {
        dirty = false;
    }
    if (input !== html) await writeFile(path, html);
    await writeFile(path + '.gz', gzip);
    // Workers 工作流在生成路由前已写过清单，必须重新计算实际发布文件的摘要。
    const build = await createBuildInfo({ root, env, dirty });
    await writeBuildManifest(join(root, 'frontend-dist/.sanyue-build.json'), build);
}
